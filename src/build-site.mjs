import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatCountdownBadge(daysUntil) {
  if (daysUntil < 0) {
    return `<span class="badge badge-expired">EXPIRED (${Math.abs(daysUntil)}d ago)</span>`;
  }
  if (daysUntil <= 30) {
    return `<span class="badge badge-crit">D-${daysUntil}</span>`;
  }
  return `<span class="badge badge-warn">D-${daysUntil}</span>`;
}

/**
 * Build static dashboard HTML, RSS, JSON Feed, machine-readable models-status.json, and SEO files.
 */
export function buildSite(options = {}) {
  const rootDir = options.rootDir || PROJECT_ROOT;
  const snapshotPath = path.join(rootDir, "data", "latest-snapshot.json");
  const cachePath = path.join(rootDir, "data", "ai-migrations.json");
  const diffsDir = path.join(rootDir, "data", "diffs");
  const siteDir = path.join(rootDir, "site");
  const docsDir = path.join(rootDir, "docs");
  const siteUrl = (options.siteUrl || "https://marketbrief247-pixel.github.io/llm-model-watch").replace(/\/+$/, "");

  fs.mkdirSync(siteDir, { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });

  const snapshot = fs.existsSync(snapshotPath)
    ? JSON.parse(fs.readFileSync(snapshotPath, "utf8"))
    : {
        capturedDate: new Date().toISOString().slice(0, 10),
        totalOpenRouterModels: 0,
        totalLitellmModels: 0,
        deprecations: [],
        flagshipModels: []
      };
  const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, "utf8")) : { items: {} };
  const diffFiles = fs.existsSync(diffsDir)
    ? fs.readdirSync(diffsDir).filter((f) => f.endsWith(".json")).sort().reverse().slice(0, 15)
    : [];
  const diffs = diffFiles.map((f) => JSON.parse(fs.readFileSync(path.join(diffsDir, f), "utf8")));

  const generatedAt = new Date().toISOString();
  const deprecations = snapshot.deprecations || [];
  const urgentDeps = deprecations.slice(0, 60);
  const flagshipModels = snapshot.flagshipModels || [];
  const aiBriefCount = Object.keys(cache.items || {}).length;
  const totalTracked = (snapshot.totalOpenRouterModels || 0) + (snapshot.totalLitellmModels || 0);

  const depRows = urgentDeps
    .map((d) => {
      const ai = cache.items?.[d.key];
      const replacement = ai?.recommendedReplacement ? `<code>${escapeHtml(ai.recommendedReplacement)}</code>` : "—";
      const costDelta = ai?.costDelta ? `<div class="muted-sm">${escapeHtml(ai.costDelta)}</div>` : "";
      const summary = ai?.summaryEn
        ? `<div>${escapeHtml(ai.summaryEn)}</div>${ai.summaryJa ? `<div class="muted-sm">${escapeHtml(ai.summaryJa)}</div>` : ""}`
        : `<span class="muted-sm">Scheduled via ${escapeHtml(d.source)}</span>`;
      const searchText = escapeHtml(`${d.modelId} ${d.provider} ${ai?.recommendedReplacement || ""}`.toLowerCase());
      return `<tr class="filter-row" data-search="${searchText}">
  <td><code>${escapeHtml(d.modelId)}</code><div class="muted-sm">${escapeHtml(d.provider)} · ${escapeHtml(d.source)}</div></td>
  <td>${escapeHtml(d.deprecationDate)}<div>${formatCountdownBadge(d.daysUntil)}</div></td>
  <td>${replacement}${costDelta}</td>
  <td>${summary}</td>
</tr>`;
    })
    .join("\n");

  const priceRows = flagshipModels
    .map((m) => {
      const searchText = escapeHtml(`${m.modelId} ${m.provider} ${m.name}`.toLowerCase());
      const expHtml = m.expirationDate ? `<span class="badge badge-warn">${escapeHtml(m.expirationDate)}</span>` : "Active";
      const ctx = m.contextLength ? `${Math.round(m.contextLength / 1000).toLocaleString("en-US")}k` : "—";
      return `<tr class="filter-row" data-search="${searchText}">
  <td><code>${escapeHtml(m.modelId)}</code></td>
  <td>${escapeHtml(m.provider)}</td>
  <td>${ctx}</td>
  <td>$${m.inputPer1M}</td>
  <td>$${m.outputPer1M}</td>
  <td>${expHtml}</td>
</tr>`;
    })
    .join("\n");

  const recentDiffHtml =
    diffs.length === 0
      ? ""
      : `<h2 id="recent-changes">Recent Daily Model Changes</h2>
    ${diffs
      .slice(0, 7)
      .map((d) => {
        const changes = Array.isArray(d.changes) ? d.changes : [];
        const visible = changes.slice(0, 12);
        const rest = changes.slice(12);
        const renderChange = (c) =>
          `<li><span class="badge ${String(c.kind || "").includes("PRICE_INCREASE") || String(c.kind || "").includes("NEW_DEPRECATION") ? "badge-warn" : "badge-expired"}">${escapeHtml(c.kind)}</span> <code>${escapeHtml(c.modelId)}</code> — ${escapeHtml(c.detail)}</li>`;
        const restHtml =
          rest.length > 0
            ? `<details class="muted-sm"><summary>Show ${rest.length} more change(s)</summary><ul>${rest.map(renderChange).join("\n")}</ul></details>`
            : "";
        return `<article id="diff-${escapeHtml(d.capturedDate)}" class="card" style="margin-bottom:0.85rem;">
      <strong>${escapeHtml(d.capturedDate)}</strong> <span class="muted-sm">(${changes.length} change(s) detected)</span>
      <ul>${visible.map(renderChange).join("\n")}</ul>
      ${restHtml}
    </article>`;
      })
      .join("\n")}`;

  const metaDescription = `Daily automated LLM model deprecation, expiration countdown, and pricing tracker across ${totalTracked.toLocaleString("en-US")} model entries from OpenAI, Anthropic, Google Gemini, DeepSeek, and OpenRouter.`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "LLM Model Watch",
    url: `${siteUrl}/`,
    description: metaDescription
  });

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>LLM Model Watch — Deprecation Countdown &amp; Live Pricing Tracker</title>
  <meta name="description" content="${escapeHtml(metaDescription)}">
  <link rel="canonical" href="${escapeHtml(siteUrl)}/">
  <meta property="og:title" content="LLM Model Watch — Deprecation Countdown &amp; Live Pricing Tracker">
  <meta property="og:description" content="${escapeHtml(metaDescription)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${escapeHtml(siteUrl)}/">
  <link rel="alternate" type="application/rss+xml" title="LLM Model Watch RSS" href="./rss.xml">
  <link rel="alternate" type="application/feed+json" title="LLM Model Watch JSON Feed" href="./feed.json">
  <script type="application/ld+json">${jsonLd}</script>
  <style>
    :root { --bg: #0b1020; --card: #131a2e; --text: #e8ecf4; --muted: #9aa7c2; --accent: #4ea1ff; --border: #24304d; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); line-height: 1.55; }
    main { max-width: 1080px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
    h1, h2 { line-height: 1.25; }
    h2 { margin-top: 2.1rem; }
    a { color: var(--accent); }
    .sub { color: var(--muted); }
    .muted-sm { color: var(--muted); font-size: 0.82rem; margin-top: 0.2rem; }
    .feed-bar { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; }
    .copy-btn { background: transparent; border: 1px solid var(--border); color: var(--text); border-radius: 6px; padding: 0.25rem 0.6rem; cursor: pointer; font-size: 0.85rem; }
    .copy-btn:hover { border-color: var(--accent); }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.85rem; margin: 1.25rem 0; }
    .kpi, .card, .table-wrap { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 0.95rem 1.1rem; }
    .kpi .label { font-size: 0.76rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi .val { font-size: 1.45rem; font-weight: 700; margin-top: 0.2rem; }
    .cta { background: linear-gradient(135deg, #172342, #131a2e); border: 1px solid #33508a; border-radius: 10px; padding: 1rem 1.25rem; margin: 1.25rem 0; display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; justify-content: space-between; }
    .cta-btn { display: inline-block; background: var(--accent); color: #071022; font-weight: 700; text-decoration: none; padding: 0.55rem 0.95rem; border-radius: 7px; }
    .search-input { width: 100%; padding: 0.65rem 0.9rem; border-radius: 8px; border: 1px solid var(--border); background: var(--card); color: var(--text); font-size: 0.95rem; margin: 0.75rem 0 1.2rem; }
    .table-wrap { overflow-x: auto; padding: 0.5rem 1rem; margin-bottom: 1rem; }
    table { width: 100%; border-collapse: collapse; min-width: 680px; }
    th, td { text-align: left; padding: 0.65rem 0.5rem; border-bottom: 1px solid var(--border); font-size: 0.9rem; vertical-align: top; }
    code { font-size: 0.85em; color: #c7d5f2; }
    .badge { display: inline-block; font-size: 0.72rem; font-weight: 700; padding: 0.1rem 0.45rem; border-radius: 4px; margin-top: 0.2rem; }
    .badge-crit { background: rgba(255,92,122,0.24); color: #ff8ca1; }
    .badge-warn { background: rgba(245,158,11,0.22); color: #fbbf24; }
    .badge-expired { background: rgba(154,167,194,0.22); color: #cbd5e1; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <main>
    <h1>LLM Model Watch</h1>
    <p class="sub">Daily automated tracker for LLM deprecation deadlines, silent price shifts, and AI-assisted migration paths.</p>
    <div class="feed-bar">
      <a href="./rss.xml">RSS Feed</a> ·
      <a href="./feed.json">JSON Feed</a> ·
      <a href="./models-status.json">models-status.json</a> ·
      <a href="https://marketplace.visualstudio.com/items?itemName=marketbrief247-pixel.llm-model-watch" rel="noopener noreferrer">VS Code Extension</a> ·
      <a href="https://open-vsx.org/extension/marketbrief247-pixel/llm-model-watch" rel="noopener noreferrer">Open VSX (Cursor)</a> ·
      <a href="https://github.com/marketplace/actions/llm-model-watch-deprecated-model-guard" rel="noopener noreferrer">GitHub Action</a> ·
      <a href="https://github.com/marketbrief247-pixel/llm-model-watch" rel="noopener noreferrer">GitHub</a>
      <button id="copyRssBtn" class="copy-btn" type="button">Copy RSS URL</button>
    </div>

    <section class="kpi-grid" aria-label="Registry summary">
      <div class="kpi"><div class="label">Models Scanned</div><div class="val">${totalTracked.toLocaleString("en-US")}</div></div>
      <div class="kpi"><div class="label">Upcoming Deprecations</div><div class="val">${snapshot.upcomingDeprecationsCount || 0}</div></div>
      <div class="kpi"><div class="label">AI Migration Briefs</div><div class="val">${aiBriefCount}</div></div>
      <div class="kpi"><div class="label">Last Updated</div><div class="val" style="font-size:1rem;">${escapeHtml(generatedAt.slice(0, 16).replace("T", " "))} UTC</div></div>
    </section>

    <section class="cta">
      <div>
        <strong>LLM Model Watch Pro ($15/mo) — Protect Your AI Margin &amp; Budget From Surprise Price Spikes</strong>
        <div class="sub" style="margin-top:4px;"><em>Built for founders, CTOs, and finance leads who answer for the monthly AI bill — catch unit-economics drift before the invoice lands.</em></div>
        <ul class="sub" style="margin:6px 0 0 18px;padding:0;">
          <li>Custom Slack / Discord / Webhook alerts for your team's pinned model IDs</li>
          <li>Instant notifications on silent <strong>&gt;=5% price increases</strong> &amp; upcoming sunset deadlines</li>
          <li>AI-generated migration briefs &amp; recommended same-modality replacements</li>
          <li>One avoided bill spike pays back a full year of <code>$15/mo</code> · includes <code>LMW-*</code> Pro license key (5 devices)</li>
        </ul>
        <div class="sub" style="margin-top:8px;"><strong>After checkout (2-min private setup):</strong> 1) Get instant <code>LMW-*</code> key on Polar.sh · 2) Send pinned model IDs &amp; Slack/Discord webhook via <a href="mailto:marketbrief247@gmail.com?subject=LLM%20Model%20Watch%20Pro%20Onboarding&amp;body=Polar%20Order%20Email%20or%20Key%3A%20%0APinned%20Model%20IDs%3A%20%0ASlack%20or%20Discord%20Webhook%20URL%20(kept%20private)%3A%20">private email</a> (never post secret webhooks in public issues) · 3) Automated alerts live within 24h (cancel anytime).</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end;">
        <a class="cta-btn" href="https://buy.polar.sh/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2" rel="noopener noreferrer">Protect AI Margin ($15/mo)</a>
        <a class="sub" href="mailto:marketbrief247@gmail.com?subject=LLM%20Model%20Watch%20Pro%20Onboarding&amp;body=Polar%20Order%20Email%20or%20Key%3A%20%0APinned%20Model%20IDs%3A%20%0ASlack%20or%20Discord%20Webhook%20URL%20(kept%20private)%3A%20" style="text-decoration:underline;">Private Email Setup (Webhooks)</a>
        <a class="sub" href="https://github.com/marketbrief247-pixel/llm-model-watch/issues/new?title=Pro+Model+Watch+Alert+Request" rel="noopener noreferrer" style="text-decoration:underline;">Public GitHub Form (Non-Secret)</a>
      </div>
    </section>

    <section class="card">
      <strong>Local / CI Repo Scan:</strong>
      <code>npx github:marketbrief247-pixel/llm-model-watch .</code> (checks <code>.js/.ts/.py/.json/.yaml</code> against live <code>models-status.json</code>)
    </section>

    <input id="filterInput" class="search-input" type="search" placeholder="Filter by model ID or provider (e.g. openai, anthropic, gemini, gpt-4o, claude)..." aria-label="Filter models">

    ${recentDiffHtml}

    <h2>Upcoming &amp; Recent Model Deprecations</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Model</th><th>Sunset Date</th><th>Suggested Replacement</th><th>Migration Brief</th></tr></thead>
        <tbody>${depRows || `<tr><td colspan="4">No upcoming deprecations in window.</td></tr>`}</tbody>
      </table>
    </div>

    <h2>Active Flagship Pricing &amp; Context (OpenRouter Live Catalog)</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Model ID</th><th>Provider</th><th>Context</th><th>Input / 1M</th><th>Output / 1M</th><th>Status</th></tr></thead>
        <tbody>${priceRows || `<tr><td colspan="6">No flagship pricing rows loaded.</td></tr>`}</tbody>
      </table>
    </div>
  </main>
  <script>
    (function () {
      var input = document.getElementById("filterInput");
      if (input) {
        input.addEventListener("input", function () {
          var q = input.value.trim().toLowerCase();
          var rows = document.querySelectorAll(".filter-row");
          for (var i = 0; i < rows.length; i++) {
            var hay = rows[i].getAttribute("data-search") || "";
            rows[i].classList.toggle("hidden", q !== "" && hay.indexOf(q) === -1);
          }
        });
      }
      var copyBtn = document.getElementById("copyRssBtn");
      if (copyBtn && navigator.clipboard) {
        copyBtn.addEventListener("click", function () {
          var rssUrl = new URL("./rss.xml", window.location.href).href;
          navigator.clipboard.writeText(rssUrl).then(function () {
            copyBtn.textContent = "Copied!";
            setTimeout(function () { copyBtn.textContent = "Copy RSS URL"; }, 1800);
          });
        });
      }
    })();
  </script>
</body>
</html>
`;

  const statusPayload = {
    generatedAt,
    capturedDate: snapshot.capturedDate,
    totalTracked,
    upcomingDeprecationsCount: snapshot.upcomingDeprecationsCount || 0,
    deprecations: deprecations.map((d) => {
      const ai = cache.items?.[d.key];
      return {
        modelId: d.modelId,
        bareModelId: d.bareModelId,
        provider: d.provider,
        deprecationDate: d.deprecationDate,
        daysUntil: d.daysUntil,
        recommendedReplacement: ai?.recommendedReplacement || null,
        urgency: ai?.urgency || null
      };
    })
  };

  const feedEntries =
    diffs.length > 0
      ? diffs.flatMap((d) =>
          (d.changes || []).slice(0, 15).map((c) => ({
            id: `${d.capturedDate}-${c.kind}-${c.modelId}`,
            title: `[${c.kind}] ${c.modelId}`,
            url: `${siteUrl}/#diff-${d.capturedDate}`,
            summary: c.detail,
            date: d.detectedAt
          }))
        )
      : urgentDeps.slice(0, 15).map((d) => ({
          id: `${d.key}-${d.deprecationDate}`,
          title: `[SUNSET ${d.deprecationDate}] ${d.modelId}`,
          url: `${siteUrl}/`,
          summary: cache.items?.[d.key]?.summaryEn || `Deprecation scheduled on ${d.deprecationDate} (${d.daysUntil}d).`,
          date: generatedAt
        }));

  const rssItems = feedEntries
    .map(
      (e) => `    <item>
      <title>${escapeHtml(e.title)}</title>
      <link>${escapeHtml(e.url)}</link>
      <guid isPermaLink="false">${escapeHtml(e.id)}</guid>
      <pubDate>${new Date(e.date).toUTCString()}</pubDate>
      <description>${escapeHtml(e.summary)}</description>
    </item>`
    )
    .join("\n");

  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>LLM Model Watch — Deprecation &amp; Pricing Feed</title>
    <link>${escapeHtml(siteUrl)}/</link>
    <description>${escapeHtml(metaDescription)}</description>
    <lastBuildDate>${new Date(generatedAt).toUTCString()}</lastBuildDate>
${rssItems}
  </channel>
</rss>
`;

  const jsonFeed = {
    version: "https://jsonfeed.org/version/1.1",
    title: "LLM Model Watch — Deprecation & Pricing Feed",
    home_page_url: `${siteUrl}/`,
    feed_url: `${siteUrl}/feed.json`,
    updated_at: generatedAt,
    items: feedEntries.map((e) => ({
      id: e.id,
      title: e.title,
      url: e.url,
      date_published: e.date,
      summary: e.summary
    }))
  };

  const robotsTxt = `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`;
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${escapeHtml(siteUrl)}/</loc><lastmod>${generatedAt}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>
  <url><loc>${escapeHtml(siteUrl)}/models-status.json</loc><lastmod>${generatedAt}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>
  <url><loc>${escapeHtml(siteUrl)}/rss.xml</loc><lastmod>${generatedAt}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>
</urlset>
`;

  const statusText = JSON.stringify(statusPayload, null, 2) + "\n";
  const feedText = JSON.stringify(jsonFeed, null, 2) + "\n";
  for (const outDir of [siteDir, docsDir]) {
    fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");
    fs.writeFileSync(path.join(outDir, "rss.xml"), rssXml, "utf8");
    fs.writeFileSync(path.join(outDir, "feed.json"), feedText, "utf8");
    fs.writeFileSync(path.join(outDir, "models-status.json"), statusText, "utf8");
    fs.writeFileSync(path.join(outDir, "robots.txt"), robotsTxt, "utf8");
    fs.writeFileSync(path.join(outDir, "sitemap.xml"), sitemapXml, "utf8");
  }

  return {
    siteDir,
    docsDir,
    totalTracked,
    upcomingDeprecationsCount: snapshot.upcomingDeprecationsCount || 0,
    flagshipCount: flagshipModels.length,
    aiBriefCount,
    files: ["index.html", "rss.xml", "feed.json", "models-status.json", "robots.txt", "sitemap.xml"]
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = buildSite();
  console.log(JSON.stringify(out, null, 2));
}
