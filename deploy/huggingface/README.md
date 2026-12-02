---
title: Oryn
emoji: 🟢
colorFrom: gray
colorTo: green
sdk: docker
app_port: 8080
pinned: false
short_description: Catch API regressions that still return 200
---

Backend and web app for [Oryn](https://github.com/SannyDermawan/Oryn). The Dockerfile in this
Space builds the latest `main` of that repository. Use **Factory rebuild** to pick up new commits.

Secrets to set in Settings → Variables and secrets:

- `GROQ_API_KEY` (required)
- `ORYN_ANCHOR_PRIVATE_KEY` (optional, a testnet-only key funded with Arbitrum Sepolia ETH)
