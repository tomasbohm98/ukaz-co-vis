param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$StagingApiUrl
)

$ErrorActionPreference = "Stop"
$Uri = $null
if (-not [Uri]::TryCreate($StagingApiUrl, [UriKind]::Absolute, [ref]$Uri)) { throw "Invalid staging URL." }
if ($Uri.Scheme -ne "https" -or $Uri.Host -notmatch '^ukaz-co-vis-game-staging\.[a-zA-Z0-9.-]+\.workers\.dev$') {
  throw "Safety stop: URL must be the HTTPS ukaz-co-vis-game-staging workers.dev hostname."
}
$BaseUrl = $Uri.GetLeftPart([UriPartial]::Authority)
$RepoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\.."))
$OldUrl = $env:STAGING_API_URL

Push-Location $RepoRoot
try {
  Write-Host "Checking staging API health..."
  $Health = Invoke-RestMethod -Uri "$BaseUrl/api/health" -Method Get
  $Ready = Invoke-RestMethod -Uri "$BaseUrl/api/health/ready" -Method Get
  if (-not $Health.ok -or -not $Ready.ok -or $Ready.checks.d1.status -ne "ok" -or $Ready.checks.durableObjects.status -ne "ok") {
    throw "Staging API is not ready. Do not start the game test until D1 and Durable Objects are healthy."
  }

  Write-Host "Installing repository Playwright dependencies..."
  npm install --no-package-lock --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "npm install failed." }

  Write-Host "Installing Chromium for Playwright..."
  npx playwright install chromium
  if ($LASTEXITCODE -ne 0) { throw "Playwright Chromium installation failed." }

  $env:STAGING_API_URL = $BaseUrl
  Write-Host "Starting five-player staging game test..."
  npm run test:e2e:staging
  if ($LASTEXITCODE -ne 0) { throw "Five-player staging E2E test failed. Inspect test-results and playwright-report." }
} finally {
  if ($null -eq $OldUrl) { Remove-Item Env:STAGING_API_URL -ErrorAction SilentlyContinue }
  else { $env:STAGING_API_URL = $OldUrl }
  Pop-Location
}
