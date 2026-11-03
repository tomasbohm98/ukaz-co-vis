$ErrorActionPreference = 'Stop'
$Repo = 'https://github.com/tomasbohm98/ukaz-co-vis.git'
$Branch = 'backend/repair-v1'
$Project = 'ukaz-co-vis-game-staging'
$Work = Join-Path $env:TEMP 'ukaz-co-vis-staging-deploy'

Write-Host "=== UKAZ CO VIS - STAGING DEPLOY ===" -ForegroundColor Cyan
Write-Host "Nasazuje se izolovane testovaci prostredi. Produkcni hra se nemeni." -ForegroundColor Yellow
foreach ($cmd in @('git','node','npm','npx')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Chybi prikaz $cmd." }
}
$major = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($major -lt 20) { throw "Je potreba Node.js 20+. Nalezeno: $(node --version)" }

$ScriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$LocalRoot = (Resolve-Path (Join-Path $ScriptRoot '..')).Path
if ((Test-Path (Join-Path $LocalRoot '.git')) -and ((git -C $LocalRoot branch --show-current) -eq $Branch)) {
  $Work = $LocalRoot
  Write-Host "[1/5] Pouzivam aktualni checkout vetve $Branch."
} else {
  if (Test-Path $Work) { Remove-Item $Work -Recurse -Force }
  Write-Host "[1/5] Stahuji vetev $Branch..."
  git clone --depth 1 --branch $Branch $Repo $Work
  if ($LASTEXITCODE -ne 0) { throw "Git clone selhal. Over prihlaseni GitHubu v Git Credential Manager." }
}
Set-Location $Work

Write-Host "[2/5] Overuji prihlaseni do Cloudflare..."
npx.cmd wrangler whoami
if ($LASTEXITCODE -ne 0) { throw "Cloudflare neni prihlasen. Spust npx wrangler login a skript opakuj." }

Write-Host "[3/6] Nasazuji herni Cloudflare Worker..."
$deployOutput = & npx.cmd wrangler deploy --config .\worker\wrangler.staging.toml 2>&1
$deployOutput | ForEach-Object { Write-Host $_ }
if ($LASTEXITCODE -ne 0) { throw "Nasazeni herniho Workeru selhalo." }
$workerUrl = $null
foreach ($line in $deployOutput) {
  $m = [regex]::Match([string]$line, 'https://[a-zA-Z0-9.-]+\.workers\.dev')
  if ($m.Success) { $workerUrl = $m.Value; break }
}
if (-not $workerUrl) { $workerUrl = Read-Host "Vloz URL ukaz-co-vis-game-staging.workers.dev, kterou vypsal Wrangler" }
if ($workerUrl -notmatch '^https://[a-zA-Z0-9.-]+\.workers\.dev

Write-Host "[6/6] Publikuji testovaci web na Cloudflare Pages..."
$projects = & npx.cmd wrangler pages project list 2>&1
$exists = (($projects | Out-String) -match [regex]::Escape($Project))
if (-not $exists) {
  & npx.cmd wrangler pages project create $Project --production-branch main
  if ($LASTEXITCODE -ne 0) { throw "Vytvoreni Cloudflare Pages projektu selhalo." }
}
& npx.cmd wrangler pages deploy $site --project-name $Project --branch staging
if ($LASTEXITCODE -ne 0) { throw "Publikace testovaciho frontendu selhala." }

$siteUrl = "https://staging.$Project.pages.dev"
try {
  $page = Invoke-WebRequest $siteUrl -TimeoutSec 20
  if ($page.StatusCode -lt 200 -or $page.StatusCode -ge 400) { throw "HTTP $($page.StatusCode)" }
} catch { Write-Warning "Pages adresa jeste nemusi byt dostupna: $siteUrl" }

Write-Host "STAGING PRIPRAVEN" -ForegroundColor Green
Write-Host "Hra: $siteUrl" -ForegroundColor Cyan
Write-Host "Herni API: $workerUrl" -ForegroundColor Cyan
Write-Host "Legacy DB: $dbUrl" -ForegroundColor Cyan
Write-Host "Health: $workerUrl/api/health | $dbUrl/health"
Write-Host "Puvodni UI a jeho rezimy jsou zachovany. Databaze je na Cloudflare; pravidla hry jsou zatim z casti v legacy klientovi a tato verze je pouze pro testovani." -ForegroundColor Yellow
Start-Process $siteUrl
) { throw "Neplatna herni Worker URL." }
$health = Invoke-RestMethod ($workerUrl.TrimEnd('/') + '/api/health') -TimeoutSec 20
if (-not $health.ok) { throw "Herni Worker health check neprosel." }

