const { DEFAULT_CHECKOUT_URL, DEFAULT_ONBOARDING_URL, DEFAULT_PRIVATE_ONBOARDING_MAILTO } = require("./license");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderDashboardHtml({ findings = [], catalog = {}, catalogSource = "bundled", isPro = false } = {}) {
  const deprecations = Array.isArray(catalog?.deprecations) ? catalog.deprecations : [];
  const urgentCount = deprecations.filter((d) => typeof d.daysUntil === "number" && d.daysUntil <= 30).length;

  const findingRows = findings.length > 0
    ? findings
        .map((f) => {
          const daysText = typeof f.daysUntil === "number"
            ? (f.daysUntil < 0 ? `Expired ${Math.abs(f.daysUntil)}d ago` : `${f.daysUntil}d left`)
            : "Scheduled";
          const repText = f.recommendedReplacement
            ? `<code>${escapeHtml(f.recommendedReplacement)}</code>${f.safeQuickFix ? "" : " <span class='muted'>(manual check)</span>"}`
            : "<span class='muted'>Check tracker</span>";
          return `<tr>
            <td><button class="link-btn open-loc" data-file="${escapeHtml(f.file)}" data-line="${Number(f.line)}">${escapeHtml(f.relPath || f.file)}:${Number(f.line) + 1}</button></td>
            <td><code>${escapeHtml(f.modelId)}</code></td>
            <td>${escapeHtml(f.deprecationDate || "—")} <span class="badge ${typeof f.daysUntil === "number" && f.daysUntil <= 14 ? "badge-crit" : "badge-warn"}">${escapeHtml(daysText)}</span></td>
            <td>${repText}</td>
          </tr>`;
        })
        .join("")
    : `<tr><td colspan="4" class="empty">No hardcoded deprecated or expiring LLM model IDs found in workspace.</td></tr>`;

  const catalogRows = deprecations.slice(0, 120).map((d) => {
    const id = d.bareModelId || d.modelId || "";
    const daysText = typeof d.daysUntil === "number" ? `${d.daysUntil}d` : "—";
    return `<tr class="cat-row" data-search="${escapeHtml(`${id} ${d.provider || ""} ${d.recommendedReplacement || ""}`.toLowerCase())}">
      <td><code>${escapeHtml(id)}</code></td>
      <td>${escapeHtml(d.provider || "—")}</td>
      <td>${escapeHtml(d.deprecationDate || "—")} (${escapeHtml(daysText)})</td>
      <td>${d.recommendedReplacement ? `<code>${escapeHtml(d.recommendedReplacement)}</code>` : "<span class='muted'>—</span>"}</td>
    </tr>`;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LLM Model Watch Dashboard</title>
  <style>
    :root {
      --bg: var(--vscode-editor-background, #0f172a);
      --fg: var(--vscode-editor-foreground, #e2e8f0);
      --card: var(--vscode-sideBar-background, #1e293b);
      --border: var(--vscode-panel-border, #334155);
      --accent: var(--vscode-button-background, #2563eb);
      --accent-fg: var(--vscode-button-foreground, #ffffff);
      --muted: var(--vscode-descriptionForeground, #94a3b8);
    }
    body { font-family: var(--vscode-font-family, sans-serif); background: var(--bg); color: var(--fg); margin: 0; padding: 18px; line-height: 1.5; }
    h1, h2 { margin: 0 0 10px; }
    .header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button { background: var(--accent); color: var(--accent-fg); border: none; padding: 7px 12px; border-radius: 5px; cursor: pointer; font-weight: 600; }
    button.secondary { background: var(--card); color: var(--fg); border: 1px solid var(--border); }
    button.link-btn { background: none; color: #38bdf8; padding: 0; font-weight: 500; text-decoration: underline; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin-bottom: 18px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 12px; }
    .kpi-label { font-size: 12px; color: var(--muted); }
    .kpi-val { font-size: 22px; font-weight: 700; margin-top: 2px; }
    .cta-box { background: var(--card); border: 1px solid #f59e0b; border-radius: 8px; padding: 14px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid var(--border); }
    th { color: var(--muted); font-weight: 600; }
    code { background: rgba(148, 163, 184, 0.16); padding: 2px 5px; border-radius: 4px; }
    .badge { padding: 2px 6px; border-radius: 4px; font-size: 11px; font-weight: 600; margin-left: 4px; }
    .badge-crit { background: #991b1b; color: #fecaca; }
    .badge-warn { background: #92400e; color: #fde68a; }
    .badge-pro { background: #1e8e5a; color: #ffffff; }
    .badge-free { background: rgba(148, 163, 184, 0.22); color: var(--fg); }
    .muted { color: var(--muted); }
    .empty { color: var(--muted); text-align: center; padding: 14px; }
    input[type="search"] { width: 100%; max-width: 380px; padding: 7px 10px; background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-radius: 5px; margin-bottom: 8px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>LLM Model Watch <span class="badge ${isPro ? "badge-pro" : "badge-free"}">${isPro ? "PRO" : "FREE"}</span></h1>
      <div class="muted">Feed: ${escapeHtml(catalogSource)} · Captured ${escapeHtml(catalog?.capturedDate || "unknown")} · 100% local workspace scan</div>
    </div>
    <div class="actions">
      <button id="btnScan">Scan Workspace</button>
      <button id="btnRefresh" class="secondary">Refresh Live Feed</button>
      <button id="btnCi" class="secondary">GitHub Action CI</button>
      <button id="btnTracker" class="secondary">Live Web Tracker</button>
    </div>
  </div>

  <div class="grid">
    <div class="card"><div class="kpi-label">Workspace Findings</div><div class="kpi-val">${findings.length}</div></div>
    <div class="card"><div class="kpi-label">Tracked Models</div><div class="kpi-val">${Number(catalog?.totalTracked || 0).toLocaleString()}</div></div>
    <div class="card"><div class="kpi-label">Upcoming Sunsets</div><div class="kpi-val">${Number(catalog?.upcomingDeprecationsCount || deprecations.length).toLocaleString()}</div></div>
    <div class="card"><div class="kpi-label">Urgent (&lt;= 30d)</div><div class="kpi-val">${urgentCount}</div></div>
  </div>

  ${isPro
    ? `<div class="cta-box" style="border-color:#1e8e5a;">
        <div>
          <strong><span class="badge badge-pro" style="margin-left:0;">PRO ACTIVE</span> Automated Team Alerts &amp; CI Export Unlocked</strong>
          <div class="muted">Export workspace audit reports, generate CI PR guards, or update your pinned model IDs and Slack/Discord webhook privately via email.</div>
        </div>
        <div class="actions">
          <button id="btnExportAudit">Export Audit Report</button>
          <button id="btnGenCi" class="secondary">Generate CI Workflow</button>
          <button id="btnPrivateOnboard" class="secondary">Private Email Setup</button>
          <button id="btnOnboard" class="secondary">GitHub Form</button>
        </div>
      </div>`
    : `<div class="cta-box">
        <div>
          <strong>${findings.length > 0 ? `Found ${findings.length} expiring model reference(s) — Automate Protection with Pro ($15/mo)` : "LLM Model Watch Pro ($15/mo) — Automated Team Alerts"}</strong>
          <div class="muted">Custom pinned-model Slack/Discord sunset &amp; silent pricing-spike alerts, AI migration briefs, Markdown audit export, CI workflow generator, and instant Pro key (<code>LMW-*</code>, 5 devices).</div>
          <div class="muted" style="margin-top:4px;"><strong>2-min private setup after checkout:</strong> 1) Pay on Polar.sh (cancel anytime) · 2) Send pinned model IDs + webhook via private email (never post webhooks in public issues) · 3) Alerts live within 24h.</div>
        </div>
        <div class="actions">
          <button id="btnPro">Upgrade to Pro ($15/mo)</button>
          <button id="btnActivate" class="secondary">Enter License Key</button>
          <button id="btnPrivateOnboard" class="secondary">Private Email Setup</button>
          <button id="btnOnboard" class="secondary">2-Min Onboarding Form</button>
        </div>
      </div>`}

  <div class="card" style="margin-bottom:18px;">
    <strong>Pro Workspace Tools</strong> <span class="muted">(Free inline warnings &amp; Quick Fixes work anytime; audit export &amp; CI guard generator require Pro)</span>
    <div class="actions" style="margin-top:8px;">
      <button id="btnExportAuditTool" class="secondary">Export Audit Report (Pro)</button>
      <button id="btnGenCiTool" class="secondary">Generate CI Guard Workflow (Pro)</button>
    </div>
  </div>

  <h2>Workspace Findings</h2>
  <table>
    <thead><tr><th>Location</th><th>Deprecated / Expiring Model</th><th>Sunset</th><th>Suggested Replacement</th></tr></thead>
    <tbody>${findingRows}</tbody>
  </table>

  <h2 style="margin-top: 22px;">Tracked Deprecation Schedule (Top 120)</h2>
  <input id="catFilter" type="search" placeholder="Filter by model ID or provider (e.g. gemini, openai, claude)..." />
  <table>
    <thead><tr><th>Model ID</th><th>Provider</th><th>Sunset Date</th><th>Suggested Replacement</th></tr></thead>
    <tbody id="catBody">${catalogRows}</tbody>
  </table>

  <script>
    const vscode = acquireVsCodeApi();
    document.getElementById("btnScan").addEventListener("click", () => vscode.postMessage({ command: "scanWorkspace" }));
    document.getElementById("btnRefresh").addEventListener("click", () => vscode.postMessage({ command: "refreshCatalog" }));
    document.getElementById("btnCi").addEventListener("click", () => vscode.postMessage({ command: "openExternal", url: "https://github.com/marketbrief247-pixel/llm-model-watch#github-action-ci" }));
    document.getElementById("btnTracker").addEventListener("click", () => vscode.postMessage({ command: "openExternal", url: "https://marketbrief247-pixel.github.io/llm-model-watch/" }));
    const btnPro = document.getElementById("btnPro");
    if (btnPro) btnPro.addEventListener("click", () => vscode.postMessage({ command: "openExternal", url: "${DEFAULT_CHECKOUT_URL}" }));
    const btnActivate = document.getElementById("btnActivate");
    if (btnActivate) btnActivate.addEventListener("click", () => vscode.postMessage({ command: "activatePro" }));
    const btnOnboard = document.getElementById("btnOnboard");
    if (btnOnboard) btnOnboard.addEventListener("click", () => vscode.postMessage({ command: "openExternal", url: "${DEFAULT_ONBOARDING_URL}" }));
    const btnPrivateOnboard = document.getElementById("btnPrivateOnboard");
    if (btnPrivateOnboard) btnPrivateOnboard.addEventListener("click", () => vscode.postMessage({ command: "openExternal", url: "${DEFAULT_PRIVATE_ONBOARDING_MAILTO}" }));
    ["btnExportAudit", "btnExportAuditTool"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", () => vscode.postMessage({ command: "exportAuditReport" }));
    });
    ["btnGenCi", "btnGenCiTool"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", () => vscode.postMessage({ command: "generateCiWorkflow" }));
    });
    document.querySelectorAll(".open-loc").forEach((btn) => {
      btn.addEventListener("click", () => {
        vscode.postMessage({ command: "openLocation", file: btn.dataset.file, line: Number(btn.dataset.line) });
      });
    });
    const filterInput = document.getElementById("catFilter");
    filterInput.addEventListener("input", () => {
      const q = filterInput.value.trim().toLowerCase();
      document.querySelectorAll(".cat-row").forEach((row) => {
        row.style.display = !q || (row.dataset.search || "").includes(q) ? "" : "none";
      });
    });
  </script>
</body>
</html>`;
}

module.exports = {
  renderDashboardHtml
};
