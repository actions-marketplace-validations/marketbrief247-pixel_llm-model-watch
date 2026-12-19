# LLM Model Watch

Daily automated tracker for **LLM model deprecation deadlines**, **expiration countdowns**, and **silent pricing shifts** across OpenAI, Anthropic, Google Gemini, DeepSeek, xAI, and OpenRouter.

- **Live Dashboard**: https://marketbrief247-pixel.github.io/llm-model-watch/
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
npx llm-model-watch .
```

## Pro Team Alerts ($15/mo)
Track your team's pinned model IDs in Slack, Discord, or CI webhooks with automated silent pricing-shift alerts and a Pro license key (`LMW-*`, 5 devices):
- **[Subscribe to LLM Model Watch Pro ($15/mo)](https://buy.polar.sh/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2)**
- Custom setup request: https://github.com/marketbrief247-pixel/llm-model-watch/issues/new?title=Pro+Model+Watch+Alert+Request

## Running Locally

```bash
npm test
npm run poll
npm run enrich
npm run build-site
```
