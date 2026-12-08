"""Let a model propose an action, hold it at the approval gate, and execute it yourself.

The model never executes anything. Its tool call reaches ``approval_callback``, which
records the proposal and declines it for this run. A person reviews the exact arguments,
and plain code performs the action. Nothing the model says after the call matters.

    python approval_gated_proposer.py "Order A-104 arrived broken, refund the 25.00"
"""

from __future__ import annotations

import argparse
import re
import threading
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

from openminion import Agent, ProviderError, tool

INSTRUCTIONS = (
    "Turn the request into exactly one call to propose_refund with the order id and the "
    "amount as written. Do not reply with text."
)


@dataclass(frozen=True)
class Refund:
    order_id: str
    amount: Decimal


class InvalidProposal(ValueError):
    """The model's arguments do not describe a refund we are willing to show a person."""


def parse_proposal(arguments: dict) -> Refund:
    """Validate model-authored arguments before anyone is asked to approve them."""
    order_id = str(arguments.get("order_id", ""))
    if not re.fullmatch(r"[A-Z]-\d{1,8}", order_id):
        raise InvalidProposal(f"unrecognised order id: {order_id!r}")
    try:
        amount = Decimal(str(arguments.get("amount", "")))
    except InvalidOperation as exc:
        raise InvalidProposal("amount is not a number") from exc
    if not (amount.is_finite() and Decimal(0) < amount <= Decimal(500) and amount == amount.quantize(Decimal("0.01"))):
        raise InvalidProposal(f"amount out of range: {amount}")
    return Refund(order_id, amount)


def propose(request: str, *, config_path: str | None = None, session_id: str | None = None) -> Refund | None:
    """One model turn. Returns the single held proposal, or None if there was not exactly one."""
    held: list[dict] = []
    stop = threading.Event()

    # No min_scope="READ_ONLY": moving money is an action, so the policy must ask first.
    @tool
    def propose_refund(order_id: str, amount: str) -> str:
        """Propose a refund for a person to review."""
        raise RuntimeError("unreachable: the approval gate never lets this run")

    def hold(tool_name: str, arguments: dict, approval_id: str) -> bool:
        if tool_name == "propose_refund":
            held.append(dict(arguments))
            stop.set()  # we have the proposal; skip the closing model call
        return False

    try:
        with Agent(instructions=INSTRUCTIONS, config_path=config_path, session_id=session_id,
                   tools=[propose_refund]) as agent:
            agent.run(request, approval_callback=hold, cancel_event=stop, timeout_seconds=60)
    except ProviderError:
        raise
    except Exception:
        if not held:  # cancelling after the proposal ends the run early on purpose
            raise
    return parse_proposal(held[0]) if len(held) == 1 else None


def execute(refund: Refund) -> str:
    """Your side of the boundary: deterministic code, run only after a person says yes."""
    return f"refunded {refund.amount} on order {refund.order_id}"


def main(argv: list[str] | None = None, ask=input) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("request", nargs="?", default="Order A-104 arrived broken, refund the 25.00")
    parser.add_argument("--config", default=None, help="Path to agents.json")
    args = parser.parse_args(argv)

    try:
        refund = propose(args.request, config_path=args.config)
    except (ProviderError, InvalidProposal) as exc:
        print(f"no proposal: {exc}")
        return 1
    if refund is None:
        print("no proposal: the model did not make exactly one call")
        return 1

    print(f"Proposed: refund {refund.amount} on order {refund.order_id}")
    if ask("Approve? [y/N] ").strip().lower() != "y":
        print("not approved; nothing was done")
        return 0
    print(execute(refund))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
