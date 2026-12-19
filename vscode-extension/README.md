# LLM Model Watch — Deprecated Model & Cost Guard

Catch hardcoded deprecated or soon-to-expire LLM model IDs (`OpenAI`, `Anthropic`, `Google Gemini`, `OpenRouter`, `Azure`) **inline in VS Code & Cursor** before production breaks.

## Features
- **Inline Editor Warnings & Errors**: Highlights deprecated or expiring quoted model IDs in `.js`, `.ts`, `.py`, `.json`, `.yaml`, and `.env` files (errors when `<= 14d` left, warnings within your configured horizon).
- **Hover Countdowns & Replacement Hints**: Hover any flagged model string to see the official sunset date, days remaining, and suggested migration target.
- **Modality-Safe 1-Click Quick Fixes**: Offers safe Quick Fix replacement actions when a compatible same-modality replacement is available (never cross-replacing TTS/audio/embeddings with text-only chat models).
- **100% Local Scanning**: Reads only your workspace files locally. Zero source code or prompts ever leave your machine; optional background refresh downloads only the public daily `models-status.json` feed.
- **GitHub Action CI Companion**: Enforce the exact same deprecation checks in Pull Requests using [`marketbrief247-pixel/llm-model-watch@v1`](https://github.com/marketbrief247-pixel/llm-model-watch).

## Commands
- `LLM Model Watch: Open Deprecation Dashboard`
- `LLM Model Watch: Scan Workspace for Deprecated Models`
- `LLM Model Watch: Refresh Live Model Deprecation Feed`

## Pro Team Alerts ($15/mo)
Track your team's pinned model IDs across Slack, Discord, and CI webhooks with automated silent pricing-shift alerts and a Pro license key (`LMW-*`, 5 devices):
- **[Upgrade to LLM Model Watch Pro ($15/mo)](https://buy.polar.sh/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2)**

## License
MIT — see [LICENSE](./LICENSE).
