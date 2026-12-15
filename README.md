# LLM Model Watch

Daily automated tracker for **LLM model deprecation deadlines**, **expiration countdowns**, and **silent pricing shifts** across OpenAI, Anthropic, Google Gemini, DeepSeek, xAI, and OpenRouter.

- **Live Dashboard**: https://marketbrief247-pixel.github.io/llm-model-watch/
- **Machine-Readable Status (`models-status.json`)**: https://marketbrief247-pixel.github.io/llm-model-watch/models-status.json
- **RSS / JSON Feeds**: https://marketbrief247-pixel.github.io/llm-model-watch/rss.xml · https://marketbrief247-pixel.github.io/llm-model-watch/feed.json

## Quick CI / Local Scan

Detect hardcoded deprecated or soon-to-expire model IDs in your codebase:

```bash
npx llm-model-watch .
```

## Pro Team Alerts ($15/mo)
Track custom model IDs in Slack, Discord, or CI webhooks before deprecations break production:
https://github.com/marketbrief247-pixel/llm-model-watch/issues/new?title=Pro+Model+Watch+Alert+Request

## Running Locally

```bash
npm test
npm run poll
npm run enrich
npm run build-site
```
