const vscode = require("vscode");
const fs = require("node:fs");
const path = require("node:path");
const { buildMatcherIndex, scanText } = require("./src/scanner");
const { renderDashboardHtml } = require("./src/webview");
const { DEFAULT_CHECKOUT_URL, loadSavedLicense, saveLicenseState, validatePolarLicenseKey } = require("./src/license");
const { formatAuditReportMarkdown, generateCiGuardWorkflowYaml } = require("./src/pro-actions");

const LIVE_FEED_URL = "https://marketbrief247-pixel.github.io/llm-model-watch/models-status.json";
const SUPPORTED_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".json", ".yaml", ".yml", ".env"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "out", ".next"]);

let catalogData = { deprecations: [] };
let catalogSource = "bundled";
let matcherIndex = [];
let diagnosticCollection;
let statusBarItem;
let dashboardPanel;
let lastWorkspaceFindings = [];
let nudgedThisSession = false;

function isSupportedDocument(doc) {
  if (!doc || doc.uri.scheme !== "file") return false;
  const base = path.basename(doc.fileName);
  if (base === ".env" || base === ".env.example") return true;
  return SUPPORTED_EXTENSIONS.has(path.extname(doc.fileName).toLowerCase());
}

function getSettings() {
  const cfg = vscode.workspace.getConfiguration("llmModelWatch");
  return {
    maxDaysUntil: cfg.get("maxDaysUntil", 180),
    autoRefreshFeed: cfg.get("autoRefreshFeed", true)
  };
}

function rebuildMatchers() {
  const { maxDaysUntil } = getSettings();
  matcherIndex = buildMatcherIndex(catalogData, maxDaysUntil);
}

function loadBundledCatalog(extensionPath) {
  const bundledPath = path.join(extensionPath, "data", "models-status.json");
  catalogData = JSON.parse(fs.readFileSync(bundledPath, "utf8"));
  catalogSource = "bundled";
  rebuildMatchers();
}

async function refreshLiveCatalog() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(LIVE_FEED_URL, {
      headers: { "User-Agent": "llm-model-watch-vscode/0.1.4" },
      signal: controller.signal
    });
    if (!res.ok) return false;
    const json = await res.json();
    if (json && Array.isArray(json.deprecations)) {
      catalogData = json;
      catalogSource = "live";
      rebuildMatchers();
      return true;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function scanDocumentToDiagnostics(doc) {
  if (!diagnosticCollection || !isSupportedDocument(doc)) return [];
  const findings = scanText(doc.getText(), matcherIndex);
  const diags = findings.map((f) => {
    const range = new vscode.Range(f.line, f.startCol, f.line, f.endCol);
    const daysMsg = typeof f.daysUntil === "number"
      ? (f.daysUntil < 0 ? `expired ${Math.abs(f.daysUntil)}d ago` : `in ${f.daysUntil}d`)
      : "scheduled";
    const repMsg = f.recommendedReplacement ? ` Suggested replacement: ${f.recommendedReplacement}.` : "";
    const msg = `LLM Model Watch: '${f.modelId}' sunset ${f.deprecationDate || "unknown"} (${daysMsg}).${repMsg}`;
    const severity = typeof f.daysUntil === "number" && f.daysUntil <= 14
      ? vscode.DiagnosticSeverity.Error
      : vscode.DiagnosticSeverity.Warning;
    const diag = new vscode.Diagnostic(range, msg, severity);
    diag.source = "LLM Model Watch";
    diag.code = f.modelId;
    return diag;
  });
  diagnosticCollection.set(doc.uri, diags);
  return findings;
}

function collectWorkspaceFiles(rootDir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      collectWorkspaceFiles(full, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(ext) || entry.name === ".env" || entry.name === ".env.example") {
        out.push(full);
      }
    }
  }
  return out;
}

function runWorkspaceScan() {
  const folders = vscode.workspace.workspaceFolders || [];
  const allFindings = [];
  for (const folder of folders) {
    const root = folder.uri.fsPath;
    const files = collectWorkspaceFiles(root);
    for (const file of files) {
      let text;
      try {
        text = fs.readFileSync(file, "utf8");
      } catch {
        continue;
      }
      const hits = scanText(text, matcherIndex);
      for (const hit of hits) {
        allFindings.push({
          ...hit,
          file,
          relPath: path.relative(root, file)
        });
      }
    }
  }
  lastWorkspaceFindings = allFindings;
  updateStatusBar();
  updateDashboard();
  return allFindings;
}

