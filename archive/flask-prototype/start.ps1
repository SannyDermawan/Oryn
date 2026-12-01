$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$candidates = @((Join-Path $PSScriptRoot '.venv\Scripts\python.exe'), (Join-Path $env:USERPROFILE 'anaconda3\python.exe'))
$runtime = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $runtime) { $runtime = (Get-Command python -ErrorAction Stop).Source }
& $runtime server.py
exit $LASTEXITCODE