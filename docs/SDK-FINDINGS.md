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

## 3. Every custom tool gets a reserved `task_update` argument, and the entry flow needs loop budget

**Case.** Live run on Groq (`qwen/qwen3.8-27b`, free tier) for *Every order must have status equal to "paid".*

**Expectation.** The model calls `propose_equals(field="status", literal_json="paid")` and the decorated function runs.

**Actual.** The provider request showed each of Oryn's four tools carrying an extra `task_update` object (operation, expected_revision, objective, set/remove_conditions…), injected by `modules/brain/loop/context/task_entry.py::entry_task_tool_specs`. That makes four small tools cost ≈7.3 K characters of schema. The model's first reply *was* correct — `propose_equals` with `{"field":"status","literal_json":"paid","task_update":{"operation":"start",…}}` — but the runtime then spent a second, forced `submit_output` call on routing metadata. With `runtime.agent_loop_max_steps = 4` (lowered to save tokens) the iteration budget was exhausted before the tool executed, so Oryn received zero proposals. The prompt's `[BUDGET TELEMETRY]` already reported `iteration_used: 2` of 4 at the entry call.

Request sizes observed through a transport wrapper: entry call ≈ 4.8 K prompt tokens (system ≈ 11.3 K chars: SAFETY, IDENTITY, TOOL SCHEMAS, TOOL RESULT FORMAT, TASK HEADER, CONSTRAINTS, BUDGET TELEMETRY), `submit_output` call ≈ 0.9 K. A default-config run used 4 LLM calls and 8,035 input tokens — the whole 8,000 tokens/minute free-tier budget.

Even with a loop budget of 12, runs still ended without executing the tool about half the time. The final text gave the cause: *"I could not safely update the task conditions. Please restate the current task and its required conditions."* That comes from `task_entry.py::apply_entry_task_context`: when the model fills the optional `task_update`, `task_context.py::resolve_entry_task_update` validates it strictly (exact quotes from the input, one patch per response). Any `ValueError` turns the whole turn into a clarification and the correctly chosen tool is dropped. When the model leaves `task_update` out, the SDK stores the input verbatim as the objective and runs the tool. So whether a custom tool runs depends on whether the model volunteers an optional argument the developer never declared.

**What Oryn does.** `scripts/harden_agent_config.py` turns off memory, self-improvement, the complex-request planner and debug probes, and keeps `agent_loop_max_steps = 12`. Asking the model to omit `task_update` was not enough (qwen still sent it). So the worker wraps `resolve_entry_task_update` inside its own isolated process: on the **first** input only, a `ValueError` caused by a stray `task_update` drops that argument and re-applies the SDK's own default (input verbatim as objective). Active task contexts and recovery paths keep the strict behaviour (`oryn/agent_worker.py::tolerate_stray_task_update`, tested in `tests/test_worker.py`). The worker also sets the SDK `cancel_event` as soon as the one proposal is recorded, skipping the closing model call. After this, 3/3 live server samples and the orders, vague and two-condition cases all produced exactly one proposal ([EVIDENCE.md](EVIDENCE.md)).

**Suggestion.** Document the `task_update` reservation and the minimum loop budget for the entry → decide → execute sequence, and offer a lean profile for single-tool agents (no task state, no submit_output) so small rate limits suffice.

## Live results

See [EVIDENCE.md](EVIDENCE.md) for request ids, timings and on-chain transactions. Reproduce with `python scripts/live_check.py --samples 3` (65 s between samples on free tiers).
