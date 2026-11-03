param(
  [Parameter(Mandatory=$true)]
  [ValidatePattern('^https://[a-zA-Z0-9.-]+\.workers\.dev$')]
  [string]$CloudflareDbUrl
)
$ErrorActionPreference = 'Stop'
$FirebaseUrl = 'https://kviz-online-690a3-default-rtdb.firebaseio.com'
$CloudflareDbUrl = $CloudflareDbUrl.TrimEnd('/')
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$Backup = Join-Path (Get-Location) "firebase-playerStats-backup-$Stamp.json"

Write-Host "=== MIGRACE TRVALE HRACSKE STATISTIKY ===" -ForegroundColor Cyan
Write-Host "Zdroj Firebase: $FirebaseUrl"
Write-Host "Cil Cloudflare: $CloudflareDbUrl"
Write-Host "Aktivni herni mistnosti se zamerne neprenaseji; jsou docasne a mohou obsahovat stare relace." -ForegroundColor Yellow

$stats = Invoke-RestMethod -Uri "$FirebaseUrl/playerStats.json" -Method Get -TimeoutSec 45
if ($null -eq $stats) {
  Write-Host "Firebase nevratila zadne playerStats. Neni co migrovat." -ForegroundColor Yellow
  exit 0
}
$json = ConvertTo-Json -InputObject $stats -Depth 100
[System.IO.File]::WriteAllText($Backup,$json,[System.Text.UTF8Encoding]::new($false))
$names = @($stats.PSObject.Properties.Name)
Write-Host "Nalezeno profilu: $($names.Count)"
Write-Host "Zaloha ulozena: $Backup"

$done = 0
foreach ($name in $names) {
  $profile = $stats.PSObject.Properties[$name].Value
  $body = ConvertTo-Json -InputObject $profile -Depth 100 -Compress
  $encoded = [uri]::EscapeDataString($name)
  Invoke-RestMethod -Uri "$CloudflareDbUrl/db/playerStats/$encoded" -Method Put -ContentType 'application/json' -Body $body -TimeoutSec 30 | Out-Null
  $done++
  Write-Progress -Activity "Migrace statistik do Cloudflare" -Status "$done / $($names.Count)" -PercentComplete (($done / [Math]::Max(1,$names.Count))*100)
}
Write-Progress -Activity "Migrace statistik do Cloudflare" -Completed

$check = Invoke-RestMethod -Uri "$CloudflareDbUrl/db/playerStats" -Method Get -TimeoutSec 45
$imported = if ($check.value) { @($check.value.PSObject.Properties.Name).Count } else { 0 }
if ($imported -ne $names.Count) { throw "Kontrola selhala: Firebase=$($names.Count), Cloudflare=$imported. Zaloha zustala v $Backup." }
Write-Host "Hotovo: $imported profilu je na Cloudflare." -ForegroundColor Green
Write-Host "Firebase nebyla zmenena ani smazana. Zaloha: $Backup"
