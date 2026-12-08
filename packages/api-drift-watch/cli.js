#!/usr/bin/env node
// Checks every outside API your code uses against the fields it reads, and repairs renamed fields.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const Drift = require("./lib/drift.js");

const DEFAULT_CONTRACTS = "api-contracts.js";
const DEFAULT_BASELINE = "api-baseline.json";
const FETCH_TIMEOUT_MS = 20000;
const USER_AGENT = "api-drift-watch";
const MAX_NEW_FIELDS_SHOWN = 15;
const EXIT = { ok: 0, drift: 1, error: 2 };
const ICONS = { ok: "✅", warn: "⚠️", broken: "❌", unreachable: "🔌" };

const USAGE = `Usage: api-drift-watch [options]

  --contracts FILE     contract list to check (default: ${DEFAULT_CONTRACTS})
  --root DIR           folder the contracts' "usedBy" paths are relative to (default: current folder)
  --baseline FILE      saved response shapes, used to report new fields (default: ${DEFAULT_BASELINE})
  --apply              rewrite source files for safe renames
  --fixtures DIR       read DIR/<api-id>.json instead of calling the APIs
  --report FILE        also write the Markdown report to FILE
  --update-baseline    save today's response shapes as the new baseline
  -h, --help           show this help

Exit code: ${EXIT.ok} when every API matches, ${EXIT.drift} when a field your code needs is gone or changed type.
An API that can't be reached is reported but doesn't fail the run (that's an outage, not drift).
`;

function parseArgs(argv) {
  const o = { contracts: DEFAULT_CONTRACTS, root: process.cwd(), baseline: DEFAULT_BASELINE, apply: false, fixtures: null, report: null, updateBaseline: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (a === "--update-baseline") o.updateBaseline = true;
    else if (a === "--contracts") o.contracts = argv[++i];
    else if (a === "--root") o.root = argv[++i];
    else if (a === "--baseline") o.baseline = argv[++i];
    else if (a === "--fixtures") o.fixtures = argv[++i];
    else if (a === "--report") o.report = argv[++i];
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error("Unknown option " + a);
  }
  return o;
}

async function load(contract, fixtures) {
  if (fixtures) {
    const f = path.resolve(fixtures, contract.id + ".json");
    if (!fs.existsSync(f)) throw new Error("no fixture " + f);
    return JSON.parse(fs.readFileSync(f, "utf8"));
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    const r = await fetch(contract.url, { signal: ctl.signal, headers: { "User-Agent": USER_AGENT, "Accept": "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

function report(results, plan, applied) {
  const L = [];
  const broken = results.filter((r) => r.status === "broken").length;
  L.push("# API Drift Watch report", "");
  L.push(broken ? `**${broken} API(s) changed in a way that breaks the code.**` : "**All APIs still match what the code reads.**", "");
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
    L.push(`| ${r.name} | ${ICONS[r.status] || "?"} ${r.status} | ${d} |`);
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
    if (r.added.length) L.push(`- 🆕 New fields you could use: ${r.added.slice(0, MAX_NEW_FIELDS_SHOWN).map((a) => "`" + a + "`").join(", ")}${r.added.length > MAX_NEW_FIELDS_SHOWN ? " …" : ""}`);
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

// Keeps the contract file in step with the code: points it at the new field names.
// Matches field keys ("current.x") and request field lists ("current=x,y").
function renameInContracts(src, fixes) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return fixes.reduce((out, f) => out.replace(new RegExp("([.=,])" + esc(f.from) + "(?=[\"&,])", "g"), "$1" + f.to), src);
}

async function run(opt) {
  const contractsFile = path.resolve(opt.contracts);
  const baselineFile = path.resolve(opt.baseline);
  const root = path.resolve(opt.root);
  if (!fs.existsSync(contractsFile)) throw new Error("No contract file at " + contractsFile + " (set one with --contracts)");
  const contracts = require(contractsFile);
  const baseline = fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, "utf8")) : {};

  const results = await Promise.all(contracts.map(async (c) => {
    try {
      return Drift.check(c, await load(c, opt.fixtures), baseline[c.id]);
    } catch (e) {
      return { id: c.id, name: c.name, status: "unreachable", error: e.message, missing: [], typeChanged: [], warnings: [], added: [] };
    }
  }));

  const files = {};
  contracts.forEach((c) => c.usedBy.forEach((f) => {
    const p = path.join(root, f);
    if (!(f in files)) files[f] = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
  }));
  const plan = Drift.planFixes(results.filter((r) => r.status !== "unreachable"), contracts, files);

  if (opt.apply && plan.fixes.length) {
    const out = Drift.applyFixes(files, plan);
    Object.keys(out).forEach((f) => { if (out[f] !== files[f]) fs.writeFileSync(path.join(root, f), out[f]); });
    fs.writeFileSync(contractsFile, renameInContracts(fs.readFileSync(contractsFile, "utf8"), plan.fixes));
  }

  if (opt.updateBaseline) {
    const next = Object.assign({}, baseline);
    results.forEach((r) => { if (r.shape) next[r.id] = Drift.snapshot(r.shape); });
    fs.writeFileSync(baselineFile, JSON.stringify(next, null, 1) + "\n");
  }

  const md = report(results, plan, opt.apply);
  if (opt.report) fs.writeFileSync(opt.report, md);
  process.stdout.write(md);
  return results.some((r) => r.status === "broken") ? EXIT.drift : EXIT.ok;
}

async function main(argv) {
  try {
    const opt = parseArgs(argv);
    if (opt.help) { process.stdout.write(USAGE); return; }
    process.exitCode = await run(opt);
  } catch (e) {
    console.error(e.message);
    process.exitCode = EXIT.error;
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { main, run, parseArgs, EXIT };
