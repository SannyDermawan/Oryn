"""Optional: anchor a run receipt on Arbitrum Sepolia (OrynReportRegistry).

Only the report hash, a rule hash, the verdict and four counts are written on-chain.
Snapshot values, field names and the expectation text never leave the server.
The core Oryn flow does not depend on this module; it is disabled unless all of
ORYN_ANCHOR_CONTRACT, ORYN_ANCHOR_PRIVATE_KEY and ORYN_ANCHOR_RPC are set.
"""

from __future__ import annotations

import hashlib
import json
import os
from typing import Any

import httpx

VERDICT_CODES = {
    "Regression detected": 0,
    "Issue resolved": 1,
    "Expectation preserved": 2,
    "Fails in both versions": 3,
    "Inconclusive": 4,
}
SIGNATURE = "anchor(bytes32,bytes32,uint8,uint16,uint16,uint16,uint16)"
DEFAULT_CHAIN_ID = 421614  # Arbitrum Sepolia
DEFAULT_EXPLORER = "https://sepolia.arbiscan.io"


class AnchorError(RuntimeError):
    def __init__(self, message: str, status: int = 503):
        super().__init__(message)
        self.status = status


def canonical(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def report_hash(result: dict[str, Any]) -> str:
    """Deterministic hash of the verdict, rule, counts and evidence (no request id)."""
    body = {k: result[k] for k in ("rule", "verdict", "before", "after")}
    return "0x" + hashlib.sha256(canonical(body)).hexdigest()


def rule_hash(rule: dict[str, Any]) -> str:
    return "0x" + hashlib.sha256(canonical(rule)).hexdigest()


def settings() -> dict[str, Any]:
    contract = os.getenv("ORYN_ANCHOR_CONTRACT", "").strip()
    chain_id = int(os.getenv("ORYN_ANCHOR_CHAIN_ID", str(DEFAULT_CHAIN_ID)))
    explorer = os.getenv("ORYN_ANCHOR_EXPLORER", DEFAULT_EXPLORER).rstrip("/")
    enabled = bool(contract and os.getenv("ORYN_ANCHOR_PRIVATE_KEY") and os.getenv("ORYN_ANCHOR_RPC"))
    if enabled:
        try:
            import eth_account  # noqa: F401
        except ImportError:
            enabled = False
    return {"enabled": enabled, "contract": contract or None, "chainId": chain_id,
            "explorer": explorer, "network": "Arbitrum Sepolia" if chain_id == DEFAULT_CHAIN_ID else f"chain {chain_id}"}


def _word(value: int) -> bytes:
    return value.to_bytes(32, "big")


def calldata(result: dict[str, Any]) -> bytes:
    from eth_utils import keccak

    a, b = result["before"], result["after"]
    selector = keccak(text=SIGNATURE)[:4]
    return selector + b"".join([
        bytes.fromhex(report_hash(result)[2:]),
        bytes.fromhex(rule_hash(result["rule"])[2:]),
        _word(VERDICT_CODES[result["verdict"]]),
        _word(a["passed"]), _word(a["total"]), _word(b["passed"]), _word(b["total"]),
    ])


EVENT = "ReportAnchored(bytes32,bytes32,address,uint8,uint16,uint16,uint16,uint16)"


async def existing(client: httpx.AsyncClient, rpc: str, to: str, digest: str) -> str | None | bool:
    """Return the original tx hash if ``digest`` is already anchored, True if anchored but the
    log lookup failed, or None when it is not anchored yet."""
    from eth_utils import keccak

    selector = keccak(text="isAnchored(bytes32)")[:4].hex()
    answer = await _rpc(client, rpc, "eth_call", [{"to": to, "data": "0x" + selector + digest[2:]}, "latest"])
    if int(answer, 16) == 0:
        return None
    try:
        logs = await _rpc(client, rpc, "eth_getLogs", [{
            "address": to, "fromBlock": hex(int(os.getenv("ORYN_ANCHOR_FROM_BLOCK", "0"))), "toBlock": "latest",
            "topics": ["0x" + keccak(text=EVENT).hex(), digest],
        }])
        return logs[0]["transactionHash"] if logs else True
    except (AnchorError, httpx.HTTPError, KeyError, IndexError):
        return True


async def _rpc(client: httpx.AsyncClient, url: str, method: str, params: list[Any]) -> Any:
    reply = await client.post(url, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    reply.raise_for_status()
    data = reply.json()
    if "error" in data:
        message = str(data["error"].get("message", "RPC error"))
        if "AlreadyAnchored" in message or "revert" in message.lower():
            raise AnchorError("The registry contract rejected this receipt.", 409)
        if "insufficient funds" in message.lower():
            raise AnchorError("The anchoring wallet needs Arbitrum Sepolia ETH.", 503)
        raise AnchorError("The chain RPC rejected the transaction.", 502)
    return data["result"]


async def send(result: dict[str, Any]) -> dict[str, Any]:
    """Sign and broadcast one anchor transaction. Returns the tx hash and explorer URL."""
    from eth_account import Account
    from eth_utils import to_checksum_address

    cfg = settings()
    if not cfg["enabled"]:
        raise AnchorError("On-chain anchoring is not configured on this server.", 503)
    rpc = os.environ["ORYN_ANCHOR_RPC"]
    to = to_checksum_address(cfg["contract"])
    account = Account.from_key(os.environ["ORYN_ANCHOR_PRIVATE_KEY"])
    data = "0x" + calldata(result).hex()
    digest = report_hash(result)
    async with httpx.AsyncClient(timeout=20) as client:
        # Same data + same rule = same hash. Every visitor who runs Task #42 produces the
        # receipt that is already on-chain, so point at it instead of sending a doomed tx.
        found = await existing(client, rpc, to, digest)
        if found is not None:
            tx_hash = found if isinstance(found, str) else None
            return {"txHash": tx_hash, "explorerUrl": f"{cfg['explorer']}/tx/{tx_hash}" if tx_hash else f"{cfg['explorer']}/address/{to}",
                    "contract": cfg["contract"], "chainId": cfg["chainId"], "reportHash": digest, "alreadyAnchored": True}
        tx: dict[str, Any] = {"from": account.address, "to": to, "data": data}
        nonce, gas, price = (
            await _rpc(client, rpc, "eth_getTransactionCount", [account.address, "pending"]),
            await _rpc(client, rpc, "eth_estimateGas", [tx]),
            await _rpc(client, rpc, "eth_gasPrice", []),
        )
        signed = account.sign_transaction({
            "to": to, "data": data, "value": 0, "chainId": cfg["chainId"],
            "nonce": int(nonce, 16), "gas": int(int(gas, 16) * 1.25),
            "maxFeePerGas": int(price, 16) * 2, "maxPriorityFeePerGas": 0,
        })
        raw = getattr(signed, "raw_transaction", None) or signed.rawTransaction
        tx_hash = await _rpc(client, rpc, "eth_sendRawTransaction", ["0x" + bytes(raw).hex().removeprefix("0x")])
    return {"txHash": tx_hash, "explorerUrl": f"{cfg['explorer']}/tx/{tx_hash}",
            "contract": cfg["contract"], "chainId": cfg["chainId"], "reportHash": report_hash(result)}
