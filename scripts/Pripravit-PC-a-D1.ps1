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
    throw "Missing $Name. $Hint"
  }
}
function Run([string]$Label,[scriptblock]$Command) {
  Write-Host ""
  Write-Host "[$Label]" -ForegroundColor Cyan
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "Step '$Label' failed (exit $LASTEXITCODE)." }
}
Write-Host '=== UKAZ CO VIS - PC AND D1 SETUP ===' -ForegroundColor Cyan
Write-Host 'Prepares the development branch and final D1 database. Does not change production.' -ForegroundColor Yellow

Require-Command 'git' 'Install Git for Windows.'
Require-Command 'node' 'Install Node.js 20 or newer.'
Require-Command 'npm' 'Install Node.js including npm.'
$nodeMajor = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($nodeMajor -lt 20) { throw "Node.js 20 or newer is required. Found: $(node --version)" }
Write-Host "Git: OK | Node: $(node --version) | npm: $(npm --version)" -ForegroundColor Green

if (-not (Test-Path (Join-Path $ProjectPath '.git'))) {
  if (Test-Path $ProjectPath) {
    if ((Get-ChildItem $ProjectPath -Force | Measure-Object).Count -gt 0) {
      throw "Target folder $ProjectPath exists and is not a Git repository."
    }
  } else { New-Item -ItemType Directory -Path $ProjectPath -Force | Out-Null }
  Run 'Clone project' { git clone --branch $Branch --depth 1 $Repo $ProjectPath }
} else {
  $current = (git -C $ProjectPath branch --show-current).Trim()
  if ($current -ne $Branch) { throw "Expected branch '$Branch', found '$current'." }
  $dirty = git -C $ProjectPath status --porcelain
  if ($dirty) { throw "Local changes exist in the project. Save them before updating." }
  Run 'Update project' { git -C $ProjectPath pull --ff-only origin $Branch }
}
if (-not (Test-Path $Migration)) { throw "D1 migration file not found: $Migration" }

if (-not $SkipCloudflare) {
  Push-Location (Join-Path $ProjectPath 'worker')
  try {
    Write-Host ""
    Write-Host '[Cloudflare login]' -ForegroundColor Cyan
    npx.cmd wrangler whoami
    if ($LASTEXITCODE -ne 0) {
      Run 'Cloudflare login' { npx.cmd wrangler login }
      Run 'Verify Cloudflare login' { npx.cmd wrangler whoami }
    }

    Write-Host ""
    Write-Host '[Find D1 database]' -ForegroundColor Cyan
    $listText = (& npx.cmd wrangler d1 list --json 2>&1 | Out-String)
    if ($LASTEXITCODE -ne 0) { throw "Could not list D1 databases: $listText" }
    $jsonStart = $listText.IndexOf('[')
    if ($jsonStart -lt 0) { throw "Wrangler did not return a JSON array: $listText" }
    $dbs = @($listText.Substring($jsonStart) | ConvertFrom-Json)
    $db = @($dbs | Where-Object { $_.name -eq $DbName } | Select-Object -First 1)
    if ($db.Count -eq 0) {
      Write-Host "Creating D1 database $DbName..."
      $createText = (& npx.cmd wrangler d1 create $DbName 2>&1 | Out-String)
      if ($LASTEXITCODE -ne 0) { throw "D1 creation failed: $createText" }
      $listText = (& npx.cmd wrangler d1 list --json 2>&1 | Out-String)
      if ($LASTEXITCODE -ne 0) { throw "Could not re-list D1 databases: $listText" }
      $jsonStart = $listText.IndexOf('[')
      if ($jsonStart -lt 0) { throw "Wrangler did not return a JSON array: $listText" }
      $dbs = @($listText.Substring($jsonStart) | ConvertFrom-Json)
      $db = @($dbs | Where-Object { $_.name -eq $DbName } | Select-Object -First 1)
    }
    if ($db.Count -eq 0) { throw "D1 database '$DbName' was not found after lookup/creation." }

    $databaseId = ''
    foreach ($field in @('uuid','database_id','id')) {
      $property = $db[0].PSObject.Properties[$field]
      if ($property -and $property.Value) { $databaseId = [string]$property.Value; break }
    }
    if ($databaseId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') {
      throw "D1 was found but Wrangler did not expose a valid UUID. Object fields: $(($db[0].PSObject.Properties.Name) -join ', '). No config was written."
    }

    $toml = [System.IO.File]::ReadAllText($ConfigTemplate)
    if ($toml -notmatch '(?m)^\[\[d1_databases\]\]') { throw 'D1 binding is missing from the Wrangler template.' }
    $toml = [regex]::Replace($toml,'(?m)^database_id\s*=\s*"[^"]*"','database_id = "' + $databaseId + '"')
    [System.IO.File]::WriteAllText($Config,$toml,[System.Text.UTF8Encoding]::new($false))
    Write-Host "Created ignored local Wrangler config: wrangler.staging.local.toml" -ForegroundColor Green

    Run 'Apply D1 migrations' {
      npx.cmd wrangler d1 migrations apply $DbName --remote --config .\wrangler.staging.local.toml
    }
    Run 'Verify D1 tables' {
      npx.cmd wrangler d1 execute $DbName --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;" --config .\wrangler.staging.local.toml
    }
  } finally { Pop-Location }
} else {
  Write-Host 'Cloudflare steps skipped.' -ForegroundColor Yellow
}

Write-Host ""
Write-Host '=== SETUP COMPLETE ===' -ForegroundColor Green
Write-Host "Project: $ProjectPath"
Write-Host "Branch:  $Branch"
Write-Host 'D1 schema is ready if Cloudflare steps were not skipped.'
Write-Host 'Nothing was deployed to production.'
Write-Host 'The staging Worker will be deployed only after its D1 API is complete.'
