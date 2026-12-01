# OpenMinion 0.1.24 — findings from building Oryn

Two reproducible observations from integrating `openminion==0.1.24` (Python 3.14, Windows 11). Both are read from the installed package source, so anyone can verify them without a provider key.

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

**Actual.** The session history was replayed correctly (6 messages instead of 4), but `qwen/qwen3.8-27b` answered in plain text (`finish_reason=stop`, 758 chars, no tool call). After the reply was phrased as an instruction (*"The developer answered your clarifying question with "completed"… call exactly one of propose_exists, propose_type or propose_equals"*), the model called `propose_equals {"field":"completed","literal_json":"true"}`. The runtime then rejected that turn for the missing `task_update` (§3), which Oryn now handles.

**Suggestion.** A documented pattern for "answer to the agent's own question" turns, for example a typed `Agent.answer(question_id, value)` that carries the pending clarification, would make sessions predictable across models.

## Live results

See [EVIDENCE.md](EVIDENCE.md) for request ids, timings and on-chain transactions. Reproduce with `python scripts/live_check.py --samples 3` (65 s between samples on free tiers).
