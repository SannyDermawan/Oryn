# OpenMinion findings from building Oryn

Found while building Oryn on `openminion` 0.1.24 and re-checked on 0.1.25 and 0.1.26 where noted (Python 3.14, Windows 11).
Searched the upstream tracker on 8 December 2026 before writing the status line of each finding, and again for #5 and #6 on 14 December.

| # | Finding | Kind | Upstream |
|---|---|---|---|
| 1 | No per-run limit on tool calls | Enhancement | No matching issue found |
| 2 | Sessions persist under `OPENMINION_HOME` | Enhancement | No matching issue found |
| 3 | Injected `task_update` drops correct tool calls | Bug | **Already reported:** [#719](https://github.com/openminion/openminion/issues/719), [#718](https://github.com/openminion/openminion/issues/718), [#895](https://github.com/openminion/openminion/issues/895), [#870](https://github.com/openminion/openminion/issues/870), [#927](https://github.com/openminion/openminion/issues/927), [#900](https://github.com/openminion/openminion/issues/900). Oryn confirms and adds measurements |
| 4 | A clarification answer needs an explicit instruction | Rough edge | Related: [#941](https://github.com/openminion/openminion/issues/941); 0.1.26 adds `resume=True` |
| 5 | A finished tool is recorded as "ended before tool call completed" | Bug | Filed by Oryn, **confirmed by a maintainer**: [#1164](https://github.com/openminion/openminion/issues/1164) |
| 6 | Pinned memory blocks never reach a turn | Bug | Filed by Oryn, **confirmed by a maintainer**: [#1165](https://github.com/openminion/openminion/issues/1165) |
| 7 | Scheduled tasks need the daemon and a model turn | Limitation | Documented behaviour |
| 8 | Native tools are sent together with a "reply with JSON" instruction | Observation | Not filed: no measured effect on results |

## 1. No per-run cap on tool calls; “exactly one proposal” must live in the adapter

**Case.** Oryn needs the model to make exactly one rule proposal per interpretation.

**Expectation.** A way to tell `Agent.run` “call at most one tool”.

**Actual.** `Agent.run(message, *, session_id, thread_id, timeout_seconds, approval_callback, cancel_event)` has no tool-call limit. The only related settings are config-level: `RuntimeConfig.agent_loop_max_steps` (default **100**) and `tool_selection.max_tools_per_turn` (default **6**), which limits how many tools are *offered*, not how many calls are made.

```powershell
Select-String -Path .venv\Lib\site-packages\openminion\base\config\runtime\__init__.py -Pattern agent_loop_max_steps
Select-String -Path .venv\Lib\site-packages\openminion\base\config\tool_selection\models.py -Pattern max_tools_per_turn
```

**What Oryn does.** Each tool records its arguments and returns “Proposal recorded. Do not call another tool.” After the run, `oryn.agent_worker.normalize` rejects anything other than exactly one proposal (tested in `tests/test_api.py::test_normalize_accepts_exactly_one_proposal`). The server answers 503 and keeps the user's draft.

**Suggestion.** A `max_tool_calls` argument on `Agent.run` (the CLI autonomy command already has one) would make single-decision agents safer and cheaper.

## 2. Sessions persist under `OPENMINION_HOME` unless the caller isolates them

**Case.** Oryn must not retain expectations or field names after a request.

**Expectation.** A per-run option for an ephemeral session.

**Actual.** `openminion.base.config.bootstrap.bootstrap_env` does `os.environ.setdefault("OPENMINION_HOME", home_root)`, so runs write state under the user's OpenMinion home by default, and `Agent(session_id=...)` resumes that session on the next run.

```powershell
Select-String -Path .venv\Lib\site-packages\openminion\base\config\bootstrap.py -Pattern setdefault
```

**What Oryn does.** Every interpretation runs in a child process whose `OPENMINION_HOME` and `OPENMINION_DATA_ROOT` point to a fresh temporary directory, with a unique `session_id` (the request id). The parent deletes the directory when the process exits or is killed at the 30 s timeout. The worker also passes `timeout_seconds` to `Agent.run`.

**Suggestion.** An `ephemeral=True` flag on `Agent` (in-memory session store, no trace export) would remove the need for process isolation in stateless services.

## 3. Every custom tool gets a reserved `task_update` argument that can silently drop a correct tool call

**Confirms and extends** upstream [#719](https://github.com/openminion/openminion/issues/719) (first turn ends with "please restate") and [#718](https://github.com/openminion/openminion/issues/718) (Groq HTTP 400), reported by other builders. What Oryn adds: schema and prompt sizes before and after not offering the argument, and a per-model comparison in [PROVIDER-MATRIX.md](PROVIDER-MATRIX.md).

**Case.** Live run on Groq (`qwen/qwen3.8-27b`, free tier) for *Every order must have status equal to "paid".*

**Expectation.** The model calls `propose_equals(field="status", literal_json="paid")` and the decorated function runs.

**Actual.** The provider request showed each of Oryn's four tools carrying an extra `task_update` object (operation, expected_revision, objective, set/remove_conditions…), injected by `modules/brain/loop/context/task_entry.py::entry_task_tool_specs`. That makes four small tools cost ≈7.3 K characters of schema. The model's first reply *was* correct — `propose_equals` with `{"field":"status","literal_json":"paid","task_update":{"operation":"start",…}}` — but the runtime then spent a second, forced `submit_output` call on routing metadata. With `runtime.agent_loop_max_steps = 4` (lowered to save tokens) the iteration budget was exhausted before the tool executed, so Oryn received zero proposals. The prompt's `[BUDGET TELEMETRY]` already reported `iteration_used: 2` of 4 at the entry call.

Request sizes observed through a transport wrapper: entry call ≈ 4.8 K prompt tokens (system ≈ 11.3 K chars: SAFETY, IDENTITY, TOOL SCHEMAS, TOOL RESULT FORMAT, TASK HEADER, CONSTRAINTS, BUDGET TELEMETRY), `submit_output` call ≈ 0.9 K. A default-config run used 4 LLM calls and 8,035 input tokens — the whole 8,000 tokens/minute free-tier budget.

Even with a loop budget of 12, runs still ended without executing the tool about half the time. The final text gave the cause: *"I could not safely update the task conditions. Please restate the current task and its required conditions."* That comes from `task_entry.py::apply_entry_task_context`: when the model fills the optional `task_update`, `task_context.py::resolve_entry_task_update` validates it strictly (exact quotes from the input, one patch per response). Any `ValueError` turns the whole turn into a clarification and the correctly chosen tool is dropped. When the model leaves `task_update` out, the SDK stores the input verbatim as the objective and runs the tool. So whether a custom tool runs depends on whether the model volunteers an optional argument the developer never declared.

The schema text itself tells the model to fill it: `task_context.py::with_task_update_schema` describes the argument as *"Include task_update on exactly one entry tool call per response"*. A strict provider adds a second failure mode. Groq validates tool arguments against the schema server-side and answered **HTTP 400 `tool call validation failed … /task_update/set_conditions/0/question_quote: minLength`** for an imperfect value. The SDK then retried, hit the per-minute token limit, and the run ran past Oryn's 30 s timeout.

**What Oryn does.**
1. Inside its isolated worker, Oryn stops offering `task_update` on its own four tools by wrapping `with_task_update_schema`. Tools that are not Oryn's, and `required=True` cases, keep the SDK behaviour. Measured effect: tool schema 7,302 → **1,602 characters**, entry prompt 4,806 → **3,151 tokens**, clean tool calls, ≈8 s per interpretation.
2. It wraps `resolve_entry_task_update`. On the first input a stray `task_update` is dropped and the SDK default applies (input verbatim as the objective). On a clarification answer, where an active task context exists and the SDK demands a `task_update`, it keeps the active task unchanged, but only when every call is an Oryn tool.
3. `scripts/harden_agent_config.py` turns off memory, self-improvement, the complex-request planner and debug probes, and keeps `agent_loop_max_steps = 12`.
4. `cancel_event` stops the turn once the one proposal is held at the approval gate.

All of this is in `oryn/agent_worker.py::tolerate_stray_task_update` and covered by `tests/test_worker.py`.

**Suggestion.**
- Make `task_update` opt-in per tool, or skip it for tools registered on a typed `Agent`.
- Do not instruct the model to include an argument the developer never declared.
- Document the minimum loop budget for the entry → decide → execute sequence.

## 4. A clarification answer in the same session needs an explicit nudge

**Case.** Turn 1: *It should be fine.* → `ask_clarification`. Turn 2 in the same `session_id`, with the answer as a JSON object `{"answer_to_your_question": "completed", …}`.

**Expectation.** The model proposes `propose_equals(completed, true)`.

**Actual.** The session history was replayed (6 messages instead of 4), but `qwen/qwen3.8-27b` answered in plain text (`finish_reason=stop`, 758 chars, no tool call). After the reply was phrased as an instruction (*"The developer answered your clarifying question with "completed"… call exactly one of propose_exists, propose_type or propose_equals"*), the model called `propose_equals {"field":"completed","literal_json":"true"}`. The runtime then rejected that turn for the missing `task_update` (§3), which Oryn now handles.

**Checked again on 8 December** (`python scripts/probes/session_continuity.py`): the question is replayed on turn 2 because Oryn stops turn 1 early. A turn that completes is not replayed to a new `Agent` without a `thread_id`, which is what [#941](https://github.com/openminion/openminion/issues/941) describes.

**0.1.26** adds `Agent.run(..., resume=True)`. In our probe a new `Agent` on the same `session_id` then received the completed first turn, including its tool call and result; without the flag it did not. Reproduce: `python scripts/probes/cancel_after_tool.py --resume` (the `control` lines). Oryn still runs on 0.1.24.

**Suggestion.** A documented pattern for "answer to the agent's own question" turns, for example a typed `Agent.answer(question_id, value)` that carries the pending clarification, would make sessions predictable across models.

## 5. A tool that ran is recorded as not completed when it sets `cancel_event`

**Case.** A single-decision agent sets `cancel_event` inside the tool once it has what it needs.

**Expectation.** The transcript says the tool ran.

**Actual.** The handler completes and its side effect happens, but the call is closed as `TURN_INTERRUPTED` — *"Turn ended before tool call completed."* — and the next turn on the session is told so. `modules/brain/adapters/tool/results.py` calls `raise_if_cancelled()` right after the handler returns. For a send or pay tool the model would be right to retry.

**Reproduce** (no key): `python scripts/probes/cancel_after_tool.py`. Present in 0.1.24, 0.1.25 and 0.1.26.

**Upstream (15 December).** A maintainer reproduced it on `dev` at `9d06c026`, including replay after reopening the store, and noted one error in our report: no `tool.execution.failed` event is emitted on this path, because `except Exception` does not catch `asyncio.CancelledError`. A fix is on hold on their side; their next update is due by 22 December.

**Follow-up (15 December, evening).** The maintainer then checked the recovery ordering independently with a controlled run: the caller-side recovery wrote `TURN_INTERRUPTED` before the worker had finished, and the worker's real result later hit the existing session-event idempotency conflict, so reopening the session replayed the interrupted result. They agreed that moving the two cancellation checks is not enough and asked that any proposal keep to the existing execution, transcript and recovery owners and show how they settle on one terminal outcome while cancellation still stops later dispatch and model work. They did not adopt our run counts, and no competing implementation is being started.

**What Oryn does.** Nothing is at risk: its only affected tool asks a question. The proposer example cancels from the approval callback, where the tool has not run.

## 6. `openminion memory blocks pin` succeeds, but the block never reaches a turn

**Case.** Keep the approved rules of an endpoint in agent memory.

**Actual.** The CLI returns `ok: true`, the block lists, and no model request contains it through any supported configuration, with `runtime.memory_enabled` true or false. `ContextConfig.memory_blocks_enabled` is `False`, `load_config()` ignores its arguments, and no construction site passes another value.

**Reproduce** (no key): `python scripts/probes/memory_blocks.py`. Verified on 0.1.25 and 0.1.26.

**Upstream (15 December).** A maintainer confirmed the configuration and bootstrap gap on `dev` at `9d06c026`, and noted that the context component does accept explicit constructor injection, so the limit is in how the runtime builds it. A fix is on hold on their side; they will revisit by 22 December. After our reply they agreed the wording is consistent with the current bootstrap and factory owners: both the enable flag and the store wiring are needed. Our additional results are contributor evidence, not release qualification.

**What Oryn does.** Approved rules are kept in a plain suite file (`oryn/suite.py`) and rerun without a model.

## 7. Scheduling fits agents that think on each tick, not deterministic checks

`openminion cron create` stores an instruction that runs as a model turn inside the daemon; `cron run` only queues it, and without `openminion daemon start` nothing executes. We found no documented way to give a scheduled turn the functions an `Agent(tools=...)` holds in our process. A periodic Oryn check needs no model, so `python -m oryn.suite watch` does it. Probe: `python scripts/probes/cron_task.py`.

## 8. The default Groq strategy asks for two tool-call formats at once

With `tool_call_strategy: "hybrid"` (what `openminion setup --provider groq` writes), each request carries native `tools` **and** a system instruction to reply with `{"tool_calls": [...]}` JSON. In the first matrix `qwen3.8-27b` answered in that text form in 6 of 18 runs, and `gpt-oss` models five times called a tool named `json` that does not exist (Groq HTTP 400).

We tested the obvious conclusion with an A/B against `"native"` ([TOOL-CALL-STRATEGY.md](TOOL-CALL-STRATEGY.md)). `native` removed the instruction and the text-form calls, but HTTP 400s occurred under both settings, the `json` error did not recur under either, and pass rates did not improve. **So we do not claim the instruction causes failures.** `qwen` was also cut short by rate limits, which makes this A/B small.

## Live results

See [EVIDENCE.md](EVIDENCE.md) for request ids, timings and on-chain transactions. Reproduce with `python scripts/live_check.py --samples 3` (65 s between samples on free tiers).
