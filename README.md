<div align="center">
  <img src="docs/readme/icon.svg" alt="Oryn" width="84">
  <h1>Oryn</h1>
  <p><strong>Your API returns 200. Does it still work?</strong></p>
  <p>Compare two JSON responses from the same endpoint, describe what must stay true in one sentence, and an <a href="https://github.com/openminion/openminion">OpenMinion</a> agent proposes a strict rule. You confirm it, plain Python checks every item, and you get the exact JSON path of every item that broke.</p>
  <p>
    <a href="#try-it-in-two-minutes"><strong>Try it</strong></a>
    &nbsp;|&nbsp;
    <a href="#openminion-sdk-workflow"><strong>OpenMinion workflow</strong></a>
    &nbsp;|&nbsp;
    <a href="#building-blocks-tested"><strong>Building blocks tested</strong></a>
    &nbsp;|&nbsp;
    <a href="#what-we-learned"><strong>What we learned</strong></a>
    &nbsp;|&nbsp;
    <a href="docs/EVIDENCE.md"><strong>Live evidence</strong></a>
    &nbsp;|&nbsp;
    <a href="#on-chain-receipts"><strong>On-chain receipts</strong></a>
  </p>
  <p>
    <img alt="OpenMinion 0.1.24" src="https://img.shields.io/badge/OpenMinion-0.1.24-76E8C0?style=for-the-badge&labelColor=0B0B0B">
    <img alt="Groq qwen3.8-27b" src="https://img.shields.io/badge/Model-qwen3.8--27b_on_Groq-1E1E1E?style=for-the-badge">
    <img alt="Python 3.11+" src="https://img.shields.io/badge/Python_3.11+-3776AB?style=for-the-badge&logo=python&logoColor=white">
    <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white">
    <img alt="React 19" src="https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB">
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
    <img alt="Tests" src="https://img.shields.io/badge/Tests-95_pytest_·_6_vitest_·_10_forge-F2CB80?style=for-the-badge&labelColor=0B0B0B">
    <img alt="Arbitrum Sepolia 421614" src="https://img.shields.io/badge/Arbitrum_Sepolia-421614-28A0F0?style=for-the-badge">
    <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge"></a>
  </p>
</div>

<img src="docs/readme/landing.jpg" alt="Oryn landing page: Your API returns 200. Does it still work?" width="100%">

<img src="docs/readme/demo.gif" alt="Task #42 end to end: the expectation is typed, the OpenMinion agent proposes completed equals true, the approval gate holds it, the rule is confirmed, the regression is shown at /1/completed, then the value is fixed and the same rule passes" width="100%">

| A real model-backed run | Tested | One repeatable workflow |
|---|---|---|
| OpenMinion 0.1.24 with Groq `qwen/qwen3.8-27b`: 3 of 3 live runs proposed the right rule, median 9.3 s ([evidence](docs/EVIDENCE.md)) | 95 backend tests (evaluator, API, the SDK worker, suites, the matrix and a real-SDK example), 6 frontend tests, 10 contract tests including a 1024-run fuzz | Two responses + one sentence → one confirmed rule → a verdict with the JSON path of every failing item, ready to paste into a PR |

## The story

Oryn catches the API regressions a 200 hides. Describe what must stay true in one sentence; an OpenMinion agent proposes a strict rule, you approve it, and plain Python checks every item.