Write-Host "[4/6] Nasazuji Cloudflare databazi pro puvodni plnou hru..."
$dbOutput = & npx.cmd wrangler deploy --config .\worker\wrangler.legacy-staging.toml 2>&1
$dbOutput | ForEach-Object { Write-Host $_ }
if ($LASTEXITCODE -ne 0) { throw "Nasazeni legacy DB Workeru selhalo." }
$dbUrl = $null
foreach ($line in $dbOutput) {
  $m = [regex]::Match([string]$line, 'https://[a-zA-Z0-9.-]+\.workers\.dev')
  if ($m.Success) { $dbUrl = $m.Value; break }
}
if (-not $dbUrl) { $dbUrl = Read-Host "Vloz URL ukaz-co-vis-legacy-db-staging.workers.dev, kterou vypsal Wrangler" }
if ($dbUrl -notmatch '^https://[a-zA-Z0-9.-]+\.workers\.dev

Write-Host "[5/5] Publikuji testovaci web na Cloudflare Pages..."
$projects = & npx.cmd wrangler pages project list 2>&1
$exists = (($projects | Out-String) -match [regex]::Escape($Project))
if (-not $exists) {
  & npx.cmd wrangler pages project create $Project --production-branch main
  if ($LASTEXITCODE -ne 0) { throw "Vytvoreni Cloudflare Pages projektu selhalo." }
}
& npx.cmd wrangler pages deploy $site --project-name $Project --branch staging
if ($LASTEXITCODE -ne 0) { throw "Publikace testovaciho frontendu selhala." }

$siteUrl = "https://staging.$Project.pages.dev"
try {
  $page = Invoke-WebRequest $siteUrl -TimeoutSec 20
  if ($page.StatusCode -lt 200 -or $page.StatusCode -ge 400) { throw "HTTP $($page.StatusCode)" }
} catch { Write-Warning "Pages adresa jeste nemusi byt dostupna: $siteUrl" }

Write-Host "STAGING PRIPRAVEN" -ForegroundColor Green
Write-Host "Hra: $siteUrl" -ForegroundColor Cyan
Write-Host "API: $workerUrl" -ForegroundColor Cyan
Write-Host "Health: $workerUrl/api/health"
Write-Host "Jde o testovaci verzi; vsechny puvodni funkce jeste nejsou migrovane." -ForegroundColor Yellow
Start-Process $siteUrl
) { throw "Neplatna DB Worker URL." }
$dbHealth = Invoke-RestMethod ($dbUrl.TrimEnd('/') + '/health') -TimeoutSec 20
if (-not $dbHealth.ok) { throw "Legacy DB health check neprosel." }
Write-Host "Herni API OK: $workerUrl" -ForegroundColor Green
Write-Host "Legacy DB OK: $dbUrl" -ForegroundColor Green

Write-Host "[5/6] Pripravuji kompletni puvodni herni rozhrani..."
$site = Join-Path $Work 'staging-site'
Copy-Item (Join-Path $Work 'frontend\legacy') $site -Recurse
$index = Join-Path $site 'index.html'
$html = Get-Content $index -Raw
$html = $html.Replace('__LEGACY_DB_URL__', $dbUrl)
Set-Content -Path $index -Value $html -Encoding utf8

Write-Host "[5/5] Publikuji testovaci web na Cloudflare Pages..."
$projects = & npx.cmd wrangler pages project list 2>&1
$exists = (($projects | Out-String) -match [regex]::Escape($Project))
if (-not $exists) {
  & npx.cmd wrangler pages project create $Project --production-branch main
  if ($LASTEXITCODE -ne 0) { throw "Vytvoreni Cloudflare Pages projektu selhalo." }
}
& npx.cmd wrangler pages deploy $site --project-name $Project --branch staging
if ($LASTEXITCODE -ne 0) { throw "Publikace testovaciho frontendu selhala." }

$siteUrl = "https://staging.$Project.pages.dev"
try {
  $page = Invoke-WebRequest $siteUrl -TimeoutSec 20
  if ($page.StatusCode -lt 200 -or $page.StatusCode -ge 400) { throw "HTTP $($page.StatusCode)" }
} catch { Write-Warning "Pages adresa jeste nemusi byt dostupna: $siteUrl" }

Write-Host "STAGING PRIPRAVEN" -ForegroundColor Green
Write-Host "Hra: $siteUrl" -ForegroundColor Cyan
Write-Host "API: $workerUrl" -ForegroundColor Cyan
Write-Host "Health: $workerUrl/api/health"
Write-Host "Jde o testovaci verzi; vsechny puvodni funkce jeste nejsou migrovane." -ForegroundColor Yellow
Start-Process $siteUrl
