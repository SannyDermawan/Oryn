# Deploy OrynReportRegistry to Arbitrum Sepolia and wire it into .env.
# Requires DEPLOYER_PRIVATE_KEY and ARBITRUM_SEPOLIA_RPC in .env and testnet ETH on the deployer.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Get-Content .env | Where-Object { $_ -match '^\s*[A-Za-z_][A-Za-z0-9_]*=' } | ForEach-Object {
  $k, $v = $_ -split '=', 2
  if ($v -ne '') { Set-Item -Path "Env:$($k.Trim())" -Value $v.Trim() }
}
$rpc = $env:ARBITRUM_SEPOLIA_RPC
$balance = cast balance $env:DEPLOYER_ADDRESS --rpc-url $rpc --ether
Write-Host "Deployer $($env:DEPLOYER_ADDRESS) balance: $balance ETH"
if ([decimal]$balance -le 0) { throw 'Deployer has no Arbitrum Sepolia ETH yet.' }

Push-Location contracts
forge test
forge script script/Deploy.s.sol:Deploy --rpc-url $rpc --broadcast --slow
$run = Get-Content 'broadcast/Deploy.s.sol/421614/run-latest.json' -Raw | ConvertFrom-Json
$tx = $run.transactions | Where-Object { $_.contractName -eq 'OrynReportRegistry' } | Select-Object -First 1
$address = $tx.contractAddress
$hash = $tx.hash
Pop-Location
$code = cast code $address --rpc-url $rpc
if ($code.Length -le 2) { throw "No bytecode at $address" }

# Write/replace anchor settings in .env (key stays only in .env).
$envText = Get-Content .env -Raw
foreach ($pair in @(@('ORYN_ANCHOR_CONTRACT', $address), @('ORYN_ANCHOR_RPC', $rpc), @('ORYN_ANCHOR_CHAIN_ID', '421614'))) {
  $line = "$($pair[0])=$($pair[1])"
  if ($envText -match "(?m)^$($pair[0])=.*$") { $envText = $envText -replace "(?m)^$($pair[0])=.*$", $line }
  else { $envText = $envText.TrimEnd() + "`n" + $line + "`n" }
}
Set-Content -Path .env -Value $envText -NoNewline -Encoding utf8
Write-Host "OrynReportRegistry: $address"
Write-Host "Tx: https://sepolia.arbiscan.io/tx/$hash"
