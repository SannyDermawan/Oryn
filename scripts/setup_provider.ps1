# Configure the OpenMinion provider non-interactively, then verify one bounded model call.
# Usage: .\scripts\setup_provider.ps1 -Provider groq -Model llama-3.3-70b-versatile
#        (set the provider key first, e.g. $env:GROQ_API_KEY = '...', or put it in .env)
param(
  [Parameter(Mandatory = $true)][string]$Provider,
  [Parameter(Mandatory = $true)][string]$Model
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
if (Test-Path .env) {
  Get-Content .env | Where-Object { $_ -match '^\s*[A-Za-z_][A-Za-z0-9_]*=' } | ForEach-Object {
    $k, $v = $_ -split '=', 2
    if ($v -ne '') { Set-Item -Path "Env:$($k.Trim())" -Value $v.Trim() }
  }
}
$home_ = Join-Path $root '.openminion'
New-Item -ItemType Directory -Force $home_ | Out-Null
$env:OPENMINION_HOME = $home_
& .\.venv\Scripts\openminion setup --provider $Provider --model $Model --no-chat --check-provider
$config = Get-ChildItem -Path $home_ -Recurse -Filter 'agents.json' | Select-Object -First 1
if (-not $config) { throw "openminion setup did not produce agents.json under $home_" }
Write-Host "Config: $($config.FullName)"
& .\.venv\Scripts\python.exe scripts\harden_agent_config.py $config.FullName
Write-Host 'Add these lines to .env:'
Write-Host "ORYN_AGENT_CONFIG=$($config.FullName)"
Write-Host "ORYN_PROVIDER_LABEL=$Provider"
Write-Host "ORYN_MODEL_LABEL=$Model"
