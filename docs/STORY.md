# Oryn: story, demo script and submission text

Keep this file current. Every number here must trace to the repository: request ids and runs in
[`docs/matrix/`](matrix), tests in `tests/`, probes in `scripts/probes/`.

## Positioning

> Oryn catches the API regressions a 200 hides. Describe what must stay true in one sentence; an OpenMinion
> agent proposes a strict rule, you approve it, and plain Python checks every item. Built while stress-testing
> OpenMinion across models, with new findings separated from ones already reported.

Add "including Cortensor Portal" only after a Portal run exists.

## Two layers

1. **Product:** Oryn guards an API against value regressions: web app, PR report, rule suites for CI and schedules.
2. **Contribution:** provider matrix, keyless bug reproductions, an approval-gated proposer example.

## Video script (target 4:00, limit 1:00–5:00)

| Time | Screen | Voice-over |
|---|---|---|
| 0:00–0:30 | Landing page, "Status 200. Wrong data." cards | "This API answers 200. The task it returns used to be done, and now it is not. Nothing alerted, because the status code is fine." |
| 0:30–1:30 | `/app`: Load Task #42, Interpret rule, the held proposal, Confirm & run | "I write what must stay true in one sentence. An OpenMinion agent proposes one strict rule. It sees field names and types, never values. Its approval gate holds the call until I confirm. Then plain Python checks every item: item 42, at /1/completed, is false." |
| 1:30–2:15 | "How OpenMinion produced this" panel; then a vague sentence, the question, the answer; then `python -m oryn.suite watch examples/suites/tasks.json --every 5 --count 3` | "Tools with permissions, the approval gate, a session that carries a clarifying question, and run diagnostics. Confirmed rules are saved to a suite and rerun without any model." |
| 2:15–3:15 | `docs/PROVIDER-MATRIX.md` | "The same cases across three models on OpenMinion 0.1.25, 54 runs. qwen passed 16 of 18, the gpt-oss models 10 and 12. The weak spot is knowing when to ask instead of guessing, which is why a person approves every rule." |
| 3:15–3:45 | `python scripts/probes/cancel_after_tool.py`, then the memory probe; the upstream issues | "Two things we had not seen reported. A tool that already ran can be recorded as never completed. And pinned memory blocks never reach the model. A maintainer confirmed both, and both reproduce without an API key." |
| 3:45–4:00 | README quick start, repository URL | "One script to run it. The code, the matrix and the reproductions are in the repository." |

Not shown: on-chain anchoring (optional and not related to Cortensor).

**Before recording:** show openminion/openminion #1164 and #1165 in the 3:15 scene and check their status; use only numbers from the latest matrix.

## DoraHacks description (draft)

**Oryn: catch the API regressions a 200 hides**

An endpoint can keep answering HTTP 200 while its data stops meaning what callers expect: a finished task becomes unfinished, a price becomes a string, a field disappears.

Oryn compares two responses from the same endpoint. You describe what must stay true in one sentence. An OpenMinion agent proposes one strict rule (`exists`, `type` or `equals`) from field names and types only. OpenMinion's approval gate holds the proposal until you confirm it, and a deterministic Python evaluator returns a verdict with the JSON path of every failing item, ready to paste into a pull request. Confirmed rules can be saved as a suite and rerun in CI or on a schedule without a model.

**OpenMinion 0.1 building blocks:** typed `Agent` with `@tool`, tool permissions, `approval_callback`, sessions, `cancel_event`, run diagnostics. We also tried memory blocks and cron, and explain why we do not use them.

**What we found:** a provider matrix across three Groq models (54 runs on 0.1.25); two findings we did not find reported (a finished tool recorded as not completed after cancellation; pinned memory blocks never reaching a turn), each with a keyless reproduction reported upstream and confirmed by a maintainer (openminion/openminion #1164, #1165); and extra measurements for the already-reported `task_update` problem.

Repository: https://github.com/SannyDermawan/Oryn

## Evidence links

| Claim | Where |
|---|---|
| Real model run | `docs/EVIDENCE.md` (request ids), `docs/matrix/2026-12-08.json` |
| 54-run matrix | `docs/PROVIDER-MATRIX.md` |
| Cancellation finding | `scripts/probes/cancel_after_tool.py`, `docs/SDK-FINDINGS.md` §5 |
| Memory finding | `scripts/probes/memory_blocks.py`, `docs/SDK-FINDINGS.md` §6 |
| task_update measurements | `docs/SDK-FINDINGS.md` §3, matrix case `task42-no-hardening` |
| Upstream issues | [#1164](https://github.com/openminion/openminion/issues/1164), [#1165](https://github.com/openminion/openminion/issues/1165) (filed 14 December, confirmed 15 December; fixes on hold upstream) |
| Upstream PRs | none yet |

## Still open

- The #719 comment with extra measurements (optional, not posted).
- A fix PR (required for the bug bonus): upstream implementation is on hold, with updates due by 22 December, after the deadline.
- Cortensor Portal run (needs a key).
- Record the video; redeploy.
