[CmdletBinding()]
param(
  [string]$ApiUrl = $env:CLOUDFLARE_API_URL,
  [string]$ExpectedOrigin = 'https://ukazcovis.netlify.app',
  [string]$ExpectedApiVersion = '1.2.0',
  [switch]$AllowHttpLocalhost
)

$ErrorActionPreference = 'Stop'

function Assert-Condition([bool]$Condition, [string]$Message) {
  if (-not $Condition) { throw $Message }
}

function Get-HeaderValue($Response, [string]$Name) {
  try { return [string]$Response.Headers[$Name] } catch { return '' }
}

function Invoke-ReadOnlyRequest([string]$Uri, [string]$Method = 'GET', [hashtable]$Headers = @{}) {
  return Invoke-WebRequest -UseBasicParsing -Uri $Uri -Method $Method -Headers $Headers -TimeoutSec 20
}

try {
  Assert-Condition (-not [string]::IsNullOrWhiteSpace($ApiUrl)) 'Set -ApiUrl or CLOUDFLARE_API_URL to the deployed Worker HTTPS URL.'
  $ApiUrl = $ApiUrl.Trim().TrimEnd('/')
  $parsed = [Uri]$ApiUrl
  Assert-Condition ($parsed.IsAbsoluteUri) 'API URL must be absolute.'
  Assert-Condition (($parsed.Scheme -eq 'https') -or ($AllowHttpLocalhost -and $parsed.IsLoopback -and $parsed.Scheme -eq 'http')) 'API URL must use HTTPS. HTTP is allowed only for localhost with -AllowHttpLocalhost.'
  Assert-Condition ([string]::IsNullOrWhiteSpace($parsed.Query) -and [string]::IsNullOrWhiteSpace($parsed.Fragment)) 'Pass only the Worker base URL, without query or fragment.'

  Write-Host '=== UKAZ CO VIS — READ-ONLY WORKER API PREFLIGHT ===' -ForegroundColor Cyan
  Write-Host "API: $ApiUrl"
  Write-Host "Expected browser origin: $ExpectedOrigin"

  $healthResponse = Invoke-ReadOnlyRequest ($ApiUrl + '/api/health')
  Assert-Condition ($healthResponse.StatusCode -eq 200) "Health endpoint returned HTTP $($healthResponse.StatusCode)."
  $health = $healthResponse.Content | ConvertFrom-Json
  Assert-Condition ($health.ok -eq $true) 'Health endpoint did not return ok=true.'
  Assert-Condition ($health.status -eq 'online') 'Worker status is not online.'
  Assert-Condition ($health.service -eq 'ukaz-co-vis-game') "Unexpected service name: $($health.service)."
  Assert-Condition ($health.apiVersion -eq $ExpectedApiVersion) "API version mismatch. Expected $ExpectedApiVersion; received $($health.apiVersion)."
  Assert-Condition ($health.engine -eq 'cloudflare-durable-objects') "Unexpected game engine: $($health.engine)."
  $requiredModes = @('quiz', 'blind_map', 'drawing', 'anagram', 'bomb')
  foreach ($mode in $requiredModes) {
    Assert-Condition (@($health.authoritativeModes) -contains $mode) "Worker does not advertise authoritative mode '$mode'."
  }
  Assert-Condition ([int]$health.questionCategories -gt 0) 'Worker reports no question categories.'
  Assert-Condition ([int]$health.questionCount -gt 0) 'Worker reports no server-side questions.'
  Write-Host "[PASS] Health: online, API $($health.apiVersion), $($health.questionCount) server questions." -ForegroundColor Green

  $readyResponse = Invoke-ReadOnlyRequest ($ApiUrl + '/api/health/ready')
  Assert-Condition ($readyResponse.StatusCode -eq 200) "Readiness endpoint returned HTTP $($readyResponse.StatusCode); D1 schema or Durable Objects may be unavailable."
  $ready = $readyResponse.Content | ConvertFrom-Json
  Assert-Condition ($ready.ok -eq $true -and $ready.status -eq 'ready') 'Worker dependencies are not ready.'
  Assert-Condition ($ready.checks.d1.status -eq 'ok') 'D1 readiness check failed.'
  Assert-Condition ($ready.checks.durableObjects.status -eq 'ok') 'Durable Objects readiness check failed.'
  Write-Host '[PASS] D1 schema and Durable Objects are ready.' -ForegroundColor Green

  $versionResponse = Invoke-ReadOnlyRequest ($ApiUrl + '/api/version')
  Assert-Condition ($versionResponse.StatusCode -eq 200) "Version endpoint returned HTTP $($versionResponse.StatusCode)."
  $version = $versionResponse.Content | ConvertFrom-Json
  Assert-Condition ($version.ok -eq $true -and $version.apiVersion -eq $ExpectedApiVersion) 'Version endpoint does not match the expected API version.'
  Write-Host '[PASS] Version endpoint.' -ForegroundColor Green

  $preflightHeaders = @{
    Origin = $ExpectedOrigin
    'Access-Control-Request-Method' = 'POST'
    'Access-Control-Request-Headers' = 'content-type,authorization'
  }
  $preflight = Invoke-ReadOnlyRequest ($ApiUrl + '/api/rooms') 'OPTIONS' $preflightHeaders
  Assert-Condition ($preflight.StatusCode -eq 204) "CORS preflight returned HTTP $($preflight.StatusCode), expected 204."
  Assert-Condition ((Get-HeaderValue $preflight 'Access-Control-Allow-Origin') -eq $ExpectedOrigin) 'Worker did not allow the expected frontend origin.'
  $allowedMethods = Get-HeaderValue $preflight 'Access-Control-Allow-Methods'
  Assert-Condition ($allowedMethods -match 'POST') 'CORS response does not allow POST.'
  $allowedHeaders = Get-HeaderValue $preflight 'Access-Control-Allow-Headers'
  Assert-Condition ($allowedHeaders -match '(?i)content-type' -and $allowedHeaders -match '(?i)authorization') 'CORS response does not allow content-type and authorization headers.'
  Write-Host '[PASS] CORS preflight for the production frontend origin.' -ForegroundColor Green

  $deniedHeaders = @{
    Origin = 'https://not-authorized.invalid'
    'Access-Control-Request-Method' = 'POST'
    'Access-Control-Request-Headers' = 'content-type,authorization'
  }
  $denied = Invoke-ReadOnlyRequest ($ApiUrl + '/api/rooms') 'OPTIONS' $deniedHeaders
  Assert-Condition ([string]::IsNullOrWhiteSpace((Get-HeaderValue $denied 'Access-Control-Allow-Origin'))) 'Worker unexpectedly grants CORS access to an unapproved origin.'
  Write-Host '[PASS] Unapproved browser origin is not granted CORS access.' -ForegroundColor Green

  Write-Host ''
  Write-Host 'PREFLIGHT PASSED. No room, identity, player, or game data was created or changed.' -ForegroundColor Green
  exit 0
}
catch {
  Write-Host ''
  Write-Host ('PREFLIGHT FAILED: ' + $_.Exception.Message) -ForegroundColor Red
  exit 1
}
