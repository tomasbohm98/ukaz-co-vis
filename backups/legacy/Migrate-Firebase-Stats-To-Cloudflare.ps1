param(
  [Parameter(Mandatory=$true)]
  [ValidatePattern('^https://[a-zA-Z0-9.-]+\.workers\.dev$')]
  [string]$CloudflareDbUrl,
  [switch]$WhatIf
)
$ErrorActionPreference = 'Stop'
$FirebaseUrl = 'https://kviz-online-690a3-default-rtdb.firebaseio.com'
$CloudflareDbUrl = $CloudflareDbUrl.TrimEnd('/')
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$Backup = Join-Path (Get-Location) "firebase-playerStats-backup-$Stamp.json"

Write-Host "=== MIGRACE TRVALE HRACSKYCH STATISTIK ===" -ForegroundColor Cyan
Write-Host "Zdroj: $FirebaseUrl/playerStats.json"
Write-Host "Cil:   $CloudflareDbUrl/db/playerStats"
Write-Host "Firebase zustane nedotcena. Nejprve se vytvori lokalni zaloha." -ForegroundColor Yellow

$stats = Invoke-RestMethod -Uri "$FirebaseUrl/playerStats.json" -Method Get -TimeoutSec 60
if ($null -eq $stats) {
  Write-Host "Firebase nevratila zadne playerStats. Neni co migrovat." -ForegroundColor Yellow
  exit 0
}
$json = ConvertTo-Json -InputObject $stats -Depth 100
[System.IO.File]::WriteAllText($Backup,$json,[System.Text.UTF8Encoding]::new($false))
$names = @($stats.PSObject.Properties.Name)
Write-Host "Nalezeno profilu: $($names.Count)"
Write-Host "Zaloha: $Backup"

if ($WhatIf) {
  Write-Host "Kontrolni rezim: nebyl proveden zadny zapis." -ForegroundColor Yellow
  exit 0
}

$done = 0
foreach ($name in $names) {
  if ([string]::IsNullOrWhiteSpace($name) -or $name -match '[.#$\[\]/]') {
    throw "Neplatny klic profilu ve zdrojovych datech. Zaloha zustala v $Backup."
  }
  $profile = $stats.PSObject.Properties[$name].Value
  $body = ConvertTo-Json -InputObject $profile -Depth 100 -Compress
  $encoded = [uri]::EscapeDataString($name)
  $uri = "$CloudflareDbUrl/db/playerStats/$encoded"
  Invoke-RestMethod -Uri $uri -Method Put -ContentType 'application/json; charset=utf-8' -Body $body -TimeoutSec 45 | Out-Null
  $done++
  Write-Progress -Activity "Migrace statistik do Cloudflare" -Status "$done / $($names.Count)" -PercentComplete (($done / [Math]::Max(1,$names.Count))*100)
}
Write-Progress -Activity "Migrace statistik do Cloudflare" -Completed

$check = Invoke-RestMethod -Uri "$CloudflareDbUrl/db/playerStats" -Method Get -TimeoutSec 60
$target = $check.value
$missing = @()
$mismatched = @()
foreach ($name in $names) {
  $sourceJson = ConvertTo-Json -InputObject $stats.PSObject.Properties[$name].Value -Depth 100 -Compress
  $targetProperty = if ($target) { $target.PSObject.Properties[$name] } else { $null }
  if ($null -eq $targetProperty) { $missing += $name; continue }
  $targetJson = ConvertTo-Json -InputObject $targetProperty.Value -Depth 100 -Compress
  if ($sourceJson -cne $targetJson) { $mismatched += $name }
}
if ($missing.Count -gt 0 -or $mismatched.Count -gt 0) {
  throw "Overeni migrace selhalo. Chybi: $($missing.Count), rozdilne: $($mismatched.Count). Zaloha: $Backup"
}
Write-Host "OVERENO: $done profilu preneseno a porovnano." -ForegroundColor Green
Write-Host "Firebase nebyla zmenena ani smazana. Lokalni zaloha: $Backup"
