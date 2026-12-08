#!/usr/bin/env node
// Runs API Drift Watch (packages/api-drift-watch) on this repo's own apps.
// Takes the same options as the package: see `node tools/api-watch.js --help`.
"use strict";

const path = require("node:path");
const { main } = require("../packages/api-drift-watch/cli.js");

const ROOT = path.resolve(__dirname, "..");
const CONTRACTS_FILE = path.join(ROOT, "apps/api-watch/contracts.js");
const BASELINE_FILE = path.join(ROOT, "apps/api-watch/baseline.json");

main(["--root", ROOT, "--contracts", CONTRACTS_FILE, "--baseline", BASELINE_FILE, ...process.argv.slice(2)]);
