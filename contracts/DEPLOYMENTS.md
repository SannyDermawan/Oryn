# Deployments

| Network | Chain ID | Contract | Address | Deploy tx | Block | Deployer |
| --- | --- | --- | --- | --- | --- | --- |
| Arbitrum Sepolia | 421614 | OrynReportRegistry | [`0x5617cA05A778DD09d7181CDF016569036d454c0f`](https://sepolia.arbiscan.io/address/0x5617cA05A778DD09d7181CDF016569036d454c0f) | [`0x0818ab4a…affd484`](https://sepolia.arbiscan.io/tx/0x0818ab4a37a3d1f33f1d0be6f20daac1268cc1189649dbf66e2b28308affd484) | 334110695 | `0xf5FF0A498F03460D6870246fc07E708CE95c9DB4` |

Deployed 2026-12-01 with `.\scripts\deploy_contract.ps1` (runs `forge test`, broadcasts `script/Deploy.s.sol`, checks bytecode, writes `ORYN_ANCHOR_CONTRACT` to `.env`). Status 1 (success), gas used 1,811,218.
Post-deploy checks: `totalReceipts()` = 0, `deriveVerdict(2,2,1,2)` = 0 (RegressionDetected).

## First receipt (Task #42)

Anchored through the server's `/api/anchor` code path (`oryn.anchor.send`) on 2026-12-01:

| Field | Value |
| --- | --- |
| Tx | [`0x15e7bd24…cced0da53`](https://sepolia.arbiscan.io/tx/0x15e7bd24539f4223a43f507088255455f5505a17c97eb3eedb1595fcced0da53) (block 334115291, status 1) |
| reportHash | `0xbbdf97bc03057891c7caffa84f8f2cd96388e912fe0c724dcb0bcb9f401c69dd` |
| ruleHash | `0x1a01d82d2ec8fa7b805bc0d6791b39fdf7439ec24ffb2e5fbf6d93facd6af53c` (`completed equals true`) |
| receiptOf | verdict 0 RegressionDetected · before 2/2 · after 1/2 · attester `0xf5FF…9DB4` |

Reproduce: `cast call 0x5617cA05A778DD09d7181CDF016569036d454c0f "receiptOf(bytes32)((bytes32,address,uint64,uint8,uint16,uint16,uint16,uint16))" 0xbbdf97bc03057891c7caffa84f8f2cd96388e912fe0c724dcb0bcb9f401c69dd --rpc-url https://sepolia-rollup.arbitrum.io/rpc`

Compiler: solc 0.8.28, optimizer 10 000 runs, EVM cancun. The deployer key is testnet-only and lives in `.env` (git-ignored).
