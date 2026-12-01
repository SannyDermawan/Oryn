$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$pythonPath = '.venv\Scripts\python.exe'
if (!(Test-Path $pythonPath)) { $pythonPath = Join-Path $env:USERPROFILE 'anaconda3\python.exe' }
if (!(Test-Path $pythonPath)) { $pythonPath = 'python' }
& $pythonPath -m unittest discover -s tests -v
if ($LASTEXITCODE) { exit $LASTEXITCODE }
node --test tests/frontend.mjs
exit $LASTEXITCODE