$ErrorActionPreference = "Stop"
$ConfigPath = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\wrangler.staging.toml"))
$WorkerDir = Split-Path -Parent $ConfigPath
if (-not (Test-Path $ConfigPath)) { throw "Missing staging config: $ConfigPath" }

# Always execute Wrangler from the worker project and restore the caller's directory.
Push-Location $WorkerDir
try {
  $Config = Get-Content -Raw -Path $ConfigPath
  if ($Config -notmatch '(?m)^name\s*=\s*"ukaz-co-vis-game-staging"') { throw "Safety stop: config is not the staging Worker." }
  if ($Config -notmatch '(?m)^database_name\s*=\s*"ukaz-co-vis-staging"') { throw "Safety stop: D1 database name is not the staging database." }
  if ($Config -match '(?m)^database_id\s*=\s*"d1300a9f-b5e1-4250-b7cf-d05364cdf530"') { throw "Safety stop: staging config points to the known production D1 database." }
  if ($Config -match '(?m)^database_name\s*=\s*"ukaz-co-vis"') { throw "Safety stop: production database config detected." }

  Write-Host "Checking Wrangler authentication (pinned to the deployed Wrangler version)..."
  npx --yes wrangler@4.156.0 whoami
  if ($LASTEXITCODE -ne 0) { throw "Wrangler authentication failed. Run 'npx --yes wrangler@4.156.0 login' first." }

  if ($Config -match '(?m)^database_id\s*=\s*"CREATE_D1_DATABASE_FIRST"') {
    Write-Host "Creating isolated D1 database ukaz-co-vis-staging..."
    $CreateOutput = (npx --yes wrangler@4.156.0 d1 create ukaz-co-vis-staging --json 2>&1 | Out-String)
    if ($LASTEXITCODE -ne 0) { throw "D1 creation failed: $CreateOutput" }
    $Match = [regex]::Match($CreateOutput, '"(?:uuid|database_id)"\s*:\s*"([0-9a-fA-F-]{36})"')
    if (-not $Match.Success) { throw "Could not safely extract staging D1 database ID. No deployment was attempted. Output: $CreateOutput" }
    $DatabaseId = $Match.Groups[1].Value
    if ($DatabaseId -eq "d1300a9f-b5e1-4250-b7cf-d05364cdf530") { throw "Safety stop: Cloudflare returned the known production D1 ID." }
    $Config = [regex]::Replace($Config, '(?m)^database_id\s*=\s*"CREATE_D1_DATABASE_FIRST"\s*$', "database_id = `"$DatabaseId`"")
    [System.IO.File]::WriteAllText($ConfigPath, $Config, [System.Text.UTF8Encoding]::new($false))
    Write-Host "Saved staging D1 ID to worker/wrangler.staging.toml."
  } else {
    Write-Host "Staging D1 ID already configured; reusing it."
  }

  Write-Host "Applying migrations to the staging D1 database only..."
  npx --yes wrangler@4.156.0 d1 migrations apply ukaz-co-vis-staging --remote --config $ConfigPath
  if ($LASTEXITCODE -ne 0) { throw "Staging D1 migrations failed." }

  Write-Host "Deploying isolated staging Worker..."
  $DeployOutput = (npx --yes wrangler@4.156.0 deploy --config $ConfigPath 2>&1 | Out-String)
  Write-Host $DeployOutput
  if ($LASTEXITCODE -ne 0) { throw "Staging Worker deployment failed." }
  $UrlMatch = [regex]::Match($DeployOutput, 'https://ukaz-co-vis-game-staging\.[a-zA-Z0-9.-]+\.workers\.dev')
  if (-not $UrlMatch.Success) { throw "Worker deploy output did not contain the expected staging Worker URL." }
  $BaseUrl = $UrlMatch.Value.TrimEnd('/')

  Write-Host "Checking staging health and readiness..."
  $Health = Invoke-RestMethod -Uri "$BaseUrl/api/health" -Method Get
  $Ready = Invoke-RestMethod -Uri "$BaseUrl/api/health/ready" -Method Get
  if (-not $Health.ok -or -not $Ready.ok) { throw "Staging readiness check failed. Health=$($Health | ConvertTo-Json -Compress) Ready=$($Ready | ConvertTo-Json -Compress)" }
  if ($Ready.checks.d1.status -ne "ok" -or $Ready.checks.durableObjects.status -ne "ok") { throw "Staging D1 or Durable Objects did not report ready." }

  Write-Host ""
  Write-Host "STAGING_API_URL=$BaseUrl"
  Write-Host "Staging is deployed and D1 + Durable Objects are ready."
} finally {
  Pop-Location
}
