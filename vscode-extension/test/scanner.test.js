const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { isSafeQuickFix, buildMatcherIndex, scanText } = require("../src/scanner");
const { renderDashboardHtml } = require("../src/webview");
const { validatePolarLicenseKey, saveLicenseState, loadSavedLicense } = require("../src/license");
const { formatAuditReportMarkdown, generateCiGuardWorkflowYaml } = require("../src/pro-actions");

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
    assert.match(html, /Enter License Key/);
    assert.match(html, /2-Min Onboarding Form/);
    assert.match(html, /Private Email Setup/);
    assert.match(html, /mailto:marketbrief247@gmail\.com/);
    assert.match(html, /buy\.polar\.sh\/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2/);

    const proHtml = renderDashboardHtml({
      findings: [{ ...hits[1], file: "/tmp/app.js", relPath: "app.js" }],
      catalog: statusData,
      catalogSource: "bundled",
      isPro: true
    });
    assert.match(proHtml, /PRO ACTIVE/);
    assert.doesNotMatch(proHtml, /Enter License Key/);

    const auditMd = formatAuditReportMarkdown([{ ...hits[1], relPath: "app.js" }], statusData);
    assert.match(auditMd, /Deprecation Audit Report/);
    assert.match(auditMd, /legacy-chat-01/);
    const ciYaml = generateCiGuardWorkflowYaml(90);
    assert.match(ciYaml, /marketbrief247-pixel\/llm-model-watch@v1/);
    assert.match(ciYaml, /max-days-until: "90"/);
  });

  it("validates Polar.sh Pro license keys (LMW-*) and persists activation state", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lmw-pro-"));
    try {
      const emptyRes = await validatePolarLicenseKey("   ");
      assert.equal(emptyRes.valid, false);
      assert.equal(emptyRes.reason, "EMPTY_KEY");

      const okRes = await validatePolarLicenseKey("LMW-TEST-123", {
        organizationId: "org_test",
        fetchFn: async (url, init) => {
          assert.match(url, /api\.polar\.sh/);
          const body = JSON.parse(init.body);
          assert.equal(body.key, "LMW-TEST-123");
          assert.equal(body.organization_id, "org_test");
          return { ok: true, status: 200, json: async () => ({ status: "granted", expires_at: null }) };
        }
      });
      assert.equal(okRes.valid, true);

      saveLicenseState(tmp, { active: true, status: "granted" });
      const loaded = loadSavedLicense(tmp);
      assert.equal(loaded.active, true);

      const badRes = await validatePolarLicenseKey("INVALID-KEY", {
        organizationId: "org_test",
        fetchFn: async () => ({ ok: false, status: 404 })
      });
      assert.equal(badRes.valid, false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
