[CmdletBinding()]
param(
  [string]$ProjectPath = (Join-Path $env:USERPROFILE 'UkazCoVis'),
  [switch]$SkipCloudflare
)
$ErrorActionPreference = 'Stop'
$Repo = 'https://github.com/tomasbohm98/ukaz-co-vis.git'
$Branch = 'backend/repair-v1'
$DbName = 'ukaz-co-vis-staging'
$ConfigTemplate = Join-Path $ProjectPath 'worker\wrangler.staging.toml'
$Config = Join-Path $ProjectPath 'worker\wrangler.staging.local.toml'
$Migration = Join-Path $ProjectPath 'worker\migrations\0001_initial.sql'

function Require-Command([string]$Name,[string]$Hint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Chybí $Name. $Hint"
  }
}
function Run([string]$Label,[scriptblock]$Command) {
  Write-Host ""
  Write-Host "[$Label]" -ForegroundColor Cyan
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "Krok '$Label' selhal (exit $LASTEXITCODE)." }
}
Write-Host '=== UKAŽ CO VÍŠ — JEDNORÁZOVÁ PŘÍPRAVA PC ===' -ForegroundColor Cyan
Write-Host 'Připraví vývojovou větev a finální D1 databázi. Produkci nemění.' -ForegroundColor Yellow

Require-Command 'git' 'Nainstaluj Git for Windows a spusť skript znovu.'
Require-Command 'node' 'Nainstaluj aktuální Node.js LTS a spusť skript znovu.'
Require-Command 'npm' 'Nainstaluj Node.js LTS včetně npm.'
$nodeMajor = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($nodeMajor -lt 20) { throw "Je potřeba Node.js 20 nebo novější. Nalezeno: $(node --version)" }
Write-Host "Git: OK | Node: $(node --version) | npm: $(npm --version)" -ForegroundColor Green

if (-not (Test-Path (Join-Path $ProjectPath '.git'))) {
  if (Test-Path $ProjectPath) {
    if ((Get-ChildItem $ProjectPath -Force | Measure-Object).Count -gt 0) {
      throw "Cílová složka $ProjectPath existuje a není Git repozitář. Přesuň ji nebo spusť skript s -ProjectPath na prázdnou složku."
    }
  } else { New-Item -ItemType Directory -Path $ProjectPath -Force | Out-Null }
  Run 'Stažení projektu' { git clone --branch $Branch --depth 1 $Repo $ProjectPath }
} else {
  $current = (git -C $ProjectPath branch --show-current).Trim()
  if ($current -ne $Branch) { throw "V $ProjectPath je větev '$current', očekává se '$Branch'. Nechci přepsat jinou větev." }
  $dirty = git -C $ProjectPath status --porcelain
  if ($dirty) { throw "V projektu jsou lokální změny. Nejdřív je ulož/commitni, aby aktualizace nic nepřepsala." }
  Run 'Aktualizace projektu' { git -C $ProjectPath pull --ff-only origin $Branch }
}
if (-not (Test-Path $Migration)) { throw "Chybí D1 migrace: $Migration" }

