# Approval-gated proposer

A small OpenMinion pattern for "the model proposes, a person approves, code executes":

1. Declare the action as a normal `@tool` **without** `min_scope="READ_ONLY"`, so the action policy asks before it runs.
2. In `approval_callback`, record the tool name and arguments, set `cancel_event`, and return `False`. The tool body never runs.
3. Validate the model-authored arguments, show them to a person, and run your own function if they say yes.

It fits any agent that turns a sentence into one consequential action: refunds, deploys, deletions, or (in Oryn) a check on an API response.

```bash
openminion setup --no-chat
python approval_gated_proposer.py "Order A-104 arrived broken, refund the 25.00"
```

```
Proposed: refund 25.00 on order A-104
Approve? [y/N] y
refunded 25.00 on order A-104
```

Notes from building it on OpenMinion 0.1.24 and 0.1.25:

- Set `cancel_event` from the approval callback, not from inside a tool that has already done something: a call cancelled after its handler ran is recorded as "ended before tool call completed".
- Accept exactly one proposal per run; there is no per-run limit on tool calls.

`test_proposer.py` runs the whole flow against a scripted local model, so it needs no key.
