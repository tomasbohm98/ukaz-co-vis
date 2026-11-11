$ErrorActionPreference = "Stop"
$ConfigPath = Join-Path $PSScriptRoot "..\wrangler.staging.toml"
$ConfigPath = [System.IO.Path]::GetFullPath($ConfigPath)
if (-not (Test-Path $ConfigPath)) { throw "Missing staging config: $ConfigPath" }
$Config = Get-Content -Raw -Path $ConfigPath
if ($Config -notmatch '(?m)^name\s*=\s*"ukaz-co-vis-game-staging"') { throw "Safety stop: config is not the staging Worker." }
if ($Config -notmatch '(?m)^database_name\s*=\s*"ukaz-co-vis-staging"') { throw "Safety stop: D1 database name is not the staging database." }
if ($Config -match 'database_name\s*=\s*"ukaz-co-vis"') { throw "Safety stop: production database config detected." }

Write-Host "Checking Wrangler authentication..."
npx wrangler whoami
if ($LASTEXITCODE -ne 0) { throw "Wrangler authentication failed. Run npx wrangler login first." }

if ($Config -match '(?m)^database_id\s*=\s*"CREATE_D1_DATABASE_FIRST"') {
  Write-Host "Creating isolated D1 database ukaz-co-vis-staging..."
  $CreateOutput = (npx wrangler d1 create ukaz-co-vis-staging --json 2>&1 | Out-String)
  if ($LASTEXITCODE -ne 0) { throw "D1 creation failed: $CreateOutput" }
  $Match = [regex]::Match($CreateOutput, '"(?:uuid|database_id)"\s*:\s*"([0-9a-fA-F-]{36})"')
  if (-not $Match.Success) { throw "Could not safely extract D1 database ID. Output: $CreateOutput" }
  $DatabaseId = $Match.Groups[1].Value
  $Config = [regex]::Replace($Config, '(?m)^database_id\s*=\s*"CREATE_D1_DATABASE_FIRST"\s*$', "database_id = `"$DatabaseId`"")
  [System.IO.File]::WriteAllText($ConfigPath, $Config, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "Saved staging D1 ID to wrangler.staging.toml."
} else {
  Write-Host "Staging D1 ID already configured; reusing it."
}

Write-Host "Applying migrations to the staging D1 database only..."
npx wrangler d1 migrations apply ukaz-co-vis-staging --remote --config $ConfigPath
if ($LASTEXITCODE -ne 0) { throw "Staging D1 migrations failed." }

Write-Host "Deploying isolated staging Worker..."
$DeployOutput = (npx wrangler deploy --config $ConfigPath 2>&1 | Out-String)
Write-Host $DeployOutput
if ($LASTEXITCODE -ne 0) { throw "Staging Worker deployment failed." }
$UrlMatch = [regex]::Match($DeployOutput, 'https://[a-zA-Z0-9.-]+\.workers\.dev')
if (-not $UrlMatch.Success) { throw "Worker deployed, but could not extract workers.dev URL from output." }
$BaseUrl = $UrlMatch.Value.TrimEnd('/')
Write-Host "Checking staging health..."
$Health = Invoke-RestMethod -Uri "$BaseUrl/api/health" -Method Get
$Ready = Invoke-RestMethod -Uri "$BaseUrl/api/health/ready" -Method Get
if (-not $Health.ok -or -not $Ready.ok) { throw "Staging readiness check failed. Health=$($Health | ConvertTo-Json -Compress) Ready=$($Ready | ConvertTo-Json -Compress)" }
Write-Host ""
Write-Host "STAGING_API_URL=$BaseUrl"
Write-Host "Staging is deployed and D1 + Durable Objects are ready."