if (-not $SkipCloudflare) {
  Push-Location (Join-Path $ProjectPath 'worker')
  try {
    Write-Host ""
    Write-Host '[Cloudflare přihlášení]' -ForegroundColor Cyan
    npx.cmd wrangler whoami
    if ($LASTEXITCODE -ne 0) {
      Write-Host 'Otevře se přihlášení Cloudflare v prohlížeči.' -ForegroundColor Yellow
      Run 'Přihlášení Cloudflare' { npx.cmd wrangler login }
      Run 'Kontrola Cloudflare účtu' { npx.cmd wrangler whoami }
    }

    Write-Host ""
    Write-Host '[Kontrola D1 databáze]' -ForegroundColor Cyan
    $listText = (& npx.cmd wrangler d1 list --json 2>&1 | Out-String)
    if ($LASTEXITCODE -ne 0) { throw "Nepodařilo se vypsat D1 databáze: $listText" }
    $jsonStart = $listText.IndexOf('[')
    if ($jsonStart -lt 0) { throw "Wrangler nevrátil JSON seznam D1 databází. Výstup: $listText" }
    $dbs = $listText.Substring($jsonStart) | ConvertFrom-Json
    $db = @($dbs | Where-Object { $_.name -eq $DbName } | Select-Object -First 1)
    if ($db.Count -eq 0) {
      Write-Host "Vytvářím D1 databázi $DbName..."
      $createText = (& npx.cmd wrangler d1 create $DbName 2>&1 | Out-String)
      if ($LASTEXITCODE -ne 0) { throw "Vytvoření D1 selhalo: $createText" }
      $match = [regex]::Match($createText,'database_id\s*=\s*"([0-9a-fA-F-]{20,})"')
      if (-not $match.Success) { $match = [regex]::Match($createText,'"database_id"\s*:\s*"([0-9a-fA-F-]{20,})"') }
      if (-not $match.Success) { throw "D1 byla možná vytvořena, ale nepodařilo se přečíst její ID. Výstup Wrangleru: $createText. Spusť: npx wrangler d1 list --json" }
      $databaseId = $match.Groups[1].Value
    } else {
      $databaseId = [string]$db[0].uuid
      if (-not $databaseId) { $databaseId = [string]$db[0].database_id }
      if (-not $databaseId) { $databaseId = [string]$db[0].id }
    }
    if ($databaseId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}

    $toml = [System.IO.File]::ReadAllText($ConfigTemplate)
    if ($toml -notmatch '(?m)^\[\[d1_databases\]\]') { throw 'V šabloně wrangler.staging.toml chybí vazba D1.' }
    $toml = [regex]::Replace($toml,'(?m)^database_id\s*=\s*"[^"]*"','database_id = "' + $databaseId + '"')
    [System.IO.File]::WriteAllText($Config,$toml,[System.Text.UTF8Encoding]::new($false))
    Write-Host "Lokální D1 konfigurace vytvořena: worker\wrangler.staging.local.toml" -ForegroundColor Green

    Run 'Aplikace finálního D1 schématu na staging' {
      npx.cmd wrangler d1 migrations apply $DbName --remote --config .\wrangler.staging.local.toml
    }
    Run 'Kontrola tabulek v D1' {
      npx.cmd wrangler d1 execute $DbName --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;" --config .\wrangler.staging.toml
    }
  } finally { Pop-Location }
} else {
  Write-Host 'Cloudflare část přeskočena (-SkipCloudflare).' -ForegroundColor Yellow
}

Write-Host ""
Write-Host '=== PŘÍPRAVA DOKONČENA ===' -ForegroundColor Green
Write-Host "Projekt: $ProjectPath"
Write-Host "Větev:   $Branch"
Write-Host 'D1 schéma je připravené, pokud nebylo použito -SkipCloudflare.'
Write-Host 'Záměrně se nic nenasazuje do produkce.'
Write-Host 'Staging Worker se nasadí až po dokončení jeho D1 API; samotné vytvoření schématu ještě nepřepíná hru na D1.'
Write-Host 'Další práce pokračuje přímo v tomto projektu. Výpis případné chyby pošli celý.'
) { throw "Neplatné nebo chybějící UUID D1: '$databaseId'. Skript odmítl pokračovat, aby nepoužil placeholder. Zkontroluj výstup wrangler d1 list --json." }

    $toml = [System.IO.File]::ReadAllText($ConfigTemplate)
    if ($toml -notmatch '(?m)^\[\[d1_databases\]\]') { throw 'V šabloně wrangler.staging.toml chybí vazba D1.' }
    $toml = [regex]::Replace($toml,'(?m)^database_id\s*=\s*"[^"]*"','database_id = "' + $databaseId + '"')
    [System.IO.File]::WriteAllText($Config,$toml,[System.Text.UTF8Encoding]::new($false))
    Write-Host "Lokální D1 konfigurace vytvořena: worker\wrangler.staging.local.toml" -ForegroundColor Green

    Run 'Aplikace finálního D1 schématu na staging' {
      npx.cmd wrangler d1 migrations apply $DbName --remote --config .\wrangler.staging.local.toml
    }
    Run 'Kontrola tabulek v D1' {
      npx.cmd wrangler d1 execute $DbName --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;" --config .\wrangler.staging.toml
    }
  } finally { Pop-Location }
} else {
  Write-Host 'Cloudflare část přeskočena (-SkipCloudflare).' -ForegroundColor Yellow
}

Write-Host ""
Write-Host '=== PŘÍPRAVA DOKONČENA ===' -ForegroundColor Green
Write-Host "Projekt: $ProjectPath"
Write-Host "Větev:   $Branch"
Write-Host 'D1 schéma je připravené, pokud nebylo použito -SkipCloudflare.'
Write-Host 'Záměrně se nic nenasazuje do produkce.'
Write-Host 'Staging Worker se nasadí až po dokončení jeho D1 API; samotné vytvoření schématu ještě nepřepíná hru na D1.'
Write-Host 'Další práce pokračuje přímo v tomto projektu. Výpis případné chyby pošli celý.'
