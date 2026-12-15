#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATUS_PATH = path.resolve(__dirname, "..", "docs", "models-status.json");

const SCAN_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".json", ".yaml", ".yml"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "site", "docs", "data"]);

function collectFiles(rootDir, files = []) {
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, files);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SCAN_EXTENSIONS.has(ext) || entry.name === ".env.example") {
        files.push(full);
      }
    }
  }
  return files;
}

/**
 * Scan source/config files under targetDir for references to deprecated or expiring LLM model IDs.
 */
export function scanDirectory(targetDir, statusData) {
  const deprecations = Array.isArray(statusData?.deprecations) ? statusData.deprecations : [];
  const targets = [];
  const seenIds = new Set();

  for (const d of deprecations) {
    const id = String(d.bareModelId || d.modelId || "").trim();
    if (!id || id.length < 6 || seenIds.has(id)) continue;
    seenIds.add(id);
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    targets.push({
      id,
      deprecationDate: d.deprecationDate,
      daysUntil: d.daysUntil,
      recommendedReplacement: d.recommendedReplacement || null,
      regex: new RegExp(`["'\`]${escaped}["'\`]`)
    });
  }

  const files = collectFiles(targetDir);
  const findings = [];
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      for (const t of targets) {
        if (t.regex.test(line)) {
          findings.push({
            file: path.relative(targetDir, file),
            line: i + 1,
            modelId: t.id,
            deprecationDate: t.deprecationDate,
            daysUntil: t.daysUntil,
            recommendedReplacement: t.recommendedReplacement
          });
        }
      }
    }
  }

  return { scannedFiles: files.length, findings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const targetDir = path.resolve(process.argv[2] || ".");
  if (!fs.existsSync(DEFAULT_STATUS_PATH)) {
    console.error("models-status.json not found. Run poll and build-site first.");
    process.exit(1);
  }
  const statusData = JSON.parse(fs.readFileSync(DEFAULT_STATUS_PATH, "utf8"));
  const result = scanDirectory(targetDir, statusData);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.findings.length > 0 ? 1 : 0);
}