function updateStatusBar() {
  if (!statusBarItem) return;
  const count = lastWorkspaceFindings.length;
  if (count > 0) {
    statusBarItem.text = `$(warning) LLM Watch: ${count}`;
    statusBarItem.tooltip = `${count} deprecated or expiring LLM model ID(s) found. Click to open dashboard.`;
  } else {
    statusBarItem.text = "$(shield) LLM Watch";
    statusBarItem.tooltip = "No deprecated LLM model IDs detected. Click to open dashboard.";
  }
  statusBarItem.show();
}

function getWorkspaceRoot() {
  const folders = vscode.workspace.workspaceFolders;
  return folders && folders.length > 0 ? folders[0].uri.fsPath : null;
}

function updateDashboard() {
  if (!dashboardPanel) return;
  const saved = loadSavedLicense(getWorkspaceRoot());
  dashboardPanel.webview.html = renderDashboardHtml({
    findings: lastWorkspaceFindings,
    catalog: catalogData,
    catalogSource,
    isPro: Boolean(saved && saved.active)
  });
}

function activate(context) {
  loadBundledCatalog(context.extensionPath);

  diagnosticCollection = vscode.languages.createDiagnosticCollection("llm-model-watch");
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 95);
  statusBarItem.command = "llmModelWatch.openDashboard";

  const openDashboardCmd = vscode.commands.registerCommand("llmModelWatch.openDashboard", () => {
    if (!dashboardPanel) {
      dashboardPanel = vscode.window.createWebviewPanel(
        "llmModelWatchDashboard",
        "LLM Model Watch Dashboard",
        vscode.ViewColumn.One,
        { enableScripts: true }
      );
      dashboardPanel.webview.onDidReceiveMessage(async (msg) => {
        if (msg.command === "scanWorkspace") {
          const hits = runWorkspaceScan();
          vscode.window.showInformationMessage(`LLM Model Watch: Found ${hits.length} deprecated/expiring model reference(s).`);
        } else if (msg.command === "refreshCatalog") {
          const ok = await refreshLiveCatalog();
          vscode.workspace.textDocuments.forEach(scanDocumentToDiagnostics);
          runWorkspaceScan();
          vscode.window.showInformationMessage(ok ? "LLM Model Watch: Live feed updated." : "LLM Model Watch: Offline, using bundled catalog.");
        } else if (msg.command === "activatePro") {
          await vscode.commands.executeCommand("llmModelWatch.activatePro");
        } else if (msg.command === "exportAuditReport") {
          await vscode.commands.executeCommand("llmModelWatch.exportAuditReport");
        } else if (msg.command === "generateCiWorkflow") {
          await vscode.commands.executeCommand("llmModelWatch.generateCiWorkflow");
        } else if (msg.command === "openExternal" && msg.url) {
          vscode.env.openExternal(vscode.Uri.parse(msg.url));
        } else if (msg.command === "openLocation" && msg.file) {
          const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(msg.file));
          const editor = await vscode.window.showTextDocument(doc);
          const pos = new vscode.Position(Number(msg.line) || 0, 0);
          editor.selection = new vscode.Selection(pos, pos);
          editor.revealRange(new vscode.Range(pos, pos));
        }
      });
      dashboardPanel.onDidDispose(() => {
        dashboardPanel = undefined;
      });
    }
    runWorkspaceScan();
    dashboardPanel.reveal(vscode.ViewColumn.One);
  });

  const scanWorkspaceCmd = vscode.commands.registerCommand("llmModelWatch.scanWorkspace", () => {
    vscode.workspace.textDocuments.forEach(scanDocumentToDiagnostics);
    const hits = runWorkspaceScan();
    vscode.window.showInformationMessage(`LLM Model Watch: Found ${hits.length} deprecated/expiring model reference(s).`);
  });

  const refreshCatalogCmd = vscode.commands.registerCommand("llmModelWatch.refreshCatalog", async () => {
    const ok = await refreshLiveCatalog();
    vscode.workspace.textDocuments.forEach(scanDocumentToDiagnostics);
    runWorkspaceScan();
    vscode.window.showInformationMessage(ok ? "LLM Model Watch: Live catalog refreshed." : "LLM Model Watch: Failed to reach live feed, using bundled catalog.");
  });

  async function ensureProActive(root) {
    const saved = loadSavedLicense(root);
    if (saved && saved.active) return true;
    const action = await vscode.window.showInformationMessage(
      "This workspace governance tool requires an LLM Model Watch Pro license key ($15/mo).",
      "Enter License Key",
      "Upgrade to Pro ($15/mo)"
    );
    if (action === "Upgrade to Pro ($15/mo)") {
      vscode.env.openExternal(vscode.Uri.parse(DEFAULT_CHECKOUT_URL));
      return false;
    }
    if (action === "Enter License Key") {
      await vscode.commands.executeCommand("llmModelWatch.activatePro");
      const recheck = loadSavedLicense(root);
      return Boolean(recheck && recheck.active);
    }
    return false;
  }

  const exportAuditCmd = vscode.commands.registerCommand("llmModelWatch.exportAuditReport", async () => {
    const root = getWorkspaceRoot();
    if (!root) {
      vscode.window.showInformationMessage("Open a workspace folder to export an audit report.");
      return;
    }
    if (!(await ensureProActive(root))) return;
    const findings = runWorkspaceScan();
    const outPath = path.join(root, "llm-model-watch-audit.md");
    fs.writeFileSync(outPath, formatAuditReportMarkdown(findings, catalogData), "utf8");
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(outPath));
    await vscode.window.showTextDocument(doc);
    vscode.window.showInformationMessage(`Exported audit report to ${outPath}`);
  });

  const generateCiCmd = vscode.commands.registerCommand("llmModelWatch.generateCiWorkflow", async () => {
    const root = getWorkspaceRoot();
    if (!root) {
      vscode.window.showInformationMessage("Open a workspace folder to generate a CI workflow.");
      return;
    }
    if (!(await ensureProActive(root))) return;
    const outPath = path.join(root, ".github", "workflows", "llm-model-watch.yml");
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, generateCiGuardWorkflowYaml(getSettings().maxDaysUntil), "utf8");
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(outPath));
    await vscode.window.showTextDocument(doc);
    vscode.window.showInformationMessage(`Created CI guard workflow at ${outPath}`);
  });

  function maybeNudgeUrgentFindings(findings) {
    if (nudgedThisSession || !Array.isArray(findings) || findings.length === 0) return;
    const root = getWorkspaceRoot();
    const saved = loadSavedLicense(root);
    if (saved && saved.active) return;
    const urgent = findings.filter((f) => typeof f.daysUntil === "number" && f.daysUntil <= 30);
    if (urgent.length === 0) return;
    nudgedThisSession = true;
    vscode.window
      .showWarningMessage(
        `LLM Model Watch: Found ${urgent.length} expired or <=30d sunsetting model reference(s) in this workspace.`,
        "Open Dashboard",
        "Pro Team Alerts ($15/mo)"
      )
      .then((choice) => {
        if (choice === "Open Dashboard") {
          vscode.commands.executeCommand("llmModelWatch.openDashboard");
        } else if (choice === "Pro Team Alerts ($15/mo)") {
          vscode.env.openExternal(vscode.Uri.parse(DEFAULT_CHECKOUT_URL));
        }
      });
  }

  const activateProCmd = vscode.commands.registerCommand("llmModelWatch.activatePro", async () => {
    const root = getWorkspaceRoot();
    if (!root) {
      vscode.window.showInformationMessage("Open a workspace folder to save your LLM Model Watch Pro license state.");
      return;
    }
    const key = await vscode.window.showInputBox({
      prompt: "Enter your Polar.sh LLM Model Watch Pro license key (LMW-*)",
      password: true,
      ignoreFocusOut: true
    });
    if (!key) return;
    const res = await validatePolarLicenseKey(key);
    if (res.valid) {
      saveLicenseState(root, { active: true, status: res.status, activatedAt: new Date().toISOString() });
      updateDashboard();
      vscode.window.showInformationMessage("LLM Model Watch Pro license activated!");
    } else {
      vscode.window.showErrorMessage(`License activation failed (${res.reason}).`);
    }
  });

  const hoverProvider = vscode.languages.registerHoverProvider({ scheme: "file" }, {
    provideHover(document, position) {
      if (!isSupportedDocument(document)) return null;
      const lineText = document.lineAt(position.line).text;
      const hits = scanText(lineText, matcherIndex);
      const hit = hits.find((h) => position.character >= h.startCol && position.character <= h.endCol);
      if (!hit) return null;
      const md = new vscode.MarkdownString();
      md.isTrusted = true;
      md.appendMarkdown(`**LLM Model Watch** (\`${hit.modelId}\`)\n\n`);
      md.appendMarkdown(`- **Provider**: ${hit.provider}\n`);
      md.appendMarkdown(`- **Sunset Date**: ${hit.deprecationDate || "Unknown"} (${typeof hit.daysUntil === "number" ? `${hit.daysUntil}d` : "scheduled"})\n`);
      if (hit.recommendedReplacement) {
        md.appendMarkdown(`- **Suggested Replacement**: \`${hit.recommendedReplacement}\`\n`);
      }
      md.appendMarkdown(`\n[Open Dashboard](command:llmModelWatch.openDashboard) · [Live Tracker](https://marketbrief247-pixel.github.io/llm-model-watch/) · [Pro Team Alerts ($15/mo)](https://buy.polar.sh/polar_cl_hiyYl2dHMwvxogZpW8ST7fxsvfcjI6dDbVj7g4Cr4b2)`);
      return new vscode.Hover(md);
    }
  });

  const codeActionProvider = vscode.languages.registerCodeActionsProvider({ scheme: "file" }, {
    provideCodeActions(document, range) {
      if (!isSupportedDocument(document)) return [];
      const lineText = document.lineAt(range.start.line).text;
      const hits = scanText(lineText, matcherIndex);
      const actions = [];
      for (const hit of hits) {
        const hitRange = new vscode.Range(range.start.line, hit.startCol, range.start.line, hit.endCol);
        if (!hitRange.intersection(range)) continue;

        if (hit.safeQuickFix && hit.recommendedReplacement) {
          const fix = new vscode.CodeAction(
            `Replace with '${hit.recommendedReplacement}'`,
            vscode.CodeActionKind.QuickFix
          );
          fix.edit = new vscode.WorkspaceEdit();
          fix.edit.replace(document.uri, hitRange, hit.recommendedReplacement);
          fix.isPreferred = true;
          actions.push(fix);
        }

        const openDash = new vscode.CodeAction("LLM Model Watch: Open Dashboard", vscode.CodeActionKind.QuickFix);
        openDash.command = { command: "llmModelWatch.openDashboard", title: "Open Dashboard" };
        actions.push(openDash);
      }
      return actions;
    }
  });

  let debounceTimer;
  const scheduleDocScan = (doc) => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      scanDocumentToDiagnostics(doc);
    }, 300);
  };

  vscode.workspace.textDocuments.forEach(scanDocumentToDiagnostics);
  const initialFindings = runWorkspaceScan();
  maybeNudgeUrgentFindings(initialFindings);

  if (getSettings().autoRefreshFeed) {
    refreshLiveCatalog().then((ok) => {
      if (ok) {
        vscode.workspace.textDocuments.forEach(scanDocumentToDiagnostics);
        maybeNudgeUrgentFindings(runWorkspaceScan());
      }
    });
  }

  context.subscriptions.push(
    diagnosticCollection,
    statusBarItem,
    openDashboardCmd,
    scanWorkspaceCmd,
    refreshCatalogCmd,
    activateProCmd,
    exportAuditCmd,
    generateCiCmd,
    hoverProvider,
    codeActionProvider,
    vscode.workspace.onDidOpenTextDocument(scanDocumentToDiagnostics),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      scanDocumentToDiagnostics(doc);
      runWorkspaceScan();
    }),
    vscode.workspace.onDidChangeTextDocument((e) => scheduleDocScan(e.document)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("llmModelWatch")) {
        rebuildMatchers();
        vscode.workspace.textDocuments.forEach(scanDocumentToDiagnostics);
        runWorkspaceScan();
      }
    })
  );
}

function deactivate() {}

module.exports = {
  activate,
  deactivate
};
