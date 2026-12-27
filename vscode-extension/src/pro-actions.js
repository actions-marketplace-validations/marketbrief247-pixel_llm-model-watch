/**
 * Pro helper generators for LLM Model Watch (audit report export and CI guard workflow).
 */

function formatAuditReportMarkdown(findings = [], catalog = {}) {
  const list = Array.isArray(findings) ? findings : [];
  const capturedDate = catalog?.capturedDate || new Date().toISOString().slice(0, 10);
  const lines = [
    "# LLM Model Watch — Deprecation Audit Report",
    "",
    `- Catalog captured: \`${capturedDate}\``,
    `- Flagged model references: **${list.length}**`,
    ""
  ];

  if (list.length === 0) {
    lines.push("No deprecated or expiring LLM model IDs detected in this workspace.");
    return lines.join("\n") + "\n";
  }

  lines.push("| Location | Model ID | Provider | Sunset Date | Days Left | Suggested Replacement |");
  lines.push("|---|---|---|---|---:|---|");
  for (const f of list) {
    const loc = `${f.relPath || f.file || "unknown"}:${Number(f.line || 0) + 1}`;
    const days = typeof f.daysUntil === "number" ? String(f.daysUntil) : "—";
    const rep = f.recommendedReplacement ? `\`${f.recommendedReplacement}\`` : "Check tracker";
    lines.push(
      `| \`${loc}\` | \`${f.modelId}\` | ${f.provider || "—"} | ${f.deprecationDate || "—"} | ${days} | ${rep} |`
    );
  }
  return lines.join("\n") + "\n";
}

function generateCiGuardWorkflowYaml(maxDaysUntil = 180) {
  const days = Number.isFinite(Number(maxDaysUntil)) ? Number(maxDaysUntil) : 180;
  return `name: LLM Model Watch Guard

on:
  pull_request:
  push:
    branches: [main]

jobs:
  model-deprecation-guard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: marketbrief247-pixel/llm-model-watch@v1
        with:
          target-dir: .
          fail-on-deprecated: "true"
          max-days-until: "${days}"
`;
}

module.exports = {
  formatAuditReportMarkdown,
  generateCiGuardWorkflowYaml
};
