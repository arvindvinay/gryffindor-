/*
 * OmniRoute client shared by SafeAir Daily and Job Radar.
 *
 * OmniRoute (https://github.com/cheaper-inference/OmniRoute) is an AI router with an
 * OpenAI-compatible API. Each person points the apps at their OWN OmniRoute server in
 * the app's settings; the URL, key and model are kept only in that browser
 * (localStorage). With nothing set, the AI features stay hidden and the apps work as before.
 *
 * Pure helpers (URL handling, SSE parsing, prompt building) have no DOM code so they
 * can be unit-tested in Node. Only bindSettings() touches the page.
 */
(function (root) {
  "use strict";

  var STORE_KEY = "omniroute.v1";
  var DEFAULT_URL = "http://localhost:20128/v1";
  var listeners = [];

  /* ---------------- config ---------------- */

  // Accepts "localhost:20128", "http://host:20128/", "https://x/v1/" … and returns ".../v1".
  function normalizeBaseUrl(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s) return "";
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = "http://" + s;
    var url;
    try { url = new URL(s); } catch (e) { return ""; }
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    var path = url.pathname.replace(/\/+$/, "");
    if (!/\/v1$/.test(path)) path += "/v1";
    return url.origin + path;
  }

  function storage() {
    try { return root.localStorage || null; } catch (e) { return null; }
  }

  function loadConfig() {
    try {
      var s = storage();
      var d = s && JSON.parse(s.getItem(STORE_KEY) || "null");
      if (d && typeof d === "object") return { baseUrl: d.baseUrl || "", apiKey: d.apiKey || "", model: d.model || "" };
    } catch (e) { /* storage unavailable */ }
    return { baseUrl: "", apiKey: "", model: "" };
  }

  function saveConfig(cfg) {
    var clean = { baseUrl: normalizeBaseUrl(cfg.baseUrl), apiKey: String(cfg.apiKey || "").trim(), model: String(cfg.model || "").trim() };
    try { var s = storage(); if (s) s.setItem(STORE_KEY, JSON.stringify(clean)); } catch (e) { /* ignore */ }
    listeners.forEach(function (fn) { try { fn(clean); } catch (e) { /* ignore */ } });
    return clean;
  }

  function clearConfig() {
    try { var s = storage(); if (s) s.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
    var empty = { baseUrl: "", apiKey: "", model: "" };
    listeners.forEach(function (fn) { try { fn(empty); } catch (e) { /* ignore */ } });
    return empty;
  }

  function isConfigured(cfg) { return !!(cfg && normalizeBaseUrl(cfg.baseUrl) && cfg.model); }

  function onChange(fn) { listeners.push(fn); }

  /* ---------------- HTTP ---------------- */

  function headers(cfg) {
    var h = { "Content-Type": "application/json" };
    if (cfg.apiKey) h.Authorization = "Bearer " + cfg.apiKey;
    return h;
  }

  function friendlyError(status, body) {
    var detail = "", meta = {};
    try {
      var j = JSON.parse(body);
      detail = (j.error && (j.error.message || j.error)) || j.message || "";
      meta = (j.error && j.error.metadata) || {};
    } catch (e) { detail = String(body || "").slice(0, 200); }
    if (typeof detail !== "string") detail = JSON.stringify(detail);
    if (status === 401 || status === 403) return "The AI service refused the API key (" + status + "). Check the key in settings.";
    if (status === 402) return "This model needs credit on your account (402). Pick a free model (ending in :free) or add credit.";
    if (status === 404) return "The AI service couldn't find that model or endpoint (404). Check the URL ends in /v1 and the model name." + (detail ? " " + detail : "");
    if (status === 429) {
      var raw = String(meta.raw || "") + " " + String(meta.limit_source || "");
      if (/upstream|shared/i.test(raw) || /provider/i.test(detail)) {
        return "This free model is busy for everyone right now (429), not just you. Try again in a few minutes, or pick a different model in settings.";
      }
      return "You've hit the AI service's request limit (429). Wait a while, try another model, or add credit to raise the limit.";
    }
    return "AI service error " + status + (detail ? ": " + detail : ".");
  }

  function networkError(cfg) {
    var base = normalizeBaseUrl(cfg.baseUrl);
    var origin = (root.location && root.location.origin) || "this site";
    if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base)) {
      return new Error("Couldn't reach OmniRoute at " + base + ". Make sure it's running and allows this site: " +
        "start it with CORS_ALLOWED_ORIGINS=" + origin + ".");
    }
    return new Error("Couldn't reach the AI service at " + base + ". Check the URL and your internet connection.");
  }

  function doFetch(opts) { return (opts && opts.fetch) || root.fetch.bind(root); }

  function listModels(cfg, opts) {
    var base = normalizeBaseUrl(cfg.baseUrl);
    if (!base) return Promise.reject(new Error("Enter the AI service URL first."));
    return doFetch(opts)(base + "/models", { headers: headers(cfg), signal: opts && opts.signal })
      .catch(function (e) { if (e && e.name === "AbortError") throw e; throw networkError(cfg); })
      .then(function (r) {
        return r.text().then(function (t) {
          if (!r.ok) throw new Error(friendlyError(r.status, t));
          var j = JSON.parse(t);
          return ((j && j.data) || []).map(function (m) { return m.id; }).filter(Boolean).sort();
        });
      });
  }

  /* Server-sent events: returns complete "data:" payloads and the unfinished remainder. */
  function parseSSE(buffer) {
    var events = [];
    var parts = buffer.split(/\r?\n\r?\n/);
    var rest = parts.pop();
    parts.forEach(function (block) {
      var data = block.split(/\r?\n/).filter(function (l) { return l.indexOf("data:") === 0; })
        .map(function (l) { return l.slice(5).replace(/^ /, ""); }).join("\n");
      if (data) events.push(data);
    });
    return { events: events, rest: rest };
  }

  function deltaText(payload) {
    var c = payload && payload.choices && payload.choices[0];
    if (!c) return "";
    return (c.delta && typeof c.delta.content === "string" ? c.delta.content : "") ||
      (c.message && typeof c.message.content === "string" ? c.message.content : "");
  }

  /* Notes finish_reason and whether the model streamed hidden "reasoning" (thinking models). */
  function inspect(payload, meta) {
    var c = payload && payload.choices && payload.choices[0];
    if (!c) return;
    if (c.finish_reason) meta.finish = c.finish_reason;
    var d = c.delta || c.message || {};
    if (d.reasoning || d.reasoning_content || (d.reasoning_details && d.reasoning_details.length)) meta.reasoning = true;
  }

  function emptyReplyError(meta) {
    if (meta.finish === "length") return new Error("The model ran out of room before writing an answer. Try again, or pick a different model.");
    if (meta.reasoning) return new Error("The model only sent its hidden thinking and no answer. Try again, or pick a different model.");
    if (meta.finish === "content_filter") return new Error("The model's safety filter blocked the reply. Try a different model.");
    return new Error("The model sent an empty reply. Try again, or pick a different model.");
  }

  function finish(text, meta) {
    if (!String(text || "").trim()) throw emptyReplyError(meta);
    return text;
  }

  /*
   * Chat completion. Streams tokens to opts.onToken(textSoFar) when the server streams,
   * and resolves with the full reply. opts.signal cancels it.
   */
  function chat(cfg, messages, opts) {
    opts = opts || {};
    var base = normalizeBaseUrl(cfg.baseUrl);
    if (!base || !cfg.model) return Promise.reject(new Error("Set up the AI service in settings first."));
    // No max_tokens: thinking models spend part of the budget on hidden reasoning, and a low cap
    // can leave nothing for the answer. Length is controlled by the prompt instead.
    var body = { model: cfg.model, messages: messages, stream: true, temperature: 0.4 };
    if (opts.maxTokens) body.max_tokens = opts.maxTokens;
    var meta = { finish: null, reasoning: false };
    return doFetch(opts)(base + "/chat/completions", {
      method: "POST", headers: headers(cfg), body: JSON.stringify(body), signal: opts.signal
    }).catch(function (e) { if (e && e.name === "AbortError") throw e; throw networkError(cfg); })
      .then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error(friendlyError(r.status, t)); });
        var type = (r.headers && r.headers.get && r.headers.get("content-type")) || "";
        if (type.indexOf("text/event-stream") === -1 || !r.body || !r.body.getReader) {
          return r.text().then(function (t) {
            var text = "";
            if (type.indexOf("text/event-stream") !== -1 || /^\s*data:/.test(t)) {
              parseSSE(t + "\n\n").events.forEach(function (d) {
                if (d !== "[DONE]") { try { var j = JSON.parse(d); inspect(j, meta); text += deltaText(j); } catch (e) { /* skip */ } }
              });
            } else {
              var j = JSON.parse(t);
              inspect(j, meta);
              text = deltaText(j);
            }
            if (opts.onToken) opts.onToken(text);
            return finish(text, meta);
          });
        }
        var reader = r.body.getReader();
        var decoder = new TextDecoder();
        var buf = "", text = "";
        function pump() {
          return reader.read().then(function (chunk) {
            if (chunk.done) return finish(text, meta);
            buf += decoder.decode(chunk.value, { stream: true });
            var parsed = parseSSE(buf);
            buf = parsed.rest;
            var finished = false;
            parsed.events.forEach(function (d) {
              if (d === "[DONE]") { finished = true; return; }
              try {
                var j = JSON.parse(d);
                if (j.error) throw new Error("AI service: " + (j.error.message || JSON.stringify(j.error)));
                inspect(j, meta);
                text += deltaText(j);
              } catch (e) { if (/^AI service:/.test(e.message)) throw e; }
            });
            if (opts.onToken) opts.onToken(text);
            if (finished) { try { reader.cancel(); } catch (e) { /* ignore */ } return finish(text, meta); }
            return pump();
          });
        }
        return pump();
      });
  }

  /* ---------------- prompts ---------------- */

  function clip(s, n) {
    s = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n) + "…" : s;
  }

  var STYLE = "Write plain text, not Markdown: no **, no #, no tables. Use short section titles on their own line ending with a colon, and '- ' for bullets.";

  /*
   * Job Radar coach. The résumé text is only included when the person opts in;
   * otherwise only their skill list is sent.
   */
  function jobCoachMessages(input) {
    var job = input.job || {};
    var lines = [
      "JOB",
      "Title: " + clip(job.title, 200),
      "Company: " + clip(job.company, 120),
      job.location ? "Location: " + clip(job.location, 120) : "",
      job.salary ? "Salary: " + clip(job.salary, 60) : "",
      "Description: " + clip(job.description, 3500),
      "",
      "CANDIDATE",
      "Skills: " + ((input.skills || []).join(", ") || "none listed"),
      (input.roles && input.roles.length) ? "Roles wanted: " + input.roles.join(", ") : "",
      "Keyword fit score: " + (input.score == null ? "unknown" : input.score + "%"),
      "Skills from the post they have: " + ((input.matched || []).join(", ") || "none"),
      "Skills from the post they lack: " + ((input.missing || []).join(", ") || "none"),
      input.resume ? "Résumé:\n" + clip(input.resume, 6000) : ""
    ].filter(function (l) { return l !== ""; });
    return [
      { role: "system", content: "You are a concise, honest career coach. Base everything on the job post and candidate details given; never invent experience the candidate doesn't have. " + STYLE },
      { role: "user", content: lines.join("\n") + "\n\nGive me, in under 250 words:\n" +
        "Fit: 2-3 sentences on how well I match and the biggest risk.\n" +
        "Cover letter opener: 3-4 sentences I could start my application with.\n" +
        "Close the gaps: up to 3 bullets, each a concrete way to learn or show a missing skill quickly." }
    ];
  }

  /* SafeAir Daily briefing, then optional follow-up questions in the same conversation. */
  function safetyBriefingMessages(input) {
    var hz = (input.hazards || []).map(function (h) {
      var lvl = h.level && h.level !== "no data" ? h.level + " risk" : "no data";
      var val = h.value && h.value !== "—" ? h.value : "no data";
      return "- " + h.label + ": " + (val === "no data" && lvl === "no data" ? "no data" : val + " (" + lvl + ")");
    });
    var lines = [
      "Person: " + clip(input.name, 40),
      "Place: " + clip(input.place, 120),
      "Local time: " + (input.time || "unknown"),
      "Safety score: " + (input.score == null ? "unknown" : input.score + "/100") + " — " + (input.verdict || ""),
      input.weather ? "Weather: " + clip(input.weather, 80) : "",
      "Health notes: " + ((input.profiles || []).join(", ") || "none"),
      "Conditions now:",
      hz.join("\n"),
      input.best ? "Best time outside today: " + input.best : "",
      (input.advice && input.advice.length) ? "App's own advice: " + input.advice.join(" ") : ""
    ].filter(function (l) { return l !== ""; });
    return [
      { role: "system", content: "You are SafeAir, a calm, friendly assistant that explains today's weather and air risks. " +
        "Only use the data given; say so when something is missing. Give general guidance, not medical advice, and tell people to follow official warnings and see a doctor for symptoms. " + STYLE },
      { role: "user", content: lines.join("\n") + "\n\nGive me a short daily briefing (under 120 words): what matters most today for me, the best plan for being outside, and one thing to prepare." }
    ];
  }

  /* Turns a model reply into safe HTML: escaped text, light Markdown cleanup, line breaks kept by CSS. */
  function replyHtml(text) {
    var esc = String(text || "").replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
    return esc
      .replace(/^#{1,6}\s*/gm, "")
      .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
      .replace(/^([A-Z][^\n:]{1,40}):[ \t]*$/gm, "<b>$1:</b>")
      .replace(/^\s*[*•]\s+/gm, "- ");
  }

  /* ---------------- settings form (DOM) ---------------- */

  /*
   * Wires an app's own settings markup. ids: { url, key, model, models (datalist),
   * test, clear, status }. Saves on change and calls onSaved(cfg).
   */
  function bindSettings(ids, onSaved) {
    var doc = root.document;
    var el = function (k) { return ids[k] ? doc.getElementById(ids[k]) : null; };
    var cfg = loadConfig();
    el("url").value = cfg.baseUrl;
    el("url").placeholder = DEFAULT_URL;
    el("key").value = cfg.apiKey;
    el("model").value = cfg.model;

    function status(msg, bad) {
      var s = el("status");
      if (!s) return;
      s.textContent = msg || "";
      s.classList.toggle("error", !!bad);
    }

    function read() { return { baseUrl: el("url").value || "", apiKey: el("key").value, model: el("model").value }; }

    function persist() {
      var c = saveConfig(read());
      if (el("url").value && !c.baseUrl) status("That URL doesn't look right. Try " + DEFAULT_URL, true);
      else if (c.baseUrl) el("url").value = c.baseUrl;
      if (onSaved) onSaved(c);
      return c;
    }

    ["url", "key", "model"].forEach(function (k) { el(k).addEventListener("change", persist); });

    if (el("test")) el("test").addEventListener("click", function () {
      var c = read();
      if (!c.baseUrl) { c.baseUrl = DEFAULT_URL; el("url").value = DEFAULT_URL; }
      c = persist();
      var btn = el("test");
      btn.disabled = true;
      status("Connecting…");
      listModels(c).then(function (models) {
        if (el("models")) el("models").innerHTML = models.map(function (m) { return '<option value="' + m.replace(/"/g, "&quot;") + '">'; }).join("");
        if (!c.model && models.length) { el("model").value = models[0]; c = persist(); }
        status(models.length ? "✓ Connected. " + models.length + " models available." + (c.model ? " Using " + c.model + "." : " Pick a model.")
          : "✓ Connected, but the service lists no models yet.");
      }).catch(function (e) { status(e.message, true); })
        .then(function () { btn.disabled = false; });
    });

    if (el("clear")) el("clear").addEventListener("click", function () {
      clearConfig();
      el("url").value = ""; el("key").value = ""; el("model").value = "";
      status("AI features turned off.");
      if (onSaved) onSaved(loadConfig());
    });

    return { read: read, status: status };
  }

  var api = {
    STORE_KEY: STORE_KEY,
    DEFAULT_URL: DEFAULT_URL,
    normalizeBaseUrl: normalizeBaseUrl,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    clearConfig: clearConfig,
    isConfigured: isConfigured,
    onChange: onChange,
    listModels: listModels,
    parseSSE: parseSSE,
    deltaText: deltaText,
    chat: chat,
    jobCoachMessages: jobCoachMessages,
    safetyBriefingMessages: safetyBriefingMessages,
    replyHtml: replyHtml,
    bindSettings: bindSettings
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AI = api;
})(typeof window !== "undefined" ? window : globalThis);
