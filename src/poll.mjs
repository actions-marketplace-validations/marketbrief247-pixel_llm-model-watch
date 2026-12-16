import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

const MAJOR_PROVIDERS = new Set([
  "openai",
  "anthropic",
  "vertex_ai",
  "vertex_ai-language-models",
  "gemini",
  "bedrock",
  "azure",
  "mistral",
  "cohere",
  "deepseek",
  "xai",
  "openrouter"
]);

const FLAGSHIP_PROVIDER_PREFIXES = [
  "openai/",
  "anthropic/",
  "google/",
  "deepseek/",
  "x-ai/",
  "mistralai/"
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function daysBetweenUtc(fromDateStr, toDateStr) {
  const fromMs = Date.parse(`${fromDateStr}T00:00:00Z`);
  const toMs = Date.parse(`${toDateStr}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return null;
  return Math.round((toMs - fromMs) / 86_400_000);
}

function toPerMillion(perToken) {
  const n = Number(perToken);
  if (!Number.isFinite(n) || n < 0) return null;
  return Number((n * 1_000_000).toFixed(4));
}

function extractBareModelId(rawId) {
  const s = String(rawId || "").trim();
  const slashIdx = s.lastIndexOf("/");
  return slashIdx >= 0 ? s.slice(slashIdx + 1) : s;
}

/**
 * Normalize raw OpenRouter & LiteLLM model registries into deprecation alerts,
 * flagship pricing entries, and summary counters.
 */
export function normalizeSources(openRouterModels = [], litellmMap = {}, todayIso = new Date().toISOString().slice(0, 10)) {
  const deprecations = [];
  const seenDep = new Set();

  for (const m of openRouterModels) {
    if (!m || !m.id) continue;
    if (m.expiration_date && ISO_DATE_RE.test(String(m.expiration_date))) {
      const daysUntil = daysBetweenUtc(todayIso, m.expiration_date);
      if (daysUntil !== null && daysUntil >= -60 && daysUntil <= 240) {
        const key = `openrouter:${m.id}`;
        if (!seenDep.has(key)) {
          seenDep.add(key);
          deprecations.push({
            key,
            source: "openrouter",
            provider: String(m.id).split("/")[0] || "openrouter",
            modelId: m.id,
            bareModelId: extractBareModelId(m.id),
            deprecationDate: m.expiration_date,
            daysUntil,
            inputPer1M: toPerMillion(m.pricing?.prompt),
            outputPer1M: toPerMillion(m.pricing?.completion),
            contextLength: Number(m.context_length || 0) || null
          });
        }
      }
    }
  }

  let litellmCount = 0;
  for (const [id, meta] of Object.entries(litellmMap || {})) {
    if (!meta || typeof meta !== "object" || id === "sample_spec") continue;
    litellmCount += 1;
    if (/^\d+-x-\d+\//.test(id)) continue;
    const depDate = meta.deprecation_date ? String(meta.deprecation_date).trim() : "";
    const provider = String(meta.litellm_provider || "").trim();
    if (!ISO_DATE_RE.test(depDate)) continue;
    if (provider && !MAJOR_PROVIDERS.has(provider)) continue;

    const daysUntil = daysBetweenUtc(todayIso, depDate);
    if (daysUntil === null || daysUntil < -60 || daysUntil > 240) continue;

    const key = `litellm:${id}`;
    if (!seenDep.has(key)) {
      seenDep.add(key);
      deprecations.push({
        key,
        source: "litellm",
        provider: provider || "unknown",
        modelId: id,
        bareModelId: extractBareModelId(id),
        deprecationDate: depDate,
        daysUntil,
        inputPer1M: toPerMillion(meta.input_cost_per_token),
        outputPer1M: toPerMillion(meta.output_cost_per_token),
        contextLength: Number(meta.max_input_tokens || meta.max_tokens || 0) || null
      });
    }
  }

  deprecations.sort((a, b) => {
    const aUpcoming = a.daysUntil >= 0 ? 0 : 1;
    const bUpcoming = b.daysUntil >= 0 ? 0 : 1;
    if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
    if (aUpcoming === 0) {
      return a.daysUntil - b.daysUntil || a.modelId.localeCompare(b.modelId);
    }
    return b.daysUntil - a.daysUntil || a.modelId.localeCompare(b.modelId);
  });

  const flagshipModels = [];
  for (const m of openRouterModels) {
    if (!m || !m.id) continue;
    const id = String(m.id);
    if (!FLAGSHIP_PROVIDER_PREFIXES.some((p) => id.startsWith(p))) continue;
    if (id.includes(":free") || id.includes(":extended")) continue;
    const in1m = toPerMillion(m.pricing?.prompt);
    const out1m = toPerMillion(m.pricing?.completion);
    if (in1m === null || out1m === null) continue;
    flagshipModels.push({
      modelId: id,
      provider: id.split("/")[0],
      name: m.name || id,
      contextLength: Number(m.context_length || 0) || null,
      inputPer1M: in1m,
      outputPer1M: out1m,
      expirationDate: m.expiration_date || null
    });
  }
  flagshipModels.sort((a, b) => a.provider.localeCompare(b.provider) || a.modelId.localeCompare(b.modelId));

  return {
    capturedDate: todayIso,
    totalOpenRouterModels: openRouterModels.length,
    totalLitellmModels: litellmCount,
    upcomingDeprecationsCount: deprecations.filter((d) => d.daysUntil >= 0).length,
    expiredRecentCount: deprecations.filter((d) => d.daysUntil < 0).length,
    deprecations,
    flagshipModels
  };
}

/**
 * Compare two normalized snapshots for newly added deprecations, removals, and >=5% pricing shifts.
 */
export function diffSnapshots(prev, next) {
  if (!prev || !next) return null;
  const changes = [];

  const prevDepMap = new Map((prev.deprecations || []).map((d) => [d.key, d]));
  const nextDepMap = new Map((next.deprecations || []).map((d) => [d.key, d]));

  for (const [key, item] of nextDepMap.entries()) {
    const oldItem = prevDepMap.get(key);
    if (!oldItem) {
      changes.push({
        kind: "NEW_DEPRECATION",
        modelId: item.modelId,
        provider: item.provider,
        detail: `Deprecation scheduled for ${item.deprecationDate} (${item.daysUntil}d).`
      });
    } else if (oldItem.deprecationDate !== item.deprecationDate) {
      changes.push({
        kind: "DEPRECATION_DATE_CHANGED",
        modelId: item.modelId,
        provider: item.provider,
        detail: `Deprecation date moved ${oldItem.deprecationDate} -> ${item.deprecationDate}.`
      });
    }
  }

  const prevFlagMap = new Map((prev.flagshipModels || []).map((m) => [m.modelId, m]));
  const nextFlagMap = new Map((next.flagshipModels || []).map((m) => [m.modelId, m]));

  for (const [id, m] of nextFlagMap.entries()) {
    const oldM = prevFlagMap.get(id);
    if (!oldM) {
      changes.push({
        kind: "NEW_FLAGSHIP_MODEL",
        modelId: id,
        provider: m.provider,
        detail: `Added at $${m.inputPer1M}/1M in, $${m.outputPer1M}/1M out.`
      });
      continue;
    }
    const checkShift = (label, a, b) => {
      if (typeof a === "number" && typeof b === "number" && a > 0 && Math.abs(b - a) / a >= 0.05) {
        changes.push({
          kind: b > a ? "PRICE_INCREASE" : "PRICE_DROP",
          modelId: id,
          provider: m.provider,
          detail: `${label} price changed $${a} -> $${b} per 1M tokens.`
        });
      }
    };
    checkShift("Input", oldM.inputPer1M, m.inputPer1M);
    checkShift("Output", oldM.outputPer1M, m.outputPer1M);
  }

  for (const [id, oldM] of prevFlagMap.entries()) {
    if (!nextFlagMap.has(id)) {
      changes.push({
        kind: "MODEL_REMOVED",
        modelId: id,
        provider: oldM.provider,
        detail: `Removed from active OpenRouter flagship catalog.`
      });
    }
  }

  if (changes.length === 0) return null;
  return {
    detectedAt: new Date().toISOString(),
    capturedDate: next.capturedDate,
    changeCount: changes.length,
    changes
  };
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "LLM-Model-Watch/0.1" } });
  if (!res.ok) {
    throw new Error(`Fetch failed (${res.status}) for ${url}`);
  }
  return res.json();
}

/**
 * Poll live OpenRouter & LiteLLM model registries, save latest snapshot, and write daily diff if changed.
 */
export async function pollModels(options = {}) {
  const rootDir = options.rootDir || PROJECT_ROOT;
  const dataDir = path.join(rootDir, "data");
  const diffsDir = path.join(dataDir, "diffs");
  const snapshotPath = path.join(dataDir, "latest-snapshot.json");
  fs.mkdirSync(diffsDir, { recursive: true });

  const openRouterData = options.openRouterData || (await fetchJson("https://openrouter.ai/api/v1/models"));
  const litellmData =
    options.litellmData ||
    (await fetchJson("https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json"));

  const prev = fs.existsSync(snapshotPath) ? JSON.parse(fs.readFileSync(snapshotPath, "utf8")) : null;
  const next = normalizeSources(openRouterData?.data || [], litellmData || {});
  next.polledAt = new Date().toISOString();

  const diff = diffSnapshots(prev, next);
  let diffFile = null;
  if (diff) {
    diffFile = `${next.capturedDate}_llm-diff.json`;
    fs.writeFileSync(path.join(diffsDir, diffFile), JSON.stringify(diff, null, 2) + "\n", "utf8");
  }

  fs.writeFileSync(snapshotPath, JSON.stringify(next, null, 2) + "\n", "utf8");
  return {
    ok: true,
    capturedDate: next.capturedDate,
    totalOpenRouterModels: next.totalOpenRouterModels,
    totalLitellmModels: next.totalLitellmModels,
    trackedDeprecations: next.deprecations.length,
    flagshipModels: next.flagshipModels.length,
    diffFile,
    changeCount: diff ? diff.changeCount : 0
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  pollModels().then(
    (out) => console.log(JSON.stringify(out, null, 2)),
    (err) => {
      console.error(err.message);
      process.exit(1);
    }
  );
}
