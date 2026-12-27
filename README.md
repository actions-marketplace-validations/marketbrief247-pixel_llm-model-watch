# LLM Model Watch

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/marketbrief247-pixel.llm-model-watch?label=VS%20Code%20Marketplace)](https://marketplace.visualstudio.com/items?itemName=marketbrief247-pixel.llm-model-watch)
[![Open VSX Version](https://img.shields.io/open-vsx/v/marketbrief247-pixel/llm-model-watch?label=Open%20VSX)](https://open-vsx.org/extension/marketbrief247-pixel/llm-model-watch)
[![GitHub Marketplace](https://img.shields.io/badge/GitHub%20Marketplace-Action%20v1.0.0-blue)](https://github.com/marketplace/actions/llm-model-watch-deprecated-model-guard)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

Daily automated tracker for **LLM model deprecation deadlines**, **expiration countdowns**, and **silent pricing shifts** across OpenAI, Anthropic, Google Gemini, DeepSeek, xAI, and OpenRouter.

- **Live Dashboard**: https://marketbrief247-pixel.github.io/llm-model-watch/
- **IDE Extension**: [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=marketbrief247-pixel.llm-model-watch) · [Open VSX (Cursor / Windsurf)](https://open-vsx.org/extension/marketbrief247-pixel/llm-model-watch)
- **Machine-Readable Status (`models-status.json`)**: https://marketbrief247-pixel.github.io/llm-model-watch/models-status.json
- **RSS / JSON Feeds**: https://marketbrief247-pixel.github.io/llm-model-watch/rss.xml · https://marketbrief247-pixel.github.io/llm-model-watch/feed.json

## GitHub Action (CI)
Fail Pull Requests when hardcoded deprecated or soon-to-expire LLM model IDs are detected:

```yaml
- uses: marketbrief247-pixel/llm-model-watch@v1
  with:
    target-dir: .
    fail-on-deprecated: 'true'
    max-days-until: '180'
```

## VS Code / Cursor Extension
Inline warnings, hover sunset countdowns, and modality-safe Quick Fixes directly inside VS Code & Cursor ([`vscode-extension/`](./vscode-extension/)).

## Quick CI / Local Scan

Detect hardcoded deprecated or soon-to-expire model IDs in your codebase:

```bash
npx github:marketbrief247-pixel/llm-model-watch .
```

## Pro Margin & Budget Alerts ($15/mo)
*For founders, CTOs, and finance leads who answer for the monthly AI bill — catch silent `>=5%` pricing shifts and model sunsets before unit economics break.*

Track your team's pinned model IDs in Slack, Discord, or CI webhooks with automated pricing-shift alerts, migration briefs, and an instant Pro license key (`LMW-*`, 5 devices):
- **[Protect Your AI Margin — LLM Model Watch Pro ($15/mo)](https://buy.polar.sh/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2)** (cancel anytime — one caught spike pays for a year)
- **2-min private setup after checkout**: receive your `LMW-*` key immediately on Polar.sh, activate it in the VS Code/Cursor extension (`LLM Model Watch Pro: Activate License Key`), and send your pinned model IDs + Slack/Discord webhook privately via [email (`marketbrief247@gmail.com`)](mailto:marketbrief247@gmail.com?subject=LLM%20Model%20Watch%20Pro%20Onboarding) (or use the [public GitHub request form](https://github.com/marketbrief247-pixel/llm-model-watch/issues/new?title=Pro+Model+Watch+Alert+Request) for non-secret requests) — automated alerts go live within 24h.

## Running Locally

```bash
npm test
npm run poll
npm run enrich
npm run build-site
```
