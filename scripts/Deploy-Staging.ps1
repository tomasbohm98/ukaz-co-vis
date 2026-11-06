$ErrorActionPreference = 'Stop'
$Branch = 'feature/persistent-player-identity'
$Project = 'ukaz-co-vis-game-staging'
$Work = Join-Path $env:TEMP 'ukaz-co-vis-staging-deploy'

Write-Host "=== UKAZ CO VIS - CLOUDFLARE TEST DEPLOY ===" -ForegroundColor Cyan
Write-Host "Nasazuje se izolovane testovaci prostredi. Produkce zustava beze zmeny." -ForegroundColor Yellow
foreach ($cmd in @('git','node','npm','npx')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Chybi prikaz $cmd." }
}
$major = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($major -lt 20) { throw "Je potreba Node.js 20+. Nalezeno: $(node --version)" }

$ScriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$LocalRoot = (Resolve-Path (Join-Path $ScriptRoot '..')).Path
if ((Test-Path (Join-Path $LocalRoot '.git')) -and ((git -C $LocalRoot branch --show-current) -eq $Branch)) {
  $Work = $LocalRoot
  Write-Host "[1/6] Pouzivam checkout vetve $Branch."
} else {
  if (Test-Path $Work) { Remove-Item $Work -Recurse -Force }
  Write-Host "[1/6] Klonuji vetev $Branch..."
  git clone --depth 1 --branch $Branch 'https://github.com/tomasbohm98/ukaz-co-vis.git' $Work
  if ($LASTEXITCODE -ne 0) { throw "Git clone selhal. Over pristup k soukromemu GitHub repozitari." }
}
Set-Location $Work

Write-Host "[2/6] Kontroluji prihlaseni do Cloudflare..."
npx.cmd wrangler whoami
if ($LASTEXITCODE -ne 0) { throw "Cloudflare neni prihlasen. Spust npx wrangler login a skript opakuj." }

function Deploy-Worker([string]$Config,[string]$ExpectedName,[string]$HealthPath) {
  $output = & npx.cmd wrangler deploy --config $Config 2>&1
  $output | ForEach-Object { Write-Host $_ }
  if ($LASTEXITCODE -ne 0) { throw "Nasazeni $ExpectedName selhalo." }
  $url = $null
  foreach ($line in $output) {
    $match = [regex]::Match([string]$line, 'https://[a-zA-Z0-9.-]+\.workers\.dev')
    if ($match.Success) { $url = $match.Value; break }
  }
  if (-not $url) { $url = Read-Host "Vloz URL Workeru $ExpectedName, kterou vypsal Wrangler" }
  if ($url -notmatch '^https://[a-zA-Z0-9.-]+\.workers\.dev$') { throw "Neplatna URL Workeru $ExpectedName." }
  $health = Invoke-RestMethod ($url.TrimEnd('/') + $HealthPath) -TimeoutSec 25
  if (-not $health.ok) { throw "Health check Workeru $ExpectedName neprosel." }
  return $url
}

Write-Host "[3/6] Nasazuji herni API a Durable Objects..."
$gameUrl = Deploy-Worker '.\worker\wrangler.staging.toml' 'ukaz-co-vis-game-staging' '/api/health'
Write-Host "Herni API online: $gameUrl" -ForegroundColor Green

Write-Host "[4/6] Nasazuji Cloudflare databazi pro kompletni puvodni UI..."
$dbUrl = Deploy-Worker '.\worker\wrangler.legacy-staging.toml' 'ukaz-co-vis-legacy-db-staging' '/health'
Write-Host "Legacy DB online: $dbUrl" -ForegroundColor Green

