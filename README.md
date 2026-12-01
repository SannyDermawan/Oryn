# Oryn

**Your API returns 200. Does it still work?**

Oryn shows when an API still answers HTTP 200 but the payload already breaks what developers expect. Paste two JSON responses (Before = baseline, After = candidate), write one expectation in plain English, confirm the rule an [OpenMinion](https://github.com/openminion/openminion) agent proposes, and copy evidence of every failing item into your pull request.

```
Regression detected | completed equals true
Before: 2 of 2 passed. After: 1 of 2 passed.
After /1/completed (id 42): expected true, got false.
```

Built for **Cortensor Hackathon #5**.

### For judges: the 60-second path

1. Open `/app` and click **Load Task #42 example**. Two real responses arrive from the demo endpoint, both **HTTP 200**.
2. Click **Interpret rule**. The OpenMinion agent (Groq `qwen/qwen3.8-27b`) proposes `completed equals true`.
3. Click **Confirm & run**. The result reads **Regression detected**: *item id 42 has completed = false instead of true.*
4. Click **Fix the failing item**. The verdict is flagged *out of date*. Click **Re-run same rule** to get **Expectation preserved**.
5. Optional: **Copy PR report**, or **Anchor receipt** to write the verdict hash to Arbitrum Sepolia.

The banner at the top of the workspace always says what just happened and offers the one next button. If the free model quota is cooling down, it shows a countdown and a **Choose rule myself** path. The check itself never needs AI.

---

## Quick start (Windows, PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -e ".[anchor,dev]"
cd frontend; npm ci; npm run build; cd ..
.\scripts\start.ps1
```

Open **http://127.0.0.1:8080/**. `start.ps1` loads `.env`, creates the venv and builds the frontend when they are missing.

macOS / Linux: same commands with `source .venv/bin/activate` and `python -m oryn.app`.

### Development with hot reload

```powershell
.\.venv\Scripts\python -m oryn.app          # API on :8080
cd frontend; npm run dev                     # UI on :5173, proxies /api to :8080
```

## Try it in 60 seconds

1. Landing → **Try live example**. The workspace fetches `/api/demo/tasks/before` and `/after` (both HTTP 200) and fills the expectation *“Every returned task must be completed.”*
2. **Interpret rule** (`Ctrl ↵`). The agent proposes `completed equals true`. Correct the field, check or value if needed.
3. **Confirm & run** → *Regression detected*, Before 2/2, After 1/2, evidence `After /1/completed (id 42): expected true, got false`. **Copy report**.
4. In the After editor change `false` to `true`. The old result is labeled **Out of date** and Copy is disabled. Interpret, confirm → **Expectation preserved**, 2/2 on both sides.

No model configured yet? The rule panel shows *Model unavailable* with **Retry** and **Choose rule manually** (clearly labeled “no model call”), so the evaluator path stays testable.

Different field names work the same way: **Load example → Orders** (`status` `"paid"` vs `"pending"`), expectation *Every order must have status equal to "paid".*

## Enabling the real model (OpenMinion 0.1.24)

Oryn pins `openminion==0.1.24`. Any provider with native tool calling works; tested presets are listed by `openminion setup --list-providers` (OpenAI, Anthropic, OpenRouter, Groq, Cerebras, Cortensor Portal/Router, Ollama, …).

```powershell
$env:GROQ_API_KEY = '<your key>'           # or put it in .env
.\scripts\setup_provider.ps1 -Provider groq -Model qwen/qwen3.8-27b
```

The script runs `openminion setup --provider … --model … --no-chat --check-provider` with `OPENMINION_HOME=.openminion` (git-ignored), then `scripts/harden_agent_config.py`, which tunes the config for a stateless single-decision agent (memory, self-improvement, planner and debug probes off; retries 2; loop budget 12). It prints the three lines to add to `.env`. The server reads `.env` itself on start.

> **Rate limits.** One interpretation costs ≈4 K input tokens (entry call ≈3.1 K + routing call ≈0.9 K) after Oryn stops offering the SDK's `task_update` argument. Groq's free tier allows 7–8 K tokens per minute per model, so expect one or two interpretations per minute; Oryn returns a 429 with `Retry-After` and keeps the draft. See [docs/SDK-FINDINGS.md](docs/SDK-FINDINGS.md) §3.

### Using Cortensor Portal instead of Groq

Portal is Cortensor's hosted, OpenAI-compatible gateway (`https://api.cortensor.app/v1`, models `oss-20b`, `oss-120b`, `qwen`, `gemma4`). It needs a Portal API key; access is coordinated by the hackathon team on the Cortensor Discord and is optional for qualification. With a key:

```powershell
$env:CORTENSOR_API_KEY = '<portal key>'     # or put it in .env
.\scripts\setup_provider.ps1 -Provider cortensor-portal -Model oss-20b
# then set ORYN_AGENT_MODEL=oss-20b (and the labels) in .env and restart
```

Caveat: Oryn relies on native tool calls. OpenMinion 0.1.24 describes Portal as *experimental hosted text, streaming, and native tool calls*, while the Portal docs (updated 2026-07-13) say tool calling *is not exposed on the hosted compatibility routes*. Test one interpretation with `scripts/live_check.py` before relying on it.

| Variable | Purpose |
| --- | --- |
| `ORYN_AGENT_CONFIG` | Absolute path of the private `agents.json` |
| `ORYN_PROVIDER_LABEL`, `ORYN_MODEL_LABEL` | Shown in the UI and recorded with evidence (no secrets) |
| provider key (`GROQ_API_KEY`, `CEREBRAS_API_KEY`, `OPENROUTER_API_KEY`, `CORTENSOR_API_KEY`, …) | Read by OpenMinion on the server only |

Verify with a real call: `.\.venv\Scripts\python scripts\live_check.py` (one sample) or `--samples 3` for median/max latency. Each line prints request id, tool, duration and verdict. **Recorded results** (3/3 canonical, median 9.3 s, plus the orders, vague and two-condition cases and on-chain receipts) are in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## How it works

```
Browser (React + TS + Vite)          FastAPI + Pydantic (same origin)               Child process
  landing  /                 GET  /api/demo/{tasks|orders}/{before|after}
  workspace /app      ──►    POST /api/interpret  ── fields+types+expectation ──►  oryn.agent_worker
                                                   ◄── exactly one tool call ────  OpenMinion Agent
                             POST /api/run        ── pure Python evaluator (oryn/evaluator.py)
                             POST /api/anchor     ── optional receipt on Arbitrum Sepolia
```

* **The model only proposes.** It sees the expectation plus field names and JSON types — never values. Four tools: `propose_exists`, `propose_type`, `propose_equals`, `ask_clarification`. The adapter accepts exactly one validated call per session; anything else is a 503 with the draft kept.
* **OpenMinion building blocks used.**
  * **Agent + tools:** a typed `Agent` with four `@tool` functions, one decision per turn.
  * **Permissions:** `ask_clarification` is `READ_ONLY`, so it runs freely. The `propose_*` tools have no read-only scope, so the action policy must ask before they run.
  * **Human approval:** `approval_callback` is the approval gate. The proposed action is held there and the in-run execution is declined. The human confirms in the browser, and Python executes the confirmed rule; the model never does.
  * **Sessions:** when the agent asks a question, the server keeps that session's `OPENMINION_HOME` for up to 10 minutes. The developer's answer continues the same `session_id`, so the model sees its own question. The directory is deleted once a rule exists or the session expires.
  * **Cancellation:** `cancel_event` stops the turn as soon as the one proposal is held, skipping a closing model call.
  * **Diagnostics:** `AgentRunResult` `run_state`/`stats` and the approval id are returned as `agent` and shown under *How OpenMinion produced this*.
* **Python decides.** `oryn/evaluator.py` applies the confirmed rule to every item on both sides. `exists` passes on `null`; `type` distinguishes boolean from number; `equals` is strict by JSON type (`false ≠ 0 ≠ "false"`, `1 == 1.0`). Missing ≠ null.
* **Verdicts.** Pass→Fail *Regression detected* · Fail→Pass *Issue resolved* · Pass→Pass *Expectation preserved* · Fail→Fail *Fails in both versions* · an empty side *Inconclusive* (filled side's evidence still shown).
* **Evidence.** Original index, RFC 6901 JSON Pointer (`~`→`~0`, `/`→`~1`), optional id, reason, expected and actual. All items are counted; 20 failures per side are listed plus the remainder.
* **Isolation.** Each interpretation runs in its own process with its own `OPENMINION_HOME`/`OPENMINION_DATA_ROOT` (deleted afterwards, or after the clarification session closes), a 30 s hard timeout and an in-SDK `timeout_seconds`.

### API contract

| Route | Notes |
| --- | --- |
| `GET /api/demo/tasks/before`, `/after` (also `orders`) | HTTP 200, `application/json`, PRD fixtures |
| `GET /healthz` | process alive |
| `GET /readyz` | SDK installed, provider config present, web build present, anchor enabled — no secrets |
| `GET /api/config` | UI status: model configured + labels, anchor network/contract |
| `POST /api/interpret` | `{expectation, fields:[{name,types}], revision, confirmedField?, sessionId?, answer?}` → `{kind:'rule', rule, summary, revision, requestId, agent}` or `{kind:'clarify', question, options, sessionId, revision, requestId, agent}`. Send the returned `sessionId` with `answer` to continue the same agent session (open 10 min). `agent` holds `session`, `approvalGate`, `approvalId`, `runState`, `stats`. |
| `POST /api/run` | `{before, after, rule, revision}` → `{requestId, revision, rule, verdict, before, after, report, reportHash, durationMs}`; each side `{total, passed, failed, status, evidence, truncated}` |
| `POST /api/anchor` | `{reportHash}` of a run from the last hour → `{txHash, explorerUrl, …}` |

Errors are JSON `{code, message, requestId, field?, line?, column?, retryAfter?}`: **400** malformed JSON, **413** size, **422** schema (incl. duplicate keys, nested values, wrong top level), **429** quota (`Retry-After`), **503** provider, **504** timeout. Limits: 128 KiB and 500 items per side, 100 distinct fields, expectation 1–500 chars, request body 300 KiB.

### Privacy and safety

Snapshots are processed in memory only while `/api/run` executes; the server logs request id, tool, kind and duration — never bodies, values, prompts or traces. Drafts live in the browser tab (no storage). Quotas: 6 interpretations/min per client, 100/day per service (`ORYN_PER_MINUTE`, `ORYN_DAILY_LIMIT`, SQLite at `ORYN_QUOTA_DB`). Also set a spend cap at your provider.

## Optional: on-chain receipts (Arbitrum Sepolia)

`contracts/src/OrynReportRegistry.sol` is an append-only, ownerless registry. **Anchor receipt** in the results stores `sha256(report)`, `sha256(rule)`, the verdict and four counts — no values, field names or text. The contract re-derives the verdict from the counts and rejects mismatches, duplicates, zero hashes and counts over 500. The core flow never depends on it; it is disabled unless `ORYN_ANCHOR_CONTRACT`, `ORYN_ANCHOR_RPC` and a key are set.

```powershell
cd contracts
forge test                                   # 10 tests incl. 1024-run fuzz
forge script script/Deploy.s.sol --rpc-url $env:ARBITRUM_SEPOLIA_RPC --broadcast   # needs DEPLOYER_PRIVATE_KEY
```

**Live deployment:** `OrynReportRegistry` at [`0x5617cA05A778DD09d7181CDF016569036d454c0f`](https://sepolia.arbiscan.io/address/0x5617cA05A778DD09d7181CDF016569036d454c0f) on Arbitrum Sepolia (chain 421614). The first Task #42 receipt is [`0x15e7bd24…`](https://sepolia.arbiscan.io/tx/0x15e7bd24539f4223a43f507088255455f5505a17c97eb3eedb1595fcced0da53). Details and a `cast` command to read it back: [`contracts/DEPLOYMENTS.md`](contracts/DEPLOYMENTS.md).

## Tests

```powershell
.\.venv\Scripts\python -m pytest -q          # evaluator, API contract, worker and anchoring (60 tests)
.\.venv\Scripts\python -m ruff check oryn tests scripts
cd frontend; npx tsc -b; npx vitest run; npm run build
cd ..\contracts; forge test
```

Covered: Task #42 regression and fix, all five verdicts, missing vs null, `false`/`0`/`"false"`, `1`/`1.0`, boolean vs number, duplicate ids, order/length independence, >20 failures, 501 items, 129 KiB, duplicate keys (server and client), invalid JSON with line/column, nested values, 101 fields, orders fixture, timeout/429/malformed model output, one-proposal rule, request-size limit, anchor calldata layout. Evaluator: 500 items per side, 10 runs, max < 500 ms asserted (measured ≈1–3 ms).

## Deploy and rollback

```sh
docker build -t oryn:release .
docker run --rm -p 8080:8080 --env-file .env \
  --mount type=bind,src=/abs/path/.openminion,dst=/home/oryn/.openminion,readonly \
  -e ORYN_AGENT_CONFIG=/home/oryn/.openminion/<path>/agents.json oryn:release
```

Run one instance behind an HTTPS reverse proxy with request-body logging off; mount `ORYN_QUOTA_DB` on a persistent volume. On release record the git SHA, image digest, provider/model and URL, then check `/healthz`, `/readyz`, `scripts/live_check.py --base https://HOST`, both entry paths in a private window, and Copy report. **Rollback:** redeploy the previous image digest with the matching provider config (config and quota DB live outside the image).

## Repository map

```
oryn/            FastAPI app, evaluator, OpenMinion worker, quotas, optional anchoring
frontend/        React + TypeScript + Vite (landing /, workspace /app)
contracts/       Foundry project: OrynReportRegistry + tests + deploy script
fixtures/        tasks/ (Task #42) and orders/ demo snapshots
tests/           pytest suites
scripts/         start, provider setup, live model check, reference recorder
docs/            SDK findings and design notes
archive/         the earlier Flask prototype, kept for reference
```

## Design reference

Landing rhythm and motion follow [hoppscotch.com](https://hoppscotch.com/) (meteors, conic spinning borders, background shine, pointer spotlight cards, 64 s marquee, tab cross-fades at 500 ms with 200/300 ms delays, 150 ms `cubic-bezier(.4,0,.2,1)` hovers); the workspace follows [hoppscotch.io](https://hoppscotch.io/)'s request bar → tabs → response pane. Timings were measured from recordings with `scripts/reference/record.py`. Colours: true-black canvas with the PRD accents mint `#76E8C0` (actions), coral `#FF9B97` (failures), amber `#F2CB80` (clarification). Type: Inter (UI), Plus Jakarta Sans (display), IBM Plex Mono (values, paths, JSON). `prefers-reduced-motion` shows final states immediately.
