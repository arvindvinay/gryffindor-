#!/usr/bin/env node
// Checks every outside API our apps use against the fields our code reads, and repairs renamed fields.
//
//   node tools/api-watch.js                       check the live APIs, print a report
//   node tools/api-watch.js --apply               also rewrite source files for safe renames
//   node tools/api-watch.js --fixtures DIR        read DIR/<api-id>.json instead of calling the APIs
//   node tools/api-watch.js --report FILE         write the Markdown report to FILE
//   node tools/api-watch.js --update-baseline     save today's response shapes as the new baseline
//
// Exit code: 0 when every API matches, 1 when a field our code needs is gone or changed type.
// An API that can't be reached is reported but doesn't fail the run (that's an outage, not drift).
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const Drift = require("../apps/api-watch/drift.js");
const CONTRACTS = require("../apps/api-watch/contracts.js");

const ROOT = path.resolve(__dirname, "..");
const BASELINE_FILE = path.join(ROOT, "apps/api-watch/baseline.json");

function parseArgs(argv) {
  const o = { apply: false, fixtures: null, report: null, updateBaseline: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (a === "--update-baseline") o.updateBaseline = true;
    else if (a === "--fixtures") o.fixtures = argv[++i];
    else if (a === "--report") o.report = argv[++i];
    else if (a === "--help" || a === "-h") { console.log(fs.readFileSync(__filename, "utf8").split("\n").slice(1, 11).join("\n")); process.exit(0); }
    else throw new Error("Unknown option " + a);
  }
  return o;
}

async function load(contract, fixtures) {
  if (fixtures) {
    const f = path.resolve(fixtures, contract.id + ".json");
    if (!fs.existsSync(f)) throw new Error("no fixture " + path.relative(ROOT, f));
    return JSON.parse(fs.readFileSync(f, "utf8"));
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(contract.url, { signal: ctl.signal, headers: { "User-Agent": "api-drift-watch (+github actions)", "Accept": "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

function icon(status) { return { ok: "✅", warn: "⚠️", broken: "❌", unreachable: "🔌" }[status] || "?"; }

function report(results, plan, applied) {
  const L = [];
  const broken = results.filter((r) => r.status === "broken").length;
  L.push("# API Drift Watch report", "");
  L.push(broken ? `**${broken} API(s) changed in a way that breaks our code.**` : "**All APIs still match what our code reads.**", "");
  L.push("| API | Status | Details |", "|---|---|---|");
  results.forEach((r) => {
    let d = "";
    if (r.status === "unreachable") d = "Couldn't reach it: " + r.error;
    else {
      const parts = [];
      if (r.missing.length) parts.push(r.missing.length + " missing");
      if (r.typeChanged.length) parts.push(r.typeChanged.length + " type changed");
      if (r.warnings.length) parts.push(r.warnings.length + " warning(s)");
      if (r.added.length) parts.push(r.added.length + " new field(s)");
      d = parts.join(", ") || "Matches";
    }
    L.push(`| ${r.name} | ${icon(r.status)} ${r.status} | ${d} |`);
  });

  results.forEach((r) => {
    if (r.status === "ok" || r.status === "unreachable") return;
    L.push("", "## " + r.name);
    r.missing.forEach((m) => {
      const s = m.suggestion;
      L.push(`- ❌ \`${m.path}\` (${m.expected}) is gone.` + (s ? ` Probably renamed to \`${s.to}\` (match ${Math.round(s.score * 100)}%${s.isNew ? ", new field" : ""}).` : ""));
    });
    r.typeChanged.forEach((t) => L.push(`- ❌ \`${t.path}\` was ${t.expected}, now ${t.actual}.`));
    r.warnings.forEach((w) => L.push(`- ⚠️ \`${w.path}\`: ${w.message}` + (w.suggestion ? ` Maybe now \`${w.suggestion.to}\`.` : "")));
    if (r.added.length) L.push(`- 🆕 New fields you could use: ${r.added.slice(0, 15).map((a) => "`" + a + "`").join(", ")}${r.added.length > 15 ? " …" : ""}`);
  });

  if (plan.fixes.length) {
    L.push("", "## Automatic fixes" + (applied ? " (applied)" : " (run with --apply to make them)"));
    plan.fixes.forEach((f) => L.push(`- \`${f.file}\`: \`${f.from}\` → \`${f.to}\` (${f.occurrences} place(s), ${f.apis.join(", ")})`));
  }
  if (plan.manual.length) {
    L.push("", "## Needs a person");
    plan.manual.forEach((m) => L.push(`- **${m.api}** \`${m.path}\`: ${m.reason}`));
  }
  return L.join("\n") + "\n";
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  const baseline = fs.existsSync(BASELINE_FILE) ? JSON.parse(fs.readFileSync(BASELINE_FILE, "utf8")) : {};

  const results = await Promise.all(CONTRACTS.map(async (c) => {
    try {
      const json = await load(c, opt.fixtures);
      return Drift.check(c, json, baseline[c.id]);
    } catch (e) {
      return { id: c.id, name: c.name, status: "unreachable", error: e.message, missing: [], typeChanged: [], warnings: [], added: [] };
    }
  }));

  const files = {};
  CONTRACTS.forEach((c) => c.usedBy.forEach((f) => {
    const p = path.join(ROOT, f);
    if (!(f in files)) files[f] = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
  }));
  const plan = Drift.planFixes(results.filter((r) => r.status !== "unreachable"), CONTRACTS, files);

  if (opt.apply && plan.fixes.length) {
    const out = Drift.applyFixes(files, plan);
    Object.keys(out).forEach((f) => { if (out[f] !== files[f]) fs.writeFileSync(path.join(ROOT, f), out[f]); });
    // Keep the contract in step with the code: point it at the new field names.
    let src = fs.readFileSync(path.join(ROOT, "apps/api-watch/contracts.js"), "utf8");
    // Matches field keys ("current.x") and request field lists ("current=x,y").
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    plan.fixes.forEach((f) => { src = src.replace(new RegExp("([.=,])" + esc(f.from) + "(?=[\"&,])", "g"), "$1" + f.to); });
    fs.writeFileSync(path.join(ROOT, "apps/api-watch/contracts.js"), src);
  }

  if (opt.updateBaseline) {
    const next = Object.assign({}, baseline);
    results.forEach((r) => { if (r.shape) next[r.id] = Drift.snapshot(r.shape); });
    fs.writeFileSync(BASELINE_FILE, JSON.stringify(next, null, 1) + "\n");
  }

  const md = report(results, plan, opt.apply);
  if (opt.report) fs.writeFileSync(opt.report, md);
  process.stdout.write(md);
  process.exitCode = results.some((r) => r.status === "broken") ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exit(2); });
