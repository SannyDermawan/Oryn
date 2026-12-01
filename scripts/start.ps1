# Start Oryn on http://127.0.0.1:8080 (FastAPI serves the built React app from the same origin).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# Load .env (KEY=VALUE lines) into this process only.
if (Test-Path .env) {
  Get-Content .env | Where-Object { $_ -match '^\s*[A-Za-z_][A-Za-z0-9_]*=' } | ForEach-Object {
    $k, $v = $_ -split '=', 2
    if ($v -ne '') { Set-Item -Path "Env:$($k.Trim())" -Value $v.Trim() }
  }
}
# The deploy key may double as the anchoring key on testnet when no dedicated key is set.
if (-not $env:ORYN_ANCHOR_PRIVATE_KEY -and $env:ORYN_ANCHOR_CONTRACT -and $env:DEPLOYER_PRIVATE_KEY) {
  $env:ORYN_ANCHOR_PRIVATE_KEY = $env:DEPLOYER_PRIVATE_KEY
}

$python = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) {
  Write-Host 'Creating .venv and installing dependencies...'
  python -m venv .venv
  & $python -m pip install -q -e '.[anchor,dev]'
}
if (-not (Test-Path 'frontend\dist\index.html')) {
  Write-Host 'Building frontend...'
  Push-Location frontend; npm ci; npm run build; Pop-Location
}
& $python -m oryn.app
