import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeSources, diffSnapshots } from "../src/poll.mjs";
import { enrichDeprecationsWithAi } from "../src/enrich-ai.mjs";
import { buildSite } from "../src/build-site.mjs";
import { scanDirectory } from "../bin/llm-watch-cli.js";

describe("LLM Model Watch", () => {
  it("normalizes OpenRouter + LiteLLM deprecations and detects diffs", () => {
    const orModels = [
      {
        id: "openai/gpt-5.4",
        name: "GPT-5.4",
        context_length: 400000,
        pricing: { prompt: "0.000002", completion: "0.00001" }
      },
      {
        id: "z-ai/glm-4.7",
        name: "GLM 4.7",
        context_length: 128000,
        pricing: { prompt: "0.0000005", completion: "0.000001" },
        expiration_date: "2026-12-31"
      }
    ];
    const litellmMap = {
      sample_spec: { deprecation_date: "YYYY-MM-DD", litellm_provider: "openai" },
      "azure/old-gpt": {
        litellm_provider: "azure",
        deprecation_date: "2027-01-15",
        input_cost_per_token: 0.000005,
        output_cost_per_token: 0.000015
      }
    };

    const snap1 = normalizeSources(orModels, litellmMap, "2026-12-15");
    assert.equal(snap1.totalOpenRouterModels, 2);
    assert.equal(snap1.totalLitellmModels, 1);
    assert.equal(snap1.upcomingDeprecationsCount, 2);
    assert.equal(snap1.flagshipModels.length, 1);
    assert.equal(snap1.flagshipModels[0].inputPer1M, 2);

    const snap2 = normalizeSources(
      [
        {
          id: "openai/gpt-5.4",
          name: "GPT-5.4",
          context_length: 400000,
          pricing: { prompt: "0.000003", completion: "0.00001" }
        }
      ],
      litellmMap,
      "2026-12-16"
    );
    const diff = diffSnapshots(snap1, snap2);
    const kinds = new Set(diff.changes.map((c) => c.kind));
    assert.ok(kinds.has("PRICE_INCREASE"));
  });

  it("enriches deprecations under budget cap, builds site artifacts, and scans repo files", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "llm-watch-test-"));
    try {
      fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
      const usagePath = path.join(tmp, "openai-usage.json");
      const snap = {
        capturedDate: "2026-12-15",
        totalOpenRouterModels: 10,
        totalLitellmModels: 100,
        upcomingDeprecationsCount: 1,
        deprecations: [
          {
            key: "litellm:openai/legacy-chat-01",
            source: "litellm",
            provider: "openai",
            modelId: "openai/legacy-chat-01",
            bareModelId: "legacy-chat-01",
            deprecationDate: "2027-01-10",
            daysUntil: 26,
            inputPer1M: 5,
            outputPer1M: 15
          }
        ],
        flagshipModels: [
          {
            modelId: "openai/gpt-6.2-sol",
            provider: "openai",
            name: "GPT-6.2 Sol",
            contextLength: 1050000,
            inputPer1M: 2,
            outputPer1M: 10,
            expirationDate: null
          }
        ]
      };
      fs.writeFileSync(path.join(tmp, "data", "latest-snapshot.json"), JSON.stringify(snap), "utf8");

      let calls = 0;
      const mockFetch = async () => {
        calls += 1;
        return {
          ok: true,
          async json() {
            return {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      urgency: "CRITICAL",
                      recommendedReplacement: "openai/gpt-6.2-sol",
                      costDelta: "~60% cheaper input",
                      summaryEn: "Migrate off legacy-chat-01 before Jan 10.",
                      summaryJa: "1月10日までに gpt-6.2-sol へ移行してください。"
                    })
                  }
                }
              ],
              usage: { prompt_tokens: 400, completion_tokens: 150 }
            };
          }
        };
      };

      const res = await enrichDeprecationsWithAi({
        rootDir: tmp,
        usagePath,
        apiKey: "test-key",
        monthlyBudgetUsd: 50,
        fetchImpl: mockFetch
      });
      assert.equal(res.enrichedCount, 1);
      assert.equal(calls, 1);

      fs.mkdirSync(path.join(tmp, "data", "diffs"), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, "data", "diffs", "2026-12-15_llm-diff.json"),
        JSON.stringify({
          detectedAt: "2026-12-15T21:00:00Z",
          capturedDate: "2026-12-15",
          changeCount: 1,
          changes: [
            {
              kind: "NEW_DEPRECATION",
              modelId: "openai/legacy-chat-01",
              provider: "openai",
              detail: "Deprecation scheduled for 2027-01-10 (26d)."
            }
          ]
        }),
        "utf8"
      );

      const siteOut = buildSite({ rootDir: tmp });
      assert.equal(siteOut.aiBriefCount, 1);
      const html = fs.readFileSync(path.join(tmp, "docs", "index.html"), "utf8");
      const rss = fs.readFileSync(path.join(tmp, "docs", "rss.xml"), "utf8");
      const feed = JSON.parse(fs.readFileSync(path.join(tmp, "docs", "feed.json"), "utf8"));
      const statusJson = JSON.parse(fs.readFileSync(path.join(tmp, "docs", "models-status.json"), "utf8"));
      assert.match(html, /legacy-chat-01/);
      assert.match(html, /gpt-6\.2-sol/);
      assert.match(html, /id="diff-2026-12-15"/);
      assert.match(html, /property="og:title"/);
      assert.match(html, /application\/ld\+json/);
      assert.match(html, /id="copyRssBtn"/);
      assert.match(rss, /#diff-2026-12-15/);
      assert.match(feed.items[0].url, /#diff-2026-12-15/);
      assert.equal(statusJson.deprecations[0].recommendedReplacement, "openai/gpt-6.2-sol");

      const scanTarget = path.join(tmp, "app");
      fs.mkdirSync(scanTarget, { recursive: true });
      fs.writeFileSync(path.join(scanTarget, "client.js"), 'const model = "legacy-chat-01";\n', "utf8");
      const scanRes = scanDirectory(scanTarget, statusJson);
      assert.equal(scanRes.findings.length, 1);
      assert.equal(scanRes.findings[0].modelId, "legacy-chat-01");
      assert.equal(scanRes.findings[0].recommendedReplacement, "openai/gpt-6.2-sol");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
