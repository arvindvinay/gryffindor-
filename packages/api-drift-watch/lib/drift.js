// API drift detection and repair. No DOM or network code, so it runs in the browser and in Node.
//
// 1. shape(json)          -> every path in a response and the value types seen there.
// 2. check(contract, json) -> which fields our code reads are missing or changed type,
//                             with a guess at what a missing field was renamed to.
// 3. planFixes(results, consumers) -> safe find-and-replace edits for renamed fields.
// 4. applyFixes(files, plan) -> the edited source files.
(function (root) {
  "use strict";

  var MAX_ITEMS = 200; // array items sampled per array

  function typeOf(v) {
    if (v === null) return "null";
    if (Array.isArray(v)) return "array";
    return typeof v; // number, string, boolean, object
  }

  function join(parent, key) { return parent === "" ? key : parent + "." + key; }

  function splitPath(path) {
    var i = path.lastIndexOf(".");
    if (i < 0) {
      // "data" -> parent "", "[]" -> parent "" (root items)
      return { parent: "", leaf: path };
    }
    return { parent: path.slice(0, i), leaf: path.slice(i + 1) };
  }

  // Map of path -> { types: {type: count}, seen: n }. Array items share the path "<array>[]".
  function shape(json) {
    var out = {};
    function note(path, v) {
      var s = out[path] || (out[path] = { types: {}, seen: 0 });
      var t = typeOf(v);
      s.types[t] = (s.types[t] || 0) + 1;
      s.seen++;
    }
    function walk(v, path) {
      note(path, v);
      if (Array.isArray(v)) {
        var n = Math.min(v.length, MAX_ITEMS);
        for (var i = 0; i < n; i++) walk(v[i], path + "[]");
      } else if (v && typeof v === "object") {
        Object.keys(v).forEach(function (k) { walk(v[k], join(path, k)); });
      }
    }
    walk(json, "");
    return out;
  }

  function parseSpec(spec) {
    var optional = spec.charAt(0) === "?";
    var types = (optional ? spec.slice(1) : spec).split("|").map(function (t) { return t.trim(); });
    return { optional: optional, types: types };
  }

  // Direct children of a path in a shape, e.g. children("current") -> ["time", "temperature_2m", ...].
  function children(sh, parent) {
    var keys = [];
    Object.keys(sh).forEach(function (p) {
      if (p === parent) return;
      var sp = splitPath(p);
      if (sp.parent === parent && sp.leaf !== "[]" && p.slice(-2) !== "[]") keys.push(sp.leaf);
    });
    return keys;
  }

  // Is any parent of this path an empty or absent array? Then we can't tell if the field still exists.
  function unverifiable(sh, path) {
    var parts = path.split("[]");
    if (parts.length < 2) return false;
    var arr = "";
    for (var i = 0; i < parts.length - 1; i++) {
      arr += parts[i];
      if (sh[arr] && !sh[arr + "[]"]) return true; // array exists but has no items
      arr += "[]";
    }
    return false;
  }

  function tokens(name) {
    return String(name)
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/([a-zA-Z])(\d)/g, "$1 $2")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
  }

  function levenshtein(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  // 0..1: how likely it is that field `b` is field `a` under a new name.
  function similarity(a, b) {
    a = String(a); b = String(b);
    if (a === b) return 1;
    var ta = tokens(a), tb = tokens(b);
    var inter = ta.filter(function (t) { return tb.indexOf(t) >= 0; }).length;
    var union = ta.length + tb.length - inter;
    var jaccard = union ? inter / union : 0;
    var la = a.toLowerCase(), lb = b.toLowerCase();
    var lev = 1 - levenshtein(la, lb) / Math.max(la.length, lb.length);
    var contains = (la.length >= 3 && lb.indexOf(la) >= 0) || (lb.length >= 3 && la.indexOf(lb) >= 0) ? 0.75 : 0;
    return Math.max(jaccard, lev, contains);
  }

  function liveTypes(entry) { return entry ? Object.keys(entry.types) : []; }

  function typesMatch(expected, live) {
    // Fine if any non-null live type is allowed. Only-null values are handled separately.
    var nonNull = live.filter(function (t) { return t !== "null"; });
    if (!nonNull.length) return true;
    return nonNull.some(function (t) { return expected.indexOf(t) >= 0; });
  }

  var THRESHOLD = 0.45;

  function suggestRename(sh, path, expected, usedLeaves, baseline) {
    var sp = splitPath(path);
    var cands = children(sh, sp.parent)
      .filter(function (k) { return usedLeaves.indexOf(k) < 0; })
      .filter(function (k) {
        var e = sh[join(sp.parent, k)];
        return typesMatch(expected, liveTypes(e)) && liveTypes(e).some(function (t) { return t !== "null"; });
      })
      .map(function (k) {
        var score = similarity(sp.leaf, k);
        // A key that wasn't there last time we looked is a much stronger rename candidate.
        var isNew = baseline ? !baseline[join(sp.parent, k)] : false;
        if (isNew) score = Math.min(1, score + 0.15);
        return { to: k, path: join(sp.parent, k), score: Math.round(score * 100) / 100, isNew: isNew };
      })
      .filter(function (c) { return c.score >= THRESHOLD; })
      .sort(function (a, b) { return b.score - a.score; });
    if (!cands.length) return null;
    var best = cands[0];
    best.ambiguous = cands.length > 1 && cands[1].score >= best.score - 0.05;
    best.alternatives = cands.slice(1, 3).map(function (c) { return c.to; });
    return best;
  }

  // Compare one API response with its contract.
  // baseline (optional): a previous shape() of the same API, to report new fields and rank renames.
  function check(contract, json, baseline) {
    var sh = shape(json);
    var res = { id: contract.id, name: contract.name, status: "ok", missing: [], typeChanged: [], warnings: [], added: [] };
    var paths = Object.keys(contract.fields);
    var usedLeaves = {};
    paths.forEach(function (p) {
      var sp = splitPath(p);
      (usedLeaves[sp.parent] || (usedLeaves[sp.parent] = [])).push(sp.leaf);
    });

    paths.forEach(function (path) {
      var spec = parseSpec(contract.fields[path]);
      var entry = sh[path];
      if (!entry) {
        if (unverifiable(sh, path)) {
          res.warnings.push({ path: path, message: "The list it belongs to is empty, so this field couldn't be checked." });
          return;
        }
        var parentLeaves = usedLeaves[splitPath(path).parent] || [];
        var m = { path: path, expected: spec.types.join("|"), optional: spec.optional,
          suggestion: suggestRename(sh, path, spec.types, parentLeaves, baseline) };
        if (spec.optional) res.warnings.push({ path: path, message: "Optional field is gone.", suggestion: m.suggestion });
        else res.missing.push(m);
        return;
      }
      var lt = liveTypes(entry);
      if (!typesMatch(spec.types, lt)) {
        res.typeChanged.push({ path: path, expected: spec.types.join("|"), actual: lt.join("|") });
      } else if (lt.length === 1 && lt[0] === "null" && spec.types.indexOf("null") < 0) {
        res.warnings.push({ path: path, message: "Field is present but always null right now." });
      }
    });

    if (baseline) {
      res.added = Object.keys(sh).filter(function (p) { return !baseline[p] && p.slice(-2) !== "[]"; });
    }

    if (res.missing.length || res.typeChanged.length) res.status = "broken";
    else if (res.warnings.length) res.status = "warn";
    res.shape = sh;
    return res;
  }

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function tokenRe(name) { return new RegExp("(^|[^A-Za-z0-9_$])" + escapeRe(name) + "(?![A-Za-z0-9_$])", "g"); }

  function countToken(text, name) { var m = text.match(tokenRe(name)); return m ? m.length : 0; }

  // Work out code edits for renamed fields.
  // results: check() output for each contract. contracts: the contract list.
  // files: { "apps/jobs/fit.js": "<source>" } for every file named in usedBy.
  // A rename is only applied automatically when it is safe: one clear candidate, and every field with
  // the old name that the same file reads (from any API) moved to the same new name. Otherwise it's
  // listed under `manual` with the reason.
  function planFixes(results, contracts, files) {
    var byId = {};
    contracts.forEach(function (c) { byId[c.id] = c; });
    var renames = {}; // "file|old" -> { file, from, to, apis: [], paths: [] }
    var manual = [];

    results.forEach(function (r) {
      var c = byId[r.id];
      if (!c) return;
      r.typeChanged.forEach(function (t) {
        manual.push({ api: r.name, path: t.path, reason: "Type changed from " + t.expected + " to " + t.actual + ". The code that reads it needs a person to update it." });
      });
      r.missing.forEach(function (m) {
        var s = m.suggestion;
        if (!s) { manual.push({ api: r.name, path: m.path, reason: "Field is gone and nothing similar replaced it." }); return; }
        if (s.ambiguous) {
          manual.push({ api: r.name, path: m.path, reason: "Could be renamed to " + [s.to].concat(s.alternatives).join(" or ") + "; too close to call." });
          return;
        }
        var from = splitPath(m.path).leaf;
        c.usedBy.forEach(function (file) {
          var key = file + "|" + from;
          var rn = renames[key] || (renames[key] = { file: file, from: from, to: s.to, apis: [], paths: [], conflict: null });
          if (rn.to !== s.to) rn.conflict = "Different APIs renamed it to " + rn.to + " and " + s.to + ".";
          if (rn.apis.indexOf(r.name) < 0) rn.apis.push(r.name);
          rn.paths.push(r.id + ":" + m.path);
        });
      });
    });

    var fixes = [];
    Object.keys(renames).forEach(function (key) {
      var rn = renames[key];
      // Every field with this name that this file reads, from any API, must be part of the rename.
      var readers = [];
      contracts.forEach(function (c) {
        if (c.usedBy.indexOf(rn.file) < 0) return;
        Object.keys(c.fields).forEach(function (p) { if (splitPath(p).leaf === rn.from) readers.push(c.id + ":" + p); });
      });
      var stillUsed = readers.filter(function (p) { return rn.paths.indexOf(p) < 0; });
      var reason = rn.conflict;
      if (!reason && stillUsed.length) reason = "\"" + rn.from + "\" is also read from " + stillUsed.join(", ") + ", which didn't change, so a find-and-replace isn't safe.";
      var text = files[rn.file];
      var n = text == null ? 0 : countToken(text, rn.from);
      if (!reason && text == null) reason = "Couldn't read " + rn.file + ".";
      if (!reason && !n) reason = "\"" + rn.from + "\" doesn't appear in " + rn.file + ".";
      if (!reason && countToken(text, rn.to)) reason = "\"" + rn.to + "\" already appears in " + rn.file + "; renaming could mix them up.";
      if (reason) {
        manual.push({ api: rn.apis.join(", "), path: rn.paths.join(", "), reason: reason + " Likely new name: " + rn.to + "." });
      } else {
        fixes.push({ file: rn.file, from: rn.from, to: rn.to, occurrences: n, apis: rn.apis });
      }
    });
    return { fixes: fixes, manual: manual };
  }

  function applyFixes(files, plan) {
    var out = {};
    Object.keys(files).forEach(function (f) { out[f] = files[f]; });
    plan.fixes.forEach(function (fx) {
      out[fx.file] = out[fx.file].replace(tokenRe(fx.from), function (_, pre) { return pre + fx.to; });
    });
    return out;
  }

  // Lines that differ between two versions with the same line count (renames never add lines).
  function changedLines(before, after) {
    var a = before.split("\n"), b = after.split("\n"), out = [];
    for (var i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) out.push({ line: i + 1, before: a[i] || "", after: b[i] || "" });
    }
    return out;
  }

  // Compact shape for saving as a baseline: path -> sorted type list.
  function snapshot(sh) {
    var out = {};
    Object.keys(sh).sort().forEach(function (p) { out[p] = Object.keys(sh[p].types).sort(); });
    return out;
  }

  var api = {
    shape: shape, check: check, planFixes: planFixes, applyFixes: applyFixes,
    changedLines: changedLines, snapshot: snapshot, similarity: similarity, typeOf: typeOf
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Drift = api;
})(this);
