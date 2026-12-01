# Deployments

| Network | Chain ID | Contract | Address | Deploy tx | Block | Deployer |
| --- | --- | --- | --- | --- | --- | --- |
| Arbitrum Sepolia | 421614 | OrynReportRegistry | [`0x5617cA05A778DD09d7181CDF016569036d454c0f`](https://sepolia.arbiscan.io/address/0x5617cA05A778DD09d7181CDF016569036d454c0f) | [`0x0818ab4a…affd484`](https://sepolia.arbiscan.io/tx/0x0818ab4a37a3d1f33f1d0be6f20daac1268cc1189649dbf66e2b28308affd484) | 334110695 | `0xf5FF0A498F03460D6870246fc07E708CE95c9DB4` |

Deployed 2026-12-01 with `.\scripts\deploy_contract.ps1` (runs `forge test`, broadcasts `script/Deploy.s.sol`, checks bytecode, writes `ORYN_ANCHOR_CONTRACT` to `.env`). Status 1 (success), gas used 1,811,218.
Post-deploy checks: `totalReceipts()` = 0, `deriveVerdict(2,2,1,2)` = 0 (RegressionDetected).

Compiler: solc 0.8.28, optimizer 10 000 runs, EVM cancun. The deployer key is testnet-only and lives in `.env` (git-ignored).