Write-Host "[5/6] Sestavuji web z puvodni kompletni hry..."
$site = Join-Path $Work 'staging-site'
if (Test-Path $site) { Remove-Item $site -Recurse -Force }
New-Item -ItemType Directory -Path $site | Out-Null
Copy-Item (Join-Path $Work 'frontend\legacy\*') $site -Recurse -Force
npm.cmd install --prefix .\frontend\legacy --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "Instalace frontend knihoven selhala." }
$vendor = Join-Path $site 'vendor'
New-Item -ItemType Directory -Force -Path (Join-Path $vendor 'fonts') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $vendor 'qrcode-generator') | Out-Null
Copy-Item (Join-Path $Work 'frontend\legacy\node_modules\leaflet\dist') (Join-Path $vendor 'leaflet') -Recurse -Force
Copy-Item (Join-Path $Work 'frontend\legacy\node_modules\qrcode-generator\qrcode.js') (Join-Path $vendor 'qrcode-generator\qrcode.js') -Force
foreach ($font in @('anton','manrope','space-mono')) {
  Copy-Item (Join-Path $Work ('frontend\legacy\node_modules\@fontsource\' + $font)) (Join-Path $vendor ('fonts\' + $font)) -Recurse -Force
}
$fontsCss = @'
@import url("./fonts/anton/400.css");
@import url("./fonts/space-mono/400.css");
@import url("./fonts/space-mono/700.css");
@import url("./fonts/manrope/500.css");
@import url("./fonts/manrope/700.css");
@import url("./fonts/manrope/800.css");
'@
[System.IO.File]::WriteAllText((Join-Path $vendor 'fonts.css'),$fontsCss,[System.Text.UTF8Encoding]::new($false))
Remove-Item (Join-Path $site 'package.json') -ErrorAction SilentlyContinue
Remove-Item (Join-Path $site 'package-lock.json') -ErrorAction SilentlyContinue
$index = Join-Path $site 'index.html'
if (-not (Test-Path $index)) { throw "Chybi frontend/legacy/index.html." }
$html = [System.IO.File]::ReadAllText($index)
if (-not $html.Contains('__CLOUDFLARE_DB_URL__')) { throw "V HTML chybi placeholder Cloudflare DB URL." }
$html = $html.Replace('__CLOUDFLARE_DB_URL__', $dbUrl)
[System.IO.File]::WriteAllText($index,$html,[System.Text.UTF8Encoding]::new($false))

Write-Host "[6/6] Publikuji web na Cloudflare Pages..."
$projects = & npx.cmd wrangler pages project list 2>&1
$exists = (($projects | Out-String) -match [regex]::Escape($Project))
if (-not $exists) {
  & npx.cmd wrangler pages project create $Project --production-branch main
  if ($LASTEXITCODE -ne 0) { throw "Vytvoreni Cloudflare Pages projektu selhalo." }
}
& npx.cmd wrangler pages deploy $site --project-name $Project --branch staging
if ($LASTEXITCODE -ne 0) { throw "Publikace webu na Cloudflare Pages selhala." }

$siteUrl = "https://staging.$Project.pages.dev"
try {
  $page = Invoke-WebRequest $siteUrl -TimeoutSec 25
  if ($page.StatusCode -lt 200 -or $page.StatusCode -ge 400) { throw "HTTP $($page.StatusCode)" }
} catch { Write-Warning "Pages adresa jeste nemusi byt dostupna: $siteUrl" }

Write-Host "=== TESTOVACI PLATFORMA NASAZENA ===" -ForegroundColor Green
Write-Host "Kompletni puvodni herni UI: $siteUrl" -ForegroundColor Cyan
Write-Host "Cloudflare herni API:       $gameUrl" -ForegroundColor Cyan
Write-Host "Cloudflare Realtime DB:     $dbUrl" -ForegroundColor Cyan
Write-Host "Herni API health:           $gameUrl/api/health"
Write-Host "Databaze health:            $dbUrl/health"
Write-Host "POZOR: legacy herni pravidla a bodovani zatim z casti bezi v prohlizeci. Je to testovaci migracni most, ne verejne produkcni vydani." -ForegroundColor Yellow
Start-Process $siteUrl
