import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const DEFAULT_USAGE_PATH = path.resolve(PROJECT_ROOT, "..", "..", "logs", "openai-usage.json");
const DEFAULT_MODEL = "gpt-6.2-sol";

const MODEL_PRICING_PER_1M = {
  "gpt-6.2-sol": { input: 2.0, output: 10.0 },
  "gpt-6.1-terra": { input: 0.5, output: 2.0 },
  "gpt-6-luna": { input: 0.2, output: 0.8 },
  "gpt-6.2-astra": { input: 10.0, output: 40.0 }
};

function getMonthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

export function loadUsageLedger(usagePath = DEFAULT_USAGE_PATH) {
  if (!fs.existsSync(usagePath)) return { months: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(usagePath, "utf8"));
    return parsed && typeof parsed === "object" && parsed.months ? parsed : { months: {} };
  } catch {
    return { months: {} };
  }
}

export function estimateCostUsd(promptTokens = 0, completionTokens = 0, model = DEFAULT_MODEL) {
  const rates = MODEL_PRICING_PER_1M[model] || MODEL_PRICING_PER_1M[DEFAULT_MODEL];
  return Number(((Number(promptTokens) * rates.input + Number(completionTokens) * rates.output) / 1_000_000).toFixed(6));
}

function recordUsage(usagePath, usage, model = DEFAULT_MODEL, date = new Date()) {
  const ledger = loadUsageLedger(usagePath);
  const key = getMonthKey(date);
  const prev = ledger.months[key] || {
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    estimatedUsd: 0,
    updatedAt: null
  };
  const promptTokens = Number(usage?.prompt_tokens || 0);
  const completionTokens = Number(usage?.completion_tokens || 0);
  const next = {
    requests: prev.requests + 1,
    promptTokens: prev.promptTokens + promptTokens,
    completionTokens: prev.completionTokens + completionTokens,
    estimatedUsd: Number((prev.estimatedUsd + estimateCostUsd(promptTokens, completionTokens, model)).toFixed(6)),
    updatedAt: date.toISOString()
  };
  ledger.months[key] = next;
  fs.mkdirSync(path.dirname(usagePath), { recursive: true });
  fs.writeFileSync(usagePath, JSON.stringify(ledger, null, 2) + "\n", "utf8");
  return next;
}

/**
 * Enrich the most urgent upcoming/recent LLM deprecations with gpt-6.2-sol migration recommendations.
 * Cached in data/ai-migrations.json so each deprecated model is analyzed once unless forced.
 */
export async function enrichDeprecationsWithAi(options = {}) {
  const rootDir = options.rootDir || PROJECT_ROOT;
  const snapshotPath = path.join(rootDir, "data", "latest-snapshot.json");
  const cachePath = path.join(rootDir, "data", "ai-migrations.json");
  const usagePath = options.usagePath || DEFAULT_USAGE_PATH;
  const apiKey = options.apiKey !== undefined ? options.apiKey : process.env.OPENAI_API_KEY;
  const model = options.model || process.env.OPENAI_MODEL || DEFAULT_MODEL;
  const monthlyBudgetUsd = Number(
    options.monthlyBudgetUsd !== undefined ? options.monthlyBudgetUsd : process.env.OPENAI_MONTHLY_BUDGET_USD || 50
  );
  const maxPerRun = Number(options.maxPerRun || 8);
  const fetchImpl = options.fetchImpl || fetch;

  if (!apiKey || !String(apiKey).trim()) {
    return { ok: true, skipped: "OPENAI_API_KEY_NOT_SET", enrichedCount: 0 };
  }
  if (!fs.existsSync(snapshotPath)) {
    return { ok: true, skipped: "NO_SNAPSHOT", enrichedCount: 0 };
  }

  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, "utf8"));
  const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, "utf8")) : { items: {} };
  const flagshipSample = (snapshot.flagshipModels || [])
    .slice(0, 35)
    .map((m) => `${m.modelId} ($${m.inputPer1M}/$${m.outputPer1M} per 1M, ctx ${m.contextLength || "?"})`)
    .join("\n");

  const candidates = (snapshot.deprecations || [])
    .filter((d) => !cache.items[d.key] && d.daysUntil >= -14)
    .slice(0, maxPerRun);

  let enrichedCount = 0;
  let budgetReached = false;

  for (const dep of candidates) {
    const ledger = loadUsageLedger(usagePath);
    const monthEntry = ledger.months[getMonthKey()] || { estimatedUsd: 0 };
    if (monthEntry.estimatedUsd >= monthlyBudgetUsd) {
      budgetReached = true;
      break;
    }

    const reqBody = {
      model,
      max_completion_tokens: 1000,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You advise engineering teams migrating off deprecated LLM model IDs. Return strict JSON with keys: " +
            "urgency ('CRITICAL'|'HIGH'|'MEDIUM'), recommendedReplacement (exact model ID from active catalog), " +
            "costDelta (short comparison e.g. '~60% cheaper input' or 'similar tier'), " +
            "summaryEn (1-2 concise sentences), summaryJa (1-2 concise Japanese sentences)."
        },
        {
          role: "user",
          content: [
            `Deprecated/Expiring Model: ${dep.modelId} (provider=${dep.provider}, source=${dep.source})`,
            `Deprecation Date: ${dep.deprecationDate} (daysUntil=${dep.daysUntil})`,
            `Current Pricing: in=$${dep.inputPer1M ?? "?"}/1M, out=$${dep.outputPer1M ?? "?"}/1M`,
            "Active Flagship Catalog Options:",
            flagshipSample || "(use current flagship equivalent)"
          ].join("\n")
        }
      ]
    };
    if (!/^gpt-[56]/i.test(model)) {
      reqBody.temperature = 0.2;
    }

    const res = await fetchImpl("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${String(apiKey).trim()}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(reqBody)
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OpenAI API HTTP ${res.status}: ${text.slice(0, 240)}`);
    }

    const payload = await res.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (!content) continue;
    const parsed = JSON.parse(content);

    const urgency = ["CRITICAL", "HIGH", "MEDIUM"].includes(String(parsed.urgency || "").toUpperCase())
      ? String(parsed.urgency).toUpperCase()
      : dep.daysUntil <= 30
        ? "CRITICAL"
        : "HIGH";

    cache.items[dep.key] = {
      model,
      analyzedAt: new Date().toISOString(),
      urgency,
      recommendedReplacement: String(parsed.recommendedReplacement || "").trim(),
      costDelta: String(parsed.costDelta || "").trim(),
      summaryEn: String(parsed.summaryEn || "").trim(),
      summaryJa: String(parsed.summaryJa || "").trim()
    };
    recordUsage(usagePath, payload.usage, model);
    enrichedCount += 1;
  }

  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2) + "\n", "utf8");

  const finalLedger = loadUsageLedger(usagePath);
  const monthUsage = finalLedger.months[getMonthKey()] || { requests: 0, estimatedUsd: 0 };
  return {
    ok: true,
    model,
    enrichedCount,
    budgetReached,
    monthlyBudgetUsd,
    monthUsage
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  enrichDeprecationsWithAi().then(
    (out) => console.log(JSON.stringify(out, null, 2)),
    (err) => {
      console.error(err.message);
      process.exit(1);
    }
  );
}
