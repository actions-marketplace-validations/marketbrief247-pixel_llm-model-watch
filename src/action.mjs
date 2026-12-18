import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanDirectory } from "../bin/llm-watch-cli.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const BUNDLED_STATUS_PATH = path.join(PROJECT_ROOT, "docs", "models-status.json");
const LIVE_FEED_URL = "https://marketbrief247-pixel.github.io/llm-model-watch/models-status.json";

function parseBool(value, defaultValue) {
  if (value === undefined || value === null || value === "") return defaultValue;
  return String(value).trim().toLowerCase() !== "false";
}

function getInput(env, kebabName, defaultValue) {
  const snake = kebabName.toUpperCase().replace(/-/g, "_");
  const hyphen = kebabName.toUpperCase();
  const raw = env[`INPUT_${hyphen}`] ?? env[`INPUT_${snake}`];
  return raw !== undefined && raw !== "" ? raw : defaultValue;
}

function appendOutput(outputPath, key, value) {
  if (!outputPath) return;
  const text = String(value);
  if (text.includes("\n")) {
    const delimiter = `EOF_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    fs.appendFileSync(outputPath, `${key}<<${delimiter}\n${text}\n${delimiter}\n`, "utf8");
  } else {
    fs.appendFileSync(outputPath, `${key}=${text}\n`, "utf8");
  }
}

/**
 * Load live models-status.json with timeout, falling back to bundled feed on failure.
 */
export async function loadStatusCatalog({ useLiveFeed = true, fetchImpl = fetch, bundledPath = BUNDLED_STATUS_PATH } = {}) {
  if (useLiveFeed) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetchImpl(LIVE_FEED_URL, {
        headers: { "User-Agent": "llm-model-watch-action/1.0" },
        signal: controller.signal
      });
      if (res.ok) {
        const json = await res.json();
        if (json && Array.isArray(json.deprecations)) {
          return { statusData: json, source: "live" };
        }
      }
    } catch {
      // Silent fallback to bundled catalog
    } finally {
      clearTimeout(timer);
    }
  }
  const bundled = JSON.parse(fs.readFileSync(bundledPath, "utf8"));
  return { statusData: bundled, source: "bundled" };
}

/**
 * Execute the LLM Model Watch GitHub Action and return structured results.
 */
export async function runAction(options = {}) {
  const env = options.env || process.env;
  const cwd = options.cwd || process.cwd();
  const targetDir = path.resolve(cwd, options.targetDir ?? getInput(env, "target-dir", "."));
  const failOnDeprecated =
    options.failOnDeprecated !== undefined
      ? Boolean(options.failOnDeprecated)
      : parseBool(getInput(env, "fail-on-deprecated", "true"), true);
  const rawMaxDays = Number(options.maxDaysUntil ?? getInput(env, "max-days-until", "180"));
  const maxDaysUntil = Number.isFinite(rawMaxDays) ? rawMaxDays : 180;
  const useLiveFeed =
    options.useLiveFeed !== undefined
      ? Boolean(options.useLiveFeed)
      : parseBool(getInput(env, "use-live-feed", "true"), true);
  const log = options.log || console.log;

  const { statusData, source } = await loadStatusCatalog({
    useLiveFeed,
    fetchImpl: options.fetchImpl,
    bundledPath: options.bundledPath || BUNDLED_STATUS_PATH
  });

  const scanRes = scanDirectory(targetDir, statusData);
  const findings = scanRes.findings.filter(
    (f) => typeof f.daysUntil !== "number" || f.daysUntil <= maxDaysUntil
  );
  const feedDate = String(statusData.capturedDate || statusData.generatedAt || "unknown");

  const level = failOnDeprecated ? "error" : "warning";
  for (const f of findings) {
    const posixFile = String(f.file).replace(/\\/g, "/");
    const daysText = typeof f.daysUntil === "number"
      ? (f.daysUntil < 0 ? `expired ${Math.abs(f.daysUntil)}d ago` : `in ${f.daysUntil}d`)
      : "scheduled";
    const replacementHint = f.recommendedReplacement
      ? ` Suggested replacement: ${f.recommendedReplacement}.`
      : "";
    log(
      `::${level} file=${posixFile},line=${f.line},title=Deprecated LLM Model (${f.modelId})::Model '${f.modelId}' sunset ${f.deprecationDate || "unknown"} (${daysText}).${replacementHint}`
    );
  }

  const githubOutput = options.githubOutput ?? env.GITHUB_OUTPUT;
  appendOutput(githubOutput, "findings_count", findings.length);
  appendOutput(githubOutput, "scanned_files", scanRes.scannedFiles);
  appendOutput(githubOutput, "feed_date", feedDate);

  const githubSummary = options.githubSummary ?? env.GITHUB_STEP_SUMMARY;
  if (githubSummary) {
    const rows = findings.map((f) => {
      const posixFile = String(f.file).replace(/\\/g, "/");
      const rep = f.recommendedReplacement ? `\`${f.recommendedReplacement}\`` : "—";
      const days = typeof f.daysUntil === "number" ? `${f.daysUntil}d` : "—";
      return `| \`${posixFile}\` | ${f.line} | \`${f.modelId}\` | ${f.deprecationDate || "—"} | ${days} | ${rep} |`;
    });
    const summaryMd = [
      "## LLM Model Watch — Deprecation Scan",
      `- **Feed**: \`${source}\` (captured \`${feedDate}\`, threshold \`<= ${maxDaysUntil}d\`)`,
      `- **Scanned files**: ${scanRes.scannedFiles} · **Findings**: ${findings.length}`,
      "",
      findings.length > 0
        ? [
            "| File | Line | Model ID | Sunset Date | Days Left | Suggested Replacement |",
            "|---|---:|---|---|---:|---|",
            ...rows
          ].join("\n")
        : "No hardcoded deprecated or expiring LLM model IDs detected.",
      "",
      "- **Full Live Tracker**: https://marketbrief247-pixel.github.io/llm-model-watch/",
      "- **Pro Slack/Discord Deprecation Alerts ($15/mo)**: https://github.com/marketbrief247-pixel/llm-model-watch/issues/new?labels=pro-waitlist&title=Pro+Deprecation+Alerts+Request",
      ""
    ].join("\n");
    fs.appendFileSync(githubSummary, summaryMd, "utf8");
  }

  const exitCode = failOnDeprecated && findings.length > 0 ? 1 : 0;
  return {
    exitCode,
    findings,
    findingsCount: findings.length,
    scannedFiles: scanRes.scannedFiles,
    feedDate,
    source
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runAction()
    .then((res) => {
      process.exitCode = res.exitCode;
    })
    .catch((err) => {
      console.error(`::error::LLM Model Watch failed: ${err.message}`);
      process.exitCode = 1;
    });
}
