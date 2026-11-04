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
$Backup = Join-Path (Get-Location) "firebase-full-backup-$Stamp.json"
$Manifest = Join-Path (Get-Location) "firebase-migration-manifest-$Stamp.json"
$script:Writes = [System.Collections.Generic.List[object]]::new()
$script:TotalBytes = 0

function ConvertTo-JsonCompact($Value) {
  return ConvertTo-Json -InputObject $Value -Depth 100 -Compress
}
function Get-EncodedPath([string]$Path) {
  return (($Path -split '/') | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
}
function Get-NodeChildren($Value) {
  if ($null -eq $Value -or $Value -is [string] -or $Value.GetType().IsValueType) { return @() }
  if ($Value -is [System.Collections.IDictionary]) {
    return @($Value.Keys | ForEach-Object { [pscustomobject]@{ Key=[string]$_; Value=$Value[$_] } })
  }
  if ($Value -is [System.Collections.IList]) {
    $items = @()
    for ($i=0; $i -lt $Value.Count; $i++) { $items += [pscustomobject]@{ Key=[string]$i; Value=$Value[$i] } }
    return $items
  }
  if ($Value -is [pscustomobject]) {
    return @($Value.PSObject.Properties | ForEach-Object { [pscustomobject]@{ Key=$_.Name; Value=$_.Value } })
  }
  return @()
}
function Import-Node([string]$Path,$Value) {
  if ([string]::IsNullOrWhiteSpace($Path)) { throw 'Prázdná cesta není povolena.' }
  if (($Path -split '/') | Where-Object { $_ -match '[.#$\[\]]' -or [string]::IsNullOrWhiteSpace($_) }) {
    throw "Neplatný Firebase klíč v cestě: $Path. Kompletní záloha zůstala zachována."
  }
  $json = ConvertTo-JsonCompact $Value
  $bytes = [System.Text.Encoding]::UTF8.GetByteCount($json)
  if ($bytes -le 220000) {
    $script:Writes.Add([pscustomobject]@{ Path=$Path; Json=$json; Bytes=$bytes })
    return
  }
  if ($Value -is [System.Collections.IList]) {
    throw "Pole $Path má $bytes bajtů a nelze je rozdělit bez změny struktury. Import byl zastaven."
  }
  $children = @(Get-NodeChildren $Value)
  if ($children.Count -eq 0) {
    throw "Položka $Path má $bytes bajtů a nelze ji bezpečně rozdělit. Import byl zastaven."
  }
  foreach ($child in $children) { Import-Node "$Path/$($child.Key)" $child.Value }
}

Write-Host '=== KOMPLETNÍ MIGRACE FIREBASE -> CLOUDFLARE ===' -ForegroundColor Cyan
Write-Host "Zdroj: $FirebaseUrl/.json"
Write-Host "Cíl:   $CloudflareDbUrl/db/"
Write-Host 'Firebase nebude měněna ani mazána. Nejprve se exportuje celý kořen databáze.' -ForegroundColor Yellow

$data = Invoke-RestMethod -Uri "$FirebaseUrl/.json" -Method Get -TimeoutSec 120
if ($null -eq $data) { throw 'Firebase vrátila prázdnou databázi. Záloha ani import nebyly provedeny.' }
$backupJson = ConvertTo-Json -InputObject $data -Depth 100
[System.IO.File]::WriteAllText($Backup,$backupJson,[System.Text.UTF8Encoding]::new($false))
$rootChildren = @(Get-NodeChildren $data)
Write-Host "Záloha: $Backup"
Write-Host "Kořenových položek: $($rootChildren.Count)"

foreach ($child in $rootChildren) { Import-Node $child.Key $child.Value }
$script:TotalBytes = ($script:Writes | Measure-Object -Property Bytes -Sum).Sum
$statsCount = 0
$roomCount = 0
if ($data.playerStats) { $statsCount = @(Get-NodeChildren $data.playerStats).Count }
if ($data.rooms) { $roomCount = @(Get-NodeChildren $data.rooms).Count }
Write-Host "Profily playerStats: $statsCount"
Write-Host "Místnosti k zachování: $roomCount"
Write-Host "Zápisových položek po rozdělení: $($script:Writes.Count)"
Write-Host "Objem JSON: $script:TotalBytes bajtů"

if ($WhatIf) {
  Write-Host 'Kontrolní režim: nebyl proveden žádný zápis do Cloudflare.' -ForegroundColor Yellow
  exit 0
}

$done = 0
foreach ($item in $script:Writes) {
  $uri = "$CloudflareDbUrl/db/$(Get-EncodedPath $item.Path)"
  Invoke-RestMethod -Uri $uri -Method Put -ContentType 'application/json; charset=utf-8' -Body $item.Json -TimeoutSec 60 | Out-Null
  $done++
  Write-Progress -Activity 'Přenos Firebase do Cloudflare' -Status "$done / $($script:Writes.Count)" -PercentComplete (($done / [Math]::Max(1,$script:Writes.Count))*100)
}
Write-Progress -Activity 'Přenos Firebase do Cloudflare' -Completed

$verified = 0
$errors = [System.Collections.Generic.List[string]]::new()
foreach ($item in $script:Writes) {
  try {
    $uri = "$CloudflareDbUrl/db/$(Get-EncodedPath $item.Path)"
    $actual = Invoke-RestMethod -Uri $uri -Method Get -TimeoutSec 60
    $expectedJson = $item.Json
    $actualJson = ConvertTo-JsonCompact $actual.value
    if ($expectedJson -cne $actualJson) { $errors.Add($item.Path) } else { $verified++ }
  } catch { $errors.Add($item.Path) }
}
$manifestObject = [pscustomobject]@{
  createdAt = (Get-Date).ToString('o')
  source = $FirebaseUrl
  destination = $CloudflareDbUrl
  backup = $Backup
  rootKeys = @($rootChildren | ForEach-Object { $_.Key })
  writeCount = $script:Writes.Count
  verifiedCount = $verified
  failedPaths = @($errors)
  playerStatsProfiles = $statsCount
  roomCount = $roomCount
  totalJsonBytes = $script:TotalBytes
}
[System.IO.File]::WriteAllText($Manifest,(ConvertTo-Json -InputObject $manifestObject -Depth 20),[System.Text.UTF8Encoding]::new($false))
if ($errors.Count -gt 0) {
  throw "Ověření migrace selhalo. Chybných cest: $($errors.Count). Manifest: $Manifest. Záloha: $Backup"
}
Write-Host "OVĚŘENO: $verified / $($script:Writes.Count) položek." -ForegroundColor Green
Write-Host "Profily: $statsCount | místnosti: $roomCount"
Write-Host "Manifest: $Manifest"
Write-Host "Záloha: $Backup"
Write-Host 'Firebase zůstala nedotčená. Místnosti v Cloudflare mají dočasnou expiraci 6 hodin; profily a ostatní kořenová data jsou trvalá.'
