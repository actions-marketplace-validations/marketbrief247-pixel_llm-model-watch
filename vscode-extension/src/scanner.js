const MODALITY_TOKEN_RE = /\b(tts|whisper|embedding|embed|imagen|veo|audio|realtime|moderation|dall-e|sora)\b/i;

function extractModalityTokens(modelId) {
  const tokens = new Set();
  const normalized = String(modelId || "").toLowerCase().replace(/[-_./]/g, " ");
  const globalRe = new RegExp(MODALITY_TOKEN_RE.source, "gi");
  let match;
  while ((match = globalRe.exec(normalized)) !== null) {
    let tok = match[1].toLowerCase();
    if (tok === "embed") tok = "embedding";
    tokens.add(tok);
  }
  return tokens;
}

/**
 * Return true only if recommendedReplacement exists and does not cross incompatible modalities.
 */
function isSafeQuickFix(entry) {
  const replacement = String(entry?.recommendedReplacement || "").trim();
  if (!replacement) return false;
  const srcTokens = extractModalityTokens(entry?.modelId || entry?.bareModelId || "");
  if (srcTokens.size === 0) return true;
  const repTokens = extractModalityTokens(replacement);
  for (const tok of srcTokens) {
    if (!repTokens.has(tok)) {
      return false;
    }
  }
  return true;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Build deduplicated regex matchers from models-status.json filtered by maxDaysUntil.
 */
function buildMatcherIndex(statusData, maxDaysUntil = 180) {
  const deprecations = Array.isArray(statusData?.deprecations) ? statusData.deprecations : [];
  const entries = [];
  const seenIds = new Set();

  for (const d of deprecations) {
    if (typeof maxDaysUntil === "number" && typeof d.daysUntil === "number" && d.daysUntil > maxDaysUntil) {
      continue;
    }
    const id = String(d.bareModelId || d.modelId || "").trim();
    if (!id || id.length < 6 || seenIds.has(id)) continue;
    seenIds.add(id);

    const safeQuickFix = isSafeQuickFix({
      modelId: id,
      bareModelId: d.bareModelId,
      recommendedReplacement: d.recommendedReplacement
    });

    entries.push({
      id,
      modelId: String(d.modelId || id),
      bareModelId: String(d.bareModelId || id),
      provider: String(d.provider || "unknown"),
      deprecationDate: d.deprecationDate || null,
      daysUntil: typeof d.daysUntil === "number" ? d.daysUntil : null,
      urgency: d.urgency || (typeof d.daysUntil === "number" && d.daysUntil <= 14 ? "CRITICAL" : "HIGH"),
      recommendedReplacement: d.recommendedReplacement || null,
      safeQuickFix,
      regex: new RegExp(`(["'\`])(${escapeRegex(id)})\\1`, "g")
    });
  }

  return entries;
}

/**
 * Scan source/config text for quoted deprecated or expiring LLM model IDs with 0-based line & column offsets.
 */
function scanText(text, matcherIndex) {
  const findings = [];
  const lines = String(text || "").split(/\r?\n/);

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const lineText = lines[lineIdx];
    for (const entry of matcherIndex) {
      entry.regex.lastIndex = 0;
      let match;
      while ((match = entry.regex.exec(lineText)) !== null) {
        const startCol = match.index + 1; // inside opening quote
        const endCol = startCol + match[2].length;
        findings.push({
          line: lineIdx,
          startCol,
          endCol,
          modelId: entry.id,
          provider: entry.provider,
          deprecationDate: entry.deprecationDate,
          daysUntil: entry.daysUntil,
          urgency: entry.urgency,
          recommendedReplacement: entry.recommendedReplacement,
          safeQuickFix: entry.safeQuickFix
        });
      }
    }
  }

  return findings;
}

module.exports = {
  isSafeQuickFix,
  buildMatcherIndex,
  scanText
};
