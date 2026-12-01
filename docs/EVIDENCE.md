# Evidence — real model and real chain (2026-12-01)

Tested configuration: **OpenMinion 0.1.24** (`openminion==0.1.24`), provider **Groq** (free tier, 8,000 tokens/min per model), model **`qwen/qwen3.8-27b`**, env names `GROQ_API_KEY`, `ORYN_AGENT_CONFIG`, `ORYN_PROVIDER_LABEL`, `ORYN_MODEL_LABEL`, `ORYN_AGENT_MODEL`. Config tuned with `scripts/harden_agent_config.py`. Windows 11, Python 3.14.6, Node 24.14.1.

## Building Blocks Tested

| Case | Expectation | Actual | Evidence |
| --- | --- | --- | --- |
| Task #42 through the server, 3 samples 65 s apart (`scripts/live_check.py --samples 3`) | `propose_equals` → `completed equals true`, Regression detected | 3/3 canonical, all Regression detected; median **9.31 s**, max 9.71 s | requests `0437590893fa4676`, `ede751b7a0574033`, `48ad8e738a964df0` |
| Same flow in the browser (Playwright, real model) | Interpret → Confirm & run → Regression detected | Rule proposed by `propose_equals` in 13.6 s; Before 2/2, After 1/2; no page errors | request `12d02afeae404386` |
| Orders, different field names: *Every order must have status equal to "paid".* | `status equals "paid"` | ✓ `propose_equals(status, "paid")`, 13.7 s (survived one provider 429 retry) | worker run |
| Vague: *It should be fine.* (fields id, done, completed) | One clarifying question with field options | ✓ `ask_clarification`: “Which field (id, done, or completed) should be checked…”, options id/done/completed | worker run, 27.1 s |
| Two conditions: *Every task must be completed and have an id.* | Ask the user to pick one supported condition | ✓ `ask_clarification` with options id/completed | worker run, 10.3 s |
| **Approval gate** (proposal tools have no READ_ONLY scope) | OpenMinion's action policy calls `approval_callback` before a `propose_*` tool runs; Oryn holds the proposal and declines in-run | ✓ `approvalGate: held` with the SDK approval id (e.g. `50hnrfdyd`, `vx958yypq`). The tool body never executes; the human confirms in the browser | worker + browser runs |
| **Session continuation**: *It should be fine.* → question → answer `completed` in the same `session_id` | The model sees its own question and proposes a rule | ✓ turn 2 replayed 6 messages, `propose_exists(completed)` held at the gate, `session: continued`; in the browser: clarify → pick field → Confirm & run → verdict, no page errors | request `1f3d4401db784f5d` |
| Not offering `task_update` on Oryn tools | Smaller, valid tool calls | Tool schema 7,302 → 1,602 chars; entry prompt 4,806 → 3,151 tokens; orders case in 7.9 s with a clean `propose_equals {"field":"status","literal_json":"paid"}` | worker trace |
| Evaluator, 500 items per side, 10 runs | < 500 ms | max < 500 ms asserted in `tests/test_evaluator.py` (≈1–3 ms measured) | pytest |
| On-chain receipt, Task #42 (Regression) | `receiptOf` returns verdict 0 and counts 2/2, 1/2 | ✓ | tx [`0x15e7bd24…`](https://sepolia.arbiscan.io/tx/0x15e7bd24539f4223a43f507088255455f5505a17c97eb3eedb1595fcced0da53) |
| On-chain receipt from the **UI button** after *Fix → Re-run* (Expectation preserved) | New hash, new receipt | ✓ status 1, `totalReceipts` = 2 | tx [`0xe7a5236e…`](https://sepolia.arbiscan.io/tx/0xe7a5236e59477b4975ecf55ef102de83959814f3570904f3dc8c0474e3b664ad) |
| Anchoring a result that is already on-chain | No doomed tx; point to the original | ✓ `isAnchored` + `eth_getLogs` returns the original tx; UI says “already recorded” | `tests/test_api.py::test_anchor_points_to_existing_receipt` |

## What We Learned

1. **The model chose correctly; the runtime dropped it.** Early runs returned zero proposals even though the provider response contained the right `propose_equals` call. The SDK injects an optional `task_update` argument into every tool and validates it strictly; when the model fills it imperfectly the turn becomes “please restate the task” and the tool never runs. Instructing the model to omit it was not enough. Oryn now drops a stray `task_update` on the first input inside its isolated worker, after which every live sample produced a proposal. Details: [SDK-FINDINGS.md](SDK-FINDINGS.md) §3.
2. **Free-tier rate limits shape the UX.** One interpretation cost ≈5.7 K input tokens (entry ≈4.8 K + decide ≈0.9 K) after disabling memory, planner and self-improvement; no longer offering `task_update` brought it to ≈4 K. Groq's free tier allows 7–8 K/min. The workspace therefore shows a countdown and a **Choose rule myself** path on 429, and **Re-run same rule** after edits, so a judge never waits on the model to see the evaluator work.
3. **Identical inputs give identical receipts.** Every visitor who runs Task #42 produces the same report hash, which the registry correctly refuses twice. The server now checks `isAnchored` first and links to the original transaction instead of sending a transaction that would revert.

## Relevance for tool builders

The same pattern — model proposes one typed action, deterministic code executes it, the human confirms in between — fits any agent that must turn fuzzy intent into a check: contract tests, data-quality gates, feature-flag rules. Example output a tool builder can paste into a PR:

```
#### Oryn · Regression detected | completed equals true

Before: 2 of 2 passed. After: 1 of 2 passed.

- After /1/completed (id 42): expected true, got false.
```
