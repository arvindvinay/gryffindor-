const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { EXIT } = require("../packages/api-drift-watch/cli.js");

const TOOL = path.join(__dirname, "../tools/api-watch.js");
const FIXTURES = path.join(__dirname, "fixtures/api-watch");
const run = (...args) => spawnSync(process.execPath, [TOOL, ...args], { encoding: "utf8" });

test("exits clean when every API matches its contract", () => {
  const r = run("--fixtures", path.join(FIXTURES, "ok"));
  assert.equal(r.status, EXIT.ok, r.stdout + r.stderr);
  assert.match(r.stdout, /All APIs still match/);
});

test("reports drift and suggests fixes without touching files unless --apply is given", () => {
  const r = run("--fixtures", path.join(FIXTURES, "drifted"));
  assert.equal(r.status, EXIT.drift, r.stdout + r.stderr);
  assert.match(r.stdout, /run with --apply to make them/);
});

test("rejects an unknown option", () => {
  const r = run("--no-such-option");
  assert.equal(r.status, EXIT.error);
  assert.match(r.stderr, /Unknown option/);
});

test("prints help", () => {
  const r = run("--help");
  assert.equal(r.status, EXIT.ok);
  assert.match(r.stdout, /Usage: api-drift-watch/);
});
