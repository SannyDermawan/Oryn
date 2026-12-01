# Oryn — product context

Source: `Oryn-PRD-MVP.pdf` (Cortensor Hackathon #5 MVP spec). Inferred from the PRD, not from an interview.

## What it is
Oryn shows when an API still returns HTTP 200 but the payload already breaks the developer's expectation. Paste two JSON responses (Before = baseline, After = candidate), state one expectation in plain English, confirm the rule an OpenMinion agent proposes, and copy evidence of the failing items into a pull request.

## Who uses it
Backend and full-stack developers and QA engineers reviewing a change. They arrive from a PR, a failing contract, or curiosity; they want proof in under 60 seconds, no login, no API key.

## Surfaces
- `/` landing — mode **Persuade**. Explain "200 is not enough" with a live-looking Example result, two entry CTAs (Try live example, Use my responses).
- `/app` workspace — mode **Operate**. One page, three stages: Responses → Confirm rule → Results.

## Visual authority (pinned by the brief)
- Reference: hoppscotch.com for landing rhythm and motion; hoppscotch.io for input → action → response relationship.
- Palette: canvas #101416, panel #171D20, divider #354247, text #F2F6F5, secondary #B5C2C1, mint #76E8C0 (action), coral #FF9B97 (fail), amber #F2CB80 (clarify).
- Type: Inter for UI, IBM Plex Mono for values, paths and JSON. Display headings follow the reference's light, tight-tracked large type (assumption: Plus Jakarta Sans for display, as on the reference).
- Landing width 1120 px; gutters 24/16 px; editors stack below 760 px.

## Non-negotiables
English UI. WCAG 4.5:1 text, visible focus, keyboard, aria-live, reduced motion shows results immediately. Hover/focus 120–180 ms. Drafts live only in tab memory.

## Out of scope
Login, history, CI, nested JSON, aggregates, multi-rule. On-chain anchoring is an optional extra the owner requested; the core flow never depends on it.
