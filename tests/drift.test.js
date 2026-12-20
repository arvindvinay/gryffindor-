const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Drift = require("../packages/api-drift-watch/lib/drift.js");
const CONTRACTS = require("../apps/api-watch/contracts.js");

const ROOT = path.join(__dirname, "..");
const fixture = (set, id) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/api-watch", set, id + ".json"), "utf8"));
const runAll = (set) => CONTRACTS.map((c) => Drift.check(c, fixture(set, c.id)));
const sources = () => {
  const f = {};
  CONTRACTS.forEach((c) => c.usedBy.forEach((u) => { f[u] = fs.readFileSync(path.join(ROOT, u), "utf8"); }));
  return f;
};

test("every API in the contract list matches a healthy response", () => {
  for (const r of runAll("ok")) assert.equal(r.status, "ok", r.name + ": " + JSON.stringify(r.missing.concat(r.typeChanged)));
});

test("contracts cover every API URL the apps call", () => {
  const hosts = new Set(CONTRACTS.map((c) => new URL(c.url).hostname));
  for (const file of ["apps/climate/app.js", "apps/jobs/app.js"]) {
    const src = fs.readFileSync(path.join(ROOT, file), "utf8");
    for (const m of src.matchAll(/https:\/\/([a-z0-9.-]+)\//g)) assert.ok(hosts.has(m[1]), file + " calls " + m[1] + " with no contract");
  }
});

test("shape records nested paths, array items and types", () => {
  const sh = Drift.shape({ a: { b: 1 }, list: [{ x: "s" }, { x: null }], nums: [1, 2] });
  assert.deepEqual(Object.keys(sh["a.b"].types), ["number"]);
  assert.deepEqual(Object.keys(sh["list[].x"].types).sort(), ["null", "string"]);
  assert.ok(sh["nums[]"]);
});

test("a field present in only some array items still counts (Remote OK's legal notice)", () => {
  const c = CONTRACTS.find((x) => x.id === "remoteok");
  assert.equal(Drift.check(c, fixture("ok", "remoteok")).status, "ok");
});

test("an empty list is a warning, not a break", () => {
  const c = CONTRACTS.find((x) => x.id === "usgs-earthquakes");
  const r = Drift.check(c, { type: "FeatureCollection", features: [] });
  assert.equal(r.status, "warn");
  assert.equal(r.missing.length, 0);
});

test("detects renames and type changes", () => {
  const byId = Object.fromEntries(runAll("drifted").map((r) => [r.id, r]));
  assert.equal(byId["open-meteo-forecast"].missing[0].suggestion.to, "wind_speed_10m_kmh");
  assert.equal(byId["remoteok"].missing[0].suggestion.to, "position_title");
  assert.equal(byId["arbeitnow"].missing[0].suggestion.to, "job_url");
  assert.equal(byId["usgs-earthquakes"].typeChanged[0].actual, "string");
  assert.equal(byId["open-meteo-air"].status, "ok");
});

test("only safe renames are fixed automatically", () => {
  const plan = Drift.planFixes(runAll("drifted"), CONTRACTS, sources());
  const fixes = plan.fixes.map((f) => f.file + ":" + f.from + ">" + f.to).sort();
  assert.deepEqual(fixes, ["apps/climate/app.js:wind_speed_10m>wind_speed_10m_kmh", "apps/jobs/fit.js:position>position_title"]);
  // "url" is shared with Remote OK in fit.js, so it must not be find-and-replaced.
  assert.ok(plan.manual.some((m) => /url/.test(m.path) && /isn't safe/.test(m.reason)));
  assert.ok(plan.manual.some((m) => /Type changed/.test(m.reason)));
});

test("applied fixes make the job app read the renamed API again", () => {
  const files = sources();
  const plan = Drift.planFixes(runAll("drifted"), CONTRACTS, files);
  const out = Drift.applyFixes(files, plan);
  const mod = { exports: {} };
  new Function("module", "exports", out["apps/jobs/fit.js"])(mod, mod.exports);
  const jobs = mod.exports.fromRemoteOK(fixture("drifted", "remoteok"));
  assert.deepEqual(jobs.map((j) => j.title), ["Senior Node.js Engineer", "Product Designer"]);
  // Renames edit whole identifiers only and never change the line count.
  const changed = Drift.changedLines(files["apps/climate/app.js"], out["apps/climate/app.js"]);
  assert.equal(changed.length, 2);
  assert.ok(changed.every((l) => l.after.includes("wind_speed_10m_kmh")));
});

test("an ambiguous rename is left for a person", () => {
  const c = { id: "t", name: "T", url: "https://x.test/", usedBy: ["f.js"], fields: { "item.price": "number" } };
  const r = Drift.check(c, { item: { price_usd: 1, price_eur: 2 } });
  assert.ok(r.missing[0].suggestion.ambiguous);
  const plan = Drift.planFixes([r], [c], { "f.js": "x.price" });
  assert.equal(plan.fixes.length, 0);
  assert.match(plan.manual[0].reason, /too close to call/);
});

test("a baseline reports new fields and favours them as rename targets", () => {
  const c = { id: "t", name: "T", url: "https://x.test/", usedBy: [], fields: { "a.speed": "number" } };
  const before = Drift.snapshot(Drift.shape({ a: { speed: 1, spare: 2 } }));
  const r = Drift.check(c, { a: { spare: 2, speed_kmh: 1 } }, before);
  assert.equal(r.missing[0].suggestion.to, "speed_kmh");
  assert.ok(r.missing[0].suggestion.isNew);
  assert.deepEqual(r.added, ["a.speed_kmh"]);
});
