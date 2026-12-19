import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAction } from "../src/action.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATUS_PATH = path.resolve(__dirname, "..", "docs", "models-status.json");

describe("LLM Model Watch GitHub Action", () => {
  it("flags deprecated model IDs, writes outputs/summary, and respects fail-on-deprecated", async () => {
    const statusData = JSON.parse(fs.readFileSync(STATUS_PATH, "utf8"));
    const sampleEntry = statusData.deprecations.find(
      (d) => typeof d.daysUntil === "number" && d.daysUntil <= 180 && (d.bareModelId || d.modelId || "").length >= 6
    );
    assert.ok(sampleEntry, "Expected at least one deprecation within 180 days in bundled models-status.json");
    const targetModelId = sampleEntry.bareModelId || sampleEntry.modelId;

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "llm-action-test-"));
    try {
      const appDir = path.join(tmp, "repo");
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(path.join(appDir, "agent.js"), `export const MODEL = "${targetModelId}";\n`, "utf8");

      const outputFile = path.join(tmp, "github_output.txt");
      const summaryFile = path.join(tmp, "github_summary.md");
      fs.writeFileSync(outputFile, "", "utf8");
      fs.writeFileSync(summaryFile, "", "utf8");

      const logs = [];
      const resFail = await runAction({
        cwd: appDir,
        targetDir: ".",
        failOnDeprecated: true,
        maxDaysUntil: 180,
        useLiveFeed: false,
        githubOutput: outputFile,
        githubSummary: summaryFile,
        log: (msg) => logs.push(msg)
      });

      assert.equal(resFail.exitCode, 1);
      assert.ok(resFail.findingsCount >= 1);
      assert.equal(resFail.scannedFiles, 1);
      assert.ok(logs.some((l) => l.startsWith("::error file=agent.js,line=1")));

      const outputTxt = fs.readFileSync(outputFile, "utf8");
      assert.match(outputTxt, /findings_count=1/);
      assert.match(outputTxt, /scanned_files=1/);
      assert.match(outputTxt, /feed_date=/);

      const summaryTxt = fs.readFileSync(summaryFile, "utf8");
      assert.match(summaryTxt, new RegExp(targetModelId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      assert.match(summaryTxt, /buy\.polar\.sh\/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2/);

      const resWarn = await runAction({
        cwd: appDir,
        targetDir: ".",
        failOnDeprecated: false,
        maxDaysUntil: 180,
        useLiveFeed: false,
        log: () => {}
      });
      assert.equal(resWarn.exitCode, 0);
      assert.ok(resWarn.findingsCount >= 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