Building it doubled as a stress test of OpenMinion: the same cases run across three models on 0.1.25 ([provider matrix](docs/PROVIDER-MATRIX.md)), and what broke is written up with keyless reproductions, separating what others had already reported from what is new ([findings](#findings-and-upstream-contributions)).

---

## Hackathon #5 submission

Built for [Cortensor Hackathon #5](https://dorahacks.io/hackathon/2418/detail) ([rules](https://docs-v2.cortensor.network/ecosystem/hackathon-5/)). Where each checklist item lives:

| Checklist item | Where |
|---|---|
| Public repository and README with setup and run instructions | This README, [Try it in two minutes](#try-it-in-two-minutes) |
| Short explanation of the OpenMinion SDK workflow | [OpenMinion SDK workflow](#openminion-sdk-workflow) |
| One working example | Task #42 ([run it](#try-it-in-two-minutes)), recorded in [Live results](#live-results) |
| 1–5 minute demo video | [Watch the demo (2:32)](https://youtu.be/X9Pf6O-rv8A) |
| Building Blocks Tested: what was used, what worked, what did not | [Building blocks tested](#building-blocks-tested) |
| What We Learned: actionable product feedback | [What we learned](#what-we-learned), details in [docs/SDK-FINDINGS.md](docs/SDK-FINDINGS.md) |
| Bugs with steps, expected and actual behavior, safe evidence | [Findings and upstream contributions](#findings-and-upstream-contributions) |
| Portal / Gemma4 (optional) | [Cortensor Portal](#cortensor-portal) |
| Licensed code, disclosed dependencies, no secrets | [Dependencies and licenses](#dependencies-and-licenses). Keys live only in `.env` (git-ignored) or host secrets |

## The problem

- **A 200 says the request worked, not that the data is right.** A task that was done becomes not done, a price becomes a string, a field disappears, and every dashboard stays green.
- **Schema tests miss it.** The shape is still valid. What changed is a value that callers depend on.
- **Writing a check for each case is slow,** so the regression ships and a user finds it.

## The solution

| Problem | How Oryn handles it |
|---|---|
| Turning "every task must be completed" into a check | An OpenMinion agent reads the sentence plus the field names and JSON types (never values) and proposes one rule: `exists`, `type` or `equals` |
| Trusting an AI with the result | The agent only proposes. Its proposal is held at OpenMinion's approval gate until you confirm, and a deterministic Python evaluator applies it |
| Vague or double expectations | The agent asks one clarifying question instead of guessing, and your answer continues the same agent session |
| Proving what broke | Every failing item comes back with its index, id, RFC 6901 JSON Pointer (`/1/completed`), expected and actual value |
| Sharing the result | Copy a Markdown report for the PR. Optionally anchor its hash on Arbitrum Sepolia so anyone can check it later |

## How it works

1. **Load two responses.** Paste them, or load the Task #42 example: `GET /api/demo/tasks/before` and `/after`, both HTTP 200.
2. **Describe the expectation.** *Every returned task must be completed.*
3. **The agent proposes, the gate holds.** `propose_equals(completed, true)` is held at the approval gate and shown to you as `completed equals true`.
4. **Confirm and run.** Python checks every item on both sides: **Regression detected**, Before 2/2, After 1/2, `After /1/completed (id 42): expected true, got false`.
5. **Fix and rerun.** Edit the value. The old verdict is marked out of date until you run the same rule again: **Expectation preserved**.

```mermaid
flowchart LR
  E[Expectation + field names/types] --> A[OpenMinion Agent]
  A -->|one tool call| G{Approval gate}
  G -->|held, shown to you| U[You confirm or edit]
  A -->|vague| Q[ask_clarification] -->|answer, same session| A
  U --> P[Python evaluator]
  B[(Before JSON)] --> P
  C[(After JSON)] --> P
  P --> V[Verdict + JSON Pointer evidence] --> R[PR report / on-chain receipt]
```

Five verdicts: Pass→Fail **Regression detected**, Fail→Pass **Issue resolved**, Pass→Pass **Expectation preserved**, Fail→Fail **Fails in both versions**, an empty side **Inconclusive**. Types are never coerced: `false` is not `0` or `"false"`, and a missing key is not `null`.

## OpenMinion SDK workflow

Each interpretation runs [`oryn/agent_worker.py`](oryn/agent_worker.py) in its own child process with a private `OPENMINION_HOME`.

1. **A typed `Agent` with four tools.** `propose_exists`, `propose_type` and `propose_equals` are actions, so they have no read-only scope. `ask_clarification` changes nothing, so it is `READ_ONLY`.
2. **The action policy asks before an action runs.** OpenMinion calls `approval_callback` before any `propose_*` tool executes. Oryn records the proposed rule there and declines in-run, so the model never executes anything. You confirm in the browser.
3. **`cancel_event` ends the turn** as soon as the one proposal is held, which skips a closing model call nobody reads.
4. **Sessions carry clarifications.** When the agent asks a question, the server keeps that session's home for 10 minutes; your answer runs with the same `session_id`, so the model sees its own question. This works because Oryn stops the first turn early; see [finding 4](#findings-and-upstream-contributions).
5. **Diagnostics come back to the UI.** `AgentRunResult.run_state`, `run_id`, `stats` and the approval id are shown under *How OpenMinion produced this*.

```python
@tool(idempotent=True)                          # an action: the policy must ask first
def propose_equals(field: str, literal_json: str) -> str: ...

@tool(min_scope="READ_ONLY", idempotent=True)   # a question: runs without approval
def ask_clarification(question: str, candidate_fields: str = "") -> str: ...

with Agent(instructions=INSTRUCTIONS, config_path=config, model=model,
           session_id=session_id, tools=[propose_exists, propose_type, propose_equals, ask_clarification]) as agent:
    result = agent.run(message, timeout_seconds=28, cancel_event=stop, approval_callback=approval)
```

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as FastAPI
  participant W as Worker (child process)
  participant M as Model (Groq)
  B->>S: POST /api/interpret {expectation, fields}
  S->>W: spawn with private OPENMINION_HOME
  W->>M: Agent.run (4 tools)
  M-->>W: propose_equals(completed, true)
  W->>W: approval_callback: hold, decline in-run, cancel_event
  W-->>S: {rule, agent: {approvalGate: held, approvalId, runState, stats}}
  S-->>B: rule shown for confirmation
  B->>S: POST /api/run {before, after, confirmed rule}
  S-->>B: verdict + evidence (pure Python)
```

## Building blocks tested

| Building block | How Oryn uses it | Result |
|---|---|---|
| `Agent` + `@tool` | Typed agent, four tools, one decision per turn | ✅ Works. Accuracy depends heavily on the model, see the [provider matrix](#provider-matrix) |
| Permissions (`min_scope`) | `READ_ONLY` question runs freely; proposals need approval | ✅ Works as documented |
| Human approval (`approval_callback`) | Holds the proposal; the human confirms in the browser | ✅ Works. Also packaged as a [standalone example](examples/approval_gated_proposer) |
| Sessions (`session_id`) | A clarifying answer continues the same session | ⚠️ Works after phrasing the answer as an instruction; on 0.1.24 a completed turn is not replayed ([#941](https://github.com/openminion/openminion/issues/941)); 0.1.26 adds `resume=True`, which replayed it in our probe |
| Cancellation (`cancel_event`) | Stops the turn once the proposal is held | ⚠️ Saves a model call, but a tool that already ran is then recorded as not completed |
| Diagnostics (`run_state`, `stats`, `run_id`) | Shown in the workspace | ✅ Works |
| Providers (`openminion setup`) | Groq, three models | ⚠️ Works; free tier allows one or two runs a minute |
| Entry task context (`task_update`) | Not used by Oryn, but injected into every tool | ❌ Drops correct tool calls (already reported upstream) |
| Memory blocks (`memory blocks pin`) | Tried for remembering approved rules | ❌ Pinned blocks never reach a turn. Oryn keeps rules in a suite file instead |
| Scheduling (`openminion cron`) | Tried for periodic checks | ⚠️ Tested, not used: runs a model turn inside the daemon; our check needs no model |
| Tool-call limits | Needed exactly one proposal | ⚠️ No per-run cap; enforced in Oryn's adapter |
| Skills, delegation | Not needed for this workflow | Not tested |

## Findings and upstream contributions

Searched the tracker on 8 December 2026 before assigning a status, and again for the two new findings on 14 December (both still reproduce on 0.1.26). Details and source references: [docs/SDK-FINDINGS.md](docs/SDK-FINDINGS.md).

| # | Finding | Original or confirming | Reproduce (no key) | Status |
|---|---|---|---|---|
| 5 | A tool that ran is recorded as "ended before tool call completed" when it sets `cancel_event`; a send or pay tool would look safe to retry | New | `python scripts/probes/cancel_after_tool.py` | **Confirmed** by a maintainer: [#1164](https://github.com/openminion/openminion/issues/1164) |
| 6 | `memory blocks pin` succeeds, but the block never reaches a turn: no supported configuration turns `memory_blocks_enabled` on | New | `python scripts/probes/memory_blocks.py` | **Confirmed** by a maintainer: [#1165](https://github.com/openminion/openminion/issues/1165) |
| 3 | Injected `task_update` turns a correct tool call into "please restate the task"; Groq also rejects some values with HTTP 400 | Confirms [#719](https://github.com/openminion/openminion/issues/719), [#718](https://github.com/openminion/openminion/issues/718), [#895](https://github.com/openminion/openminion/issues/895) | matrix case `task42-no-hardening` | Data drafted for #719 |
| 4 | A clarification answer needs an explicit instruction, and only an interrupted turn is replayed | Related to [#941](https://github.com/openminion/openminion/issues/941) | `python scripts/probes/session_continuity.py` | Documented |
| 1 | No per-run limit on tool calls | Enhancement | – | Documented |
| 2 | No ephemeral session option for stateless services | Enhancement | – | Documented |

## What we learned

1. **Cancellation should not rewrite history.** If a handler returned, the transcript should say so. This matters most for the agents that need approval gates: the ones that send, pay or delete.
2. **A CLI that writes should have a reader.** Memory blocks can be pinned and listed while no turn can ever use them; either wire the flag or warn on `pin`.
3. **`task_update` should be opt-in per tool.** In our runs it was the difference between a tool running and "please restate the task".
4. **Pick the model per workflow.** On the same five cases `qwen3.8-27b` was far steadier than the two `gpt-oss` models, mostly on knowing when to ask.
5. **Add `max_tool_calls`, an ephemeral session and a typed answer to a clarification.** Single-decision agents need all three and currently build them around the SDK.
6. **Approval gates fit "AI proposes, code executes" well.** Holding the action, showing it to a person and executing it elsewhere needed no workaround.

## Provider matrix

54 runs on `openminion==0.1.25` through Oryn's worker, 3 samples per case, 6 cases per model (including one with our `task_update` workaround off). Full table, latency, tokens and failure kinds: [docs/PROVIDER-MATRIX.md](docs/PROVIDER-MATRIX.md); raw data with request ids: [docs/matrix/](docs/matrix).

| Model (Groq) | Runs passed | Weakest case |
|---|---|---|
| `qwen/qwen3.8-27b` | 16/18 | two conditions at once: proposed instead of asking (2/3) |
| `openai/gpt-oss-120b` | 10/18 | session continuation and the no-workaround case (1/3 each) |
| `openai/gpt-oss-20b` | 12/18 | two conditions at once (0/3) |

Samples are small, so read them as observations. The approval gate means a wrong proposal is something you see and correct, not something that runs.

```powershell
python scripts/provider_matrix.py          # paced to rate limits, resumes where it stopped
```

## Rule suites: rerun without a model

Rules you confirmed can be saved per endpoint and checked again in CI or on a schedule. No model, no key.

```powershell
python -m oryn.suite run examples/suites/tasks.json --report            # exit 1 on a failing rule
python -m oryn.suite add my.json --op equals --field status --value '"paid"' --baseline old.json --current https://api.example.com/orders
python -m oryn.suite watch examples/suites/cortensor-gateway.json --every 300
```

`examples/suites/cortensor-gateway.json` guards the public Cortensor gateway `/health` response: status, maintenance mode and service name. History records counts and JSON paths, never values. This is a local tool; the web server never fetches URLs for you.

## Live results

| Case | Result | Evidence |
|---|---|---|
| Task #42, 3 samples 65 s apart | 3/3 `completed equals true`, all Regression detected, median 9.31 s, max 9.71 s | requests `0437590893fa4676`, `ede751b7a0574033`, `48ad8e738a964df0` |
| Same flow in the browser | Proposed in 13.6 s, Before 2/2, After 1/2, no page errors | request `12d02afeae404386` |
| Orders, different field names | `status equals "paid"` in 7.9 s | worker trace |
| Vague: *It should be fine.* | One question with options id / done / completed | worker run |
| Two conditions in one sentence | Asked to pick one supported condition | worker run |
| Session continuation | Same session, proposal held at the gate | request `1f3d4401db784f5d` |
| Deploy config (sanitized `deploy/agents.json`) | Rule proposed in 10.3 s, Regression detected | request `c0f7b5d34d1a4f41` |

Reproduce with `python scripts/live_check.py --samples 3`. More in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## Cortensor Portal

Portal is optional for this hackathon. Oryn is not tested on Portal yet: we have no Portal API key. The integration path and a matrix target are ready:

```powershell
$env:CORTENSOR_API_KEY = '<portal key>'
.\scripts\setup_provider.ps1 -Provider cortensor-portal -Model oss-20b
# set ORYN_AGENT_MODEL=oss-20b in .env, restart, then: python scripts/live_check.py
```

Open question to report back: OpenMinion 0.1.24 describes Portal as supporting experimental native tool calls, while the Portal docs say tool calling is not exposed on the hosted compatibility routes. Oryn depends on tool calls, so this run will answer it.

## On-chain receipts

Optional. **Anchor on-chain** writes `sha256(report)`, `sha256(rule)`, the verdict and four counts to an append-only, ownerless registry. No values, field names or text leave the server. The contract re-derives the verdict from the counts and rejects mismatches, duplicates and zero hashes. Running the same check twice gives the same hash, so the second time Oryn links the first receipt.

| Deployment | |
|---|---|
| Network | Arbitrum Sepolia · chain `421614` |
| Registry | [`0x5617cA05A778DD09d7181CDF016569036d454c0f`](https://sepolia.arbiscan.io/address/0x5617cA05A778DD09d7181CDF016569036d454c0f) |
| Deploy transaction | [`0x0818ab4a…affd484`](https://sepolia.arbiscan.io/tx/0x0818ab4a37a3d1f33f1d0be6f20daac1268cc1189649dbf66e2b28308affd484) · block `334110695` |
| Task #42 receipt (Regression) | [`0x15e7bd24…cced0da53`](https://sepolia.arbiscan.io/tx/0x15e7bd24539f4223a43f507088255455f5505a17c97eb3eedb1595fcced0da53) |
| Receipt from the UI (Expectation preserved) | [`0xe7a5236e…3b664ad`](https://sepolia.arbiscan.io/tx/0xe7a5236e59477b4975ecf55ef102de83959814f3570904f3dc8c0474e3b664ad) |
| Contract · tests | [`OrynReportRegistry.sol`](contracts/src/OrynReportRegistry.sol) · 10 Foundry tests incl. 1024-run fuzz |
| Record | [`contracts/DEPLOYMENTS.md`](contracts/DEPLOYMENTS.md), with a `cast` command to read a receipt back |

<img src="docs/readme/proof.jpg" alt="The PR comment Oryn produces and the matching on-chain receipt on Arbitrum Sepolia" width="100%">

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React + TS + Vite<br/>landing / and workspace /app]
  end
  UI -- same origin --> API[FastAPI + Pydantic]
  API -- spawn per request --> W[oryn.agent_worker<br/>OpenMinion Agent]
  W -- tool calls --> LLM[(Groq or any OpenMinion provider)]
  API --> EV[Python evaluator]
  API -. optional .-> RPC[(Arbitrum Sepolia)] --> REG[OrynReportRegistry]
  API --> Q[(SQLite rate limits)]
```

- **The model only proposes.** It sees the expectation, field names and JSON types, never values. Exactly one validated tool call is accepted per run; anything else returns 503 and keeps your draft.
- **Python decides.** [`oryn/evaluator.py`](oryn/evaluator.py) checks every item on both sides in about 1–3 ms for 500 items.
- **Each run is isolated.** Own process, own `OPENMINION_HOME`, 30 s hard timeout, deleted afterwards.
- **No database.** Responses are checked in memory and never stored or logged. The only state is a rate-limit counter.

## Try it in two minutes

Requirements: Python 3.11+, Node 24+, a free [Groq API key](https://console.groq.com/keys).

```powershell
git clone https://github.com/SannyDermawan/Oryn; cd Oryn
python -m venv .venv
.\.venv\Scripts\python -m pip install -e ".[anchor,dev]"
cd frontend; npm ci; npm run build; cd ..
"GROQ_API_KEY=<your key>" | Out-File -Encoding utf8 .env
.\scripts\setup_provider.ps1 -Provider groq -Model qwen/qwen3.8-27b   # prints 3 lines to add to .env
.\scripts\start.ps1                                                   # http://127.0.0.1:8080
```

macOS / Linux: `source .venv/bin/activate`, run the same `openminion setup --provider groq --model qwen/qwen3.8-27b --no-chat --check-provider` with `OPENMINION_HOME=.openminion`, then `python scripts/harden_agent_config.py <agents.json>` and `python -m oryn.app`. Or skip setup and use the ready config: `ORYN_AGENT_CONFIG=deploy/agents.json`.

**The 60-second path in the app:**

1. Open `/app` → **Load Task #42 example**. Two real responses arrive, both HTTP 200.
2. **Interpret rule.** The agent proposes `completed equals true`.
3. **Confirm & run** → **Regression detected**: item id 42 has `completed = false`.
4. **Fix the failing item** → the verdict turns *out of date* → **Re-run same rule** → **Expectation preserved**.
5. Optional: **Copy PR report** or **Anchor on-chain**.

The banner at the top of the workspace always says what just happened and offers the next button. If the free model quota is cooling down, it shows a countdown and a **Choose rule myself** path; the check itself never needs AI. A second example uses different field names: **Load example → Orders · paid vs pending** (`status` `"paid"` vs `"pending"`).

## Tests

| Suite | Command | Result |
|---|---|---|
| Evaluator, API, SDK worker, anchoring, suites, matrix, proposer example | `.\.venv\Scripts\python -m pytest -q` | 95 passed |
| Frontend unit | `cd frontend; npx vitest run` | 6 passed |
| Contract, 1024 fuzz runs | `cd contracts; forge test` | 10 passed |
| Real model, end to end | `python scripts/live_check.py --samples 3` | 3/3 canonical, see [Live results](#live-results) |

Covered: all five verdicts, missing vs `null`, `false` / `0` / `"false"`, `1` / `1.0`, duplicate ids and keys, >20 failures, 501 items, 129 KiB, invalid JSON with line and column, nested values, timeouts, 429s and malformed model output, exactly one proposal, session continuation, the approval gate, `task_update` handling, and anchor calldata.

## Environment

| Variable | Purpose |
|---|---|
| `GROQ_API_KEY` (or another provider key) | Read by OpenMinion on the server only |
| `ORYN_AGENT_CONFIG` | Path of the OpenMinion `agents.json` ([`deploy/agents.json`](deploy/agents.json) is a sanitized one) |
| `ORYN_AGENT_MODEL` · `ORYN_PROVIDER_LABEL` · `ORYN_MODEL_LABEL` | Model id, and the labels shown in the UI |
| `ORYN_TIMEOUT` | Hard timeout per interpretation, default 30 s |
| `ORYN_PER_MINUTE` · `ORYN_DAILY_LIMIT` · `ORYN_QUOTA_DB` | Rate limits (6 per minute per client, 100 per day) and their SQLite file |
| `ORYN_ANCHOR_CONTRACT` · `ORYN_ANCHOR_RPC` · `ORYN_ANCHOR_PRIVATE_KEY` | Optional anchoring; a testnet-only key |

## API

```http
GET  /api/demo/{tasks|orders}/{before|after}   HTTP 200 fixtures
GET  /healthz · /readyz · /api/config          liveness, readiness (no secrets), UI status
POST /api/interpret  {expectation, fields:[{name,types}], revision, sessionId?, answer?}
     -> {kind:"rule", rule, summary, agent} | {kind:"clarify", question, options, sessionId, agent}
POST /api/run        {before, after, rule, revision} -> {verdict, before, after, report, reportHash, durationMs}
POST /api/anchor     {reportHash} -> {txHash, explorerUrl, alreadyAnchored?}
```

Errors are JSON `{code, message, requestId, field?, line?, column?, retryAfter?}`: 400 malformed JSON, 413 size, 422 schema, 429 quota with `Retry-After`, 503 provider, 504 timeout. Limits: 128 KiB and 500 items per side, 100 fields, expectation up to 500 characters.

## Deploy

Free setup: the backend (which also serves the web app) runs as a Docker Space on Hugging Face, and Vercel serves the frontend and proxies `/api/*` to it, so the browser stays on one origin.

1. **Hugging Face Space:** SDK Docker, template Blank, CPU basic. Upload [`deploy/huggingface/README.md`](deploy/huggingface/README.md) and [`Dockerfile`](deploy/huggingface/Dockerfile); it builds this repository's `main`. Add the secret `GROQ_API_KEY` (and optionally `ORYN_ANCHOR_PRIVATE_KEY`). Check `https://<user>-<space>.hf.space/readyz`. Use **Factory rebuild** to ship new commits.
2. **Vercel:** import this repository with Root Directory `frontend`. [`frontend/vercel.json`](frontend/vercel.json) builds Vite and rewrites `/api/*` to the Space; change the host there if your Space URL differs from `sannydermawan-oryn.hf.space`.
3. **Any other Docker host:** `docker build -t oryn . && docker run -p 8080:8080 -e GROQ_API_KEY=... oryn`.

The image carries a sanitized agent config with no keys and no machine paths, and trusts the host's proxy headers so rate limits see the real client.

## Constraints and roadmap

**Known constraints**

- One rule per run, on top-level fields of a flat JSON array. Nested JSON, aggregates and two conditions at once are out of scope; the agent asks you to pick one.
- The free Groq tier allows one or two interpretations a minute. The workspace counts down and offers the manual rule path meanwhile.
- Not yet tested on Cortensor Portal (see [above](#cortensor-portal)).

**Roadmap**

- Wire rule suites into CI: baseline from the main deployment, current from a preview.
- Save a confirmed rule to a suite from the web app.
- Portal as the default hosted model once tool calls are confirmed there.
- Fix PRs for the two new findings: both are confirmed by a maintainer, and upstream implementation is on hold (next update due 22 December).

## Dependencies and licenses

| Dependency | Used for | License |
|---|---|---|
| [OpenMinion](https://github.com/openminion/openminion) 0.1.24 | Agent runtime, tools, approval, sessions | Apache-2.0 |
| FastAPI · Pydantic · Uvicorn · httpx | API server and validation | MIT · MIT · BSD-3-Clause · BSD-3-Clause |
| eth-account (optional) | Signing anchor transactions | MIT |
| React · React Router · Vite · lucide-react | Web app | MIT · MIT · MIT · ISC |
| Inter · Geist · IBM Plex Mono (Fontsource) | Type | OFL-1.1 |
| Foundry · forge-std | Contract build and tests | MIT / Apache-2.0 |

The model runs on Groq under your own key. No data set or third-party code is vendored.

## Repository map

```
oryn/            FastAPI app, evaluator, OpenMinion worker, quotas, optional anchoring
frontend/        React + TypeScript + Vite (landing /, workspace /app)
contracts/       Foundry project: OrynReportRegistry, tests, deploy script
deploy/          sanitized agent config and the Hugging Face Space files
examples/        approval-gated proposer, rule suites
fixtures/        Task #42 and orders demo responses
tests/           pytest suites
scripts/         start, provider setup, live check, provider matrix, SDK probes
docs/            SDK findings, live evidence, README images
archive/         the earlier Flask prototype, kept for reference
```

## License

MIT, see [LICENSE](LICENSE). Built for [Cortensor Hackathon #5](https://dorahacks.io/hackathon/2418/detail) with the [OpenMinion](https://github.com/openminion/openminion) 0.1 Python SDK.
