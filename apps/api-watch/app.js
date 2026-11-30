(function () {
  "use strict";

  var CONTRACTS = window.API_CONTRACTS;
  var $ = function (id) { return document.getElementById(id); };
  var ROOT = "../../"; // contract file paths are relative to the repository root

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function getJSON(url) {
    var ctl = new AbortController();
    var t = setTimeout(function () { ctl.abort(); }, 20000);
    return fetch(url, { signal: ctl.signal }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }, function (e) { clearTimeout(t); throw e.name === "AbortError" ? new Error("timed out") : e; });
  }

  function rename(obj, from, to) {
    if (obj && typeof obj === "object" && from in obj) { obj[to] = obj[from]; delete obj[from]; }
  }

  // The same changes as tests/fixtures/api-watch/drifted, applied to live data.
  var SIMULATE = {
    "open-meteo-forecast": function (d) { rename(d.current, "wind_speed_10m", "wind_speed_10m_kmh"); },
    "remoteok": function (d) { (Array.isArray(d) ? d : []).forEach(function (j) { rename(j, "position", "position_title"); }); },
    "arbeitnow": function (d) { ((d && d.data) || []).forEach(function (j) { rename(j, "url", "job_url"); }); },
    "usgs-earthquakes": function (d) {
      ((d && d.features) || []).forEach(function (f) {
        if (f.properties && typeof f.properties.time === "number") f.properties.time = new Date(f.properties.time).toISOString();
      });
    }
  };

  var sourceCache = {};
  function loadSources() {
    var files = {};
    CONTRACTS.forEach(function (c) { c.usedBy.forEach(function (f) { files[f] = true; }); });
    return Promise.all(Object.keys(files).map(function (f) {
      if (f in sourceCache) return null;
      return fetch(ROOT + f).then(function (r) { return r.ok ? r.text() : null; }, function () { return null; })
        .then(function (t) { sourceCache[f] = t; });
    })).then(function () { return sourceCache; });
  }

  var LABEL = { ok: "Matches", warn: "Warning", broken: "Breaks our code", unreachable: "Unreachable" };

  function renderApi(c, r) {
    var items = [];
    r.missing.forEach(function (m) {
      var s = m.suggestion;
      items.push("❌ <code>" + esc(m.path) + "</code> is gone." +
        (s ? " Probably renamed to <code>" + esc(s.to) + "</code> (" + Math.round(s.score * 100) + "% match)." : " Nothing similar replaced it."));
    });
    r.typeChanged.forEach(function (t) {
      items.push("❌ <code>" + esc(t.path) + "</code> was " + esc(t.expected) + ", now " + esc(t.actual) + ".");
    });
    r.warnings.forEach(function (w) { items.push("⚠️ <code>" + esc(w.path) + "</code>: " + esc(w.message)); });
    if (r.error) items.push("🔌 Couldn't reach it: " + esc(r.error) + ". That's an outage or a blocked request, not a change.");

    var fields = Object.keys(c.fields).map(function (p) {
      return "<span><code>" + esc(p || "(root)") + "</code> " + esc(c.fields[p]) + "</span>";
    }).join("");

    return '<section class="card api ' + r.status + '">' +
      '<div class="api-head"><h3>' + esc(c.name) + '</h3><span class="badge">' + esc(LABEL[r.status]) + "</span></div>" +
      '<p class="small muted" style="margin:4px 0 0">Used by ' + c.usedBy.map(function (f) { return "<code>" + esc(f) + "</code>"; }).join(", ") +
      ' · <a href="' + esc(c.docs) + '" target="_blank" rel="noopener">docs</a></p>' +
      (items.length ? '<ul class="issues small">' + items.map(function (i) { return "<li>" + i + "</li>"; }).join("") + "</ul>" : "") +
      "<details><summary>" + Object.keys(c.fields).length + " fields our code reads</summary><div class=\"fields\">" + fields + "</div></details>" +
      "</section>";
  }

  function renderFixes(plan, files) {
    var out = Drift.applyFixes(files, plan);
    var html = "";
    if (plan.fixes.length) {
      html += '<p class="small">These are safe to apply automatically. The daily check opens a pull request with them.</p>';
      plan.fixes.forEach(function (f) {
        var lines = Drift.changedLines(files[f.file], out[f.file]);
        html += "<h3><code>" + esc(f.file) + "</code>: <code>" + esc(f.from) + "</code> → <code>" + esc(f.to) + "</code></h3>" +
          '<div class="diff">' + lines.map(function (l) {
            return '<span class="del">- ' + l.line + ": " + esc(l.before.trim()) + '</span>\n<span class="add">+ ' + l.line + ": " + esc(l.after.trim()) + "</span>";
          }).join("\n") + "</div>";
      });
    }
    if (plan.manual.length) {
      html += "<h3 style=\"margin-top:16px\">Needs a person</h3><ul class=\"issues small\">" + plan.manual.map(function (m) {
        return "<li><strong>" + esc(m.api) + "</strong> <code>" + esc(m.path) + "</code>: " + esc(m.reason) + "</li>";
      }).join("") + "</ul>";
    }
    $("fixes-body").innerHTML = html;
    $("fixes").hidden = !html;
  }

  var running = false;
  function run() {
    if (running) return;
    running = true;
    $("run").disabled = true;
    $("summary").textContent = "Checking " + CONTRACTS.length + " APIs…";
    var simulate = $("simulate").checked;

    Promise.all(CONTRACTS.map(function (c) {
      return getJSON(c.url).then(function (json) {
        if (simulate && SIMULATE[c.id]) SIMULATE[c.id](json);
        return Drift.check(c, json);
      }, function (e) {
        return { id: c.id, name: c.name, status: "unreachable", error: e.message, missing: [], typeChanged: [], warnings: [], added: [] };
      });
    })).then(function (results) {
      $("apis").innerHTML = CONTRACTS.map(function (c, i) { return renderApi(c, results[i]); }).join("");
      var n = function (s) { return results.filter(function (r) { return r.status === s; }).length; };
      var broken = n("broken"), down = n("unreachable");
      $("summary").textContent = broken
        ? "❌ " + broken + " of " + results.length + " APIs changed in a way that breaks our code"
        : "✅ All " + (results.length - down) + " reachable APIs match what our code reads" + (down ? " (" + down + " unreachable)" : "");
      $("when").textContent = (simulate ? "Simulated changes · " : "Live check · ") + new Date().toLocaleString();
      return loadSources().then(function (files) {
        renderFixes(Drift.planFixes(results.filter(function (r) { return r.status !== "unreachable"; }), CONTRACTS, files), files);
      });
    }).catch(function (e) {
      $("summary").textContent = "Something went wrong: " + e.message;
    }).then(function () {
      running = false;
      $("run").disabled = false;
    });
  }

  $("run").addEventListener("click", run);
  $("simulate").addEventListener("change", run);
  run();
})();
