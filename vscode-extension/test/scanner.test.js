const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { isSafeQuickFix, buildMatcherIndex, scanText } = require("../src/scanner");
const { renderDashboardHtml } = require("../src/webview");

describe("LLM Model Watch VS Code Extension Scanner", () => {
  it("guards against cross-modality Quick Fixes (e.g. TTS -> text chat)", () => {
    assert.equal(
      isSafeQuickFix({
        modelId: "gemini-2.5-flash-preview-tts",
        recommendedReplacement: "anthropic/claude-haiku-5.5"
      }),
      false
    );

    assert.equal(
      isSafeQuickFix({
        modelId: "gpt-4o-audio-preview",
        recommendedReplacement: "openai/gpt-5"
      }),
      false
    );

    assert.equal(
      isSafeQuickFix({
        modelId: "legacy-chat-01",
        recommendedReplacement: "openai/gpt-6.2-sol"
      }),
      true
    );
  });

  it("scans lines accurately, respects maxDaysUntil, and renders safe CSP webview", () => {
    const statusData = {
      capturedDate: "2026-12-18",
      totalTracked: 8075,
      upcomingDeprecationsCount: 2,
      deprecations: [
        {
          modelId: "gemini/gemini-2.5-flash-preview-tts",
          bareModelId: "gemini-2.5-flash-preview-tts",
          provider: "gemini",
          deprecationDate: "2026-12-18",
          daysUntil: 0,
          recommendedReplacement: "anthropic/claude-haiku-5.5"
        },
        {
          modelId: "openai/legacy-chat-01",
          bareModelId: "legacy-chat-01",
          provider: "openai",
          deprecationDate: "2027-01-10",
          daysUntil: 23,
          recommendedReplacement: "openai/gpt-6.2-sol"
        },
        {
          modelId: "openai/far-future-model",
          bareModelId: "far-future-model",
          provider: "openai",
          deprecationDate: "2028-12-01",
          daysUntil: 714,
          recommendedReplacement: "openai/gpt-7"
        }
      ]
    };

    const matchers = buildMatcherIndex(statusData, 180);
    assert.equal(matchers.length, 2);

    const sampleCode = [
      'const ttsModel = "gemini-2.5-flash-preview-tts";',
      "const chatModel = 'legacy-chat-01';",
      'const futureModel = "far-future-model";'
    ].join("\n");

    const hits = scanText(sampleCode, matchers);
    assert.equal(hits.length, 2);

    assert.equal(hits[0].line, 0);
    assert.equal(hits[0].startCol, 18);
    assert.equal(hits[0].endCol, 18 + "gemini-2.5-flash-preview-tts".length);
    assert.equal(hits[0].safeQuickFix, false);

    assert.equal(hits[1].line, 1);
    assert.equal(hits[1].modelId, "legacy-chat-01");
    assert.equal(hits[1].safeQuickFix, true);

    const html = renderDashboardHtml({
      findings: [{ ...hits[1], file: "/tmp/app.js", relPath: "app.js" }],
      catalog: statusData,
      catalogSource: "bundled"
    });
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /legacy-chat-01/);
    assert.match(html, /Upgrade to Pro \(\$15\/mo\)/);
    assert.match(html, /buy\.polar\.sh\/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2/);
  });
});
