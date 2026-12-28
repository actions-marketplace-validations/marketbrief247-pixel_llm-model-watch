# LLM Model Watch — Deprecated Model & Cost Guard

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/marketbrief247-pixel.llm-model-watch?label=VS%20Code%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=marketbrief247-pixel.llm-model-watch)
[![Open VSX Version](https://img.shields.io/open-vsx/v/marketbrief247-pixel/llm-model-watch?label=Open%20VSX)](https://open-vsx.org/extension/marketbrief247-pixel/llm-model-watch)
[![GitHub Marketplace](https://img.shields.io/badge/GitHub%20Marketplace-Action%20v1.0.0-blue)](https://github.com/marketplace/actions/llm-model-watch-deprecated-model-guard)

Catch hardcoded deprecated or soon-to-expire LLM model IDs (`OpenAI`, `Anthropic`, `Google Gemini`, `OpenRouter`, `Azure`) **inline in VS Code & Cursor** before production breaks.

## Features
- **Inline Editor Warnings & Errors**: Highlights deprecated or expiring quoted model IDs in `.js`, `.ts`, `.py`, `.json`, `.yaml`, and `.env` files (errors when `<= 14d` left, warnings within your configured horizon).
- **Hover Countdowns & Replacement Hints**: Hover any flagged model string to see the official sunset date, days remaining, and suggested migration target.
- **Modality-Safe 1-Click Quick Fixes**: Offers safe Quick Fix replacement actions when a compatible same-modality replacement is available (never cross-replacing TTS/audio/embeddings with text-only chat models).
- **100% Local Scanning**: Reads only your workspace files locally. Zero source code or prompts ever leave your machine; optional background refresh downloads only the public daily `models-status.json` feed.
- **GitHub Action CI Companion**: Enforce the exact same deprecation checks in Pull Requests using [`marketbrief247-pixel/llm-model-watch@v1`](https://github.com/marketplace/actions/llm-model-watch-deprecated-model-guard).
- **Live Web & JSON Tracker**: Browse 8,000+ tracked models at [marketbrief247-pixel.github.io/llm-model-watch](https://marketbrief247-pixel.github.io/llm-model-watch/).

## Commands
- `LLM Model Watch: Open Deprecation Dashboard`
- `LLM Model Watch: Scan Workspace for Deprecated Models`
- `LLM Model Watch: Refresh Live Model Deprecation Feed`
- `LLM Model Watch Pro: Activate License Key`
- `LLM Model Watch Pro: Export Deprecation Audit Report`
- `LLM Model Watch Pro: Generate CI Guard Workflow`

## Pro Team Alerts & Governance ($15/mo)
Track your team's pinned model IDs across Slack, Discord, and CI webhooks with automated silent pricing-shift alerts, Markdown audit exports, CI PR guard generation, and an instant Pro license key (`LMW-*`, 5 devices):
- **[Upgrade to LLM Model Watch Pro ($15/mo)](https://buy.polar.sh/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2)** (cancel anytime)
- **2-min private setup after checkout**: receive your `LMW-*` key immediately on Polar.sh, click **Enter License Key** in the dashboard (or run `LLM Model Watch Pro: Activate License Key`), then send your pinned model IDs + Slack/Discord webhook via [Private Email Setup](mailto:marketbrief247@gmail.com?subject=LLM%20Model%20Watch%20Pro%20Onboarding&body=Order%20ID%20or%20Email%3A%0APinned%20Model%20IDs%3A%0ASlack%2FDiscord%20Webhook%20URL%3A) (recommended — never post webhooks in public issues) or the optional [GitHub Onboarding Form](https://github.com/marketbrief247-pixel/llm-model-watch/issues/new?title=Pro+Model+Watch+Alert+Request), and automated alerts go live within 24h.

## License
MIT — see [LICENSE](./LICENSE).
