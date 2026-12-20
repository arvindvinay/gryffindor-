const test = require("node:test");
const assert = require("node:assert/strict");
const AI = require("../assets/ai.js");

test("normalizeBaseUrl adds scheme and /v1, strips slashes", () => {
  assert.equal(AI.normalizeBaseUrl("localhost:20128"), "http://localhost:20128/v1");
  assert.equal(AI.normalizeBaseUrl("http://localhost:20128/"), "http://localhost:20128/v1");
  assert.equal(AI.normalizeBaseUrl("https://ai.example.com/v1/"), "https://ai.example.com/v1");
  assert.equal(AI.normalizeBaseUrl("https://ai.example.com/router"), "https://ai.example.com/router/v1");
  assert.equal(AI.normalizeBaseUrl(""), "");
  assert.equal(AI.normalizeBaseUrl("javascript:alert(1)"), "");
  assert.equal(AI.normalizeBaseUrl("ftp://x"), "");
});

test("isConfigured needs a URL and a model", () => {
  assert.equal(AI.isConfigured({ baseUrl: "localhost:20128", model: "" }), false);
  assert.equal(AI.isConfigured({ baseUrl: "", model: "gpt" }), false);
  assert.equal(AI.isConfigured({ baseUrl: "localhost:20128", model: "gpt" }), true);
});

test("parseSSE splits complete events and keeps the remainder", () => {
  const r = AI.parseSSE('data: {"a":1}\n\ndata: {"b":2}\r\n\r\ndata: {"c"');
  assert.deepEqual(r.events, ['{"a":1}', '{"b":2}']);
  assert.equal(r.rest, 'data: {"c"');
  assert.deepEqual(AI.parseSSE(": keep-alive\n\ndata: [DONE]\n\n").events, ["[DONE]"]);
});

test("deltaText reads streaming and non-streaming shapes", () => {
  assert.equal(AI.deltaText({ choices: [{ delta: { content: "Hi" } }] }), "Hi");
  assert.equal(AI.deltaText({ choices: [{ message: { content: "Hello" } }] }), "Hello");
  assert.equal(AI.deltaText({ choices: [{ delta: {} }] }), "");
  assert.equal(AI.deltaText({}), "");
});

function sseResponse(chunks) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(c) { chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); }
  });
  return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
}

test("chat streams tokens, sends auth and model", async () => {
  let sent;
  const fetch = async (url, init) => {
    sent = { url, init };
    return sseResponse([
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\ndata: {"choices":[{"del',
      'ta":{"content":"lo"}}]}\n\n',
      "data: [DONE]\n\n"
    ]);
  };
  const seen = [];
  const out = await AI.chat({ baseUrl: "localhost:20128", apiKey: "k1", model: "m1" },
    [{ role: "user", content: "hi" }], { fetch, onToken: (t) => seen.push(t) });
  assert.equal(out, "Hello");
  assert.equal(seen[seen.length - 1], "Hello");
  assert.equal(sent.url, "http://localhost:20128/v1/chat/completions");
  assert.equal(sent.init.headers.Authorization, "Bearer k1");
  const body = JSON.parse(sent.init.body);
  assert.equal(body.model, "m1");
  assert.equal(body.stream, true);
});

test("chat falls back to a plain JSON reply", async () => {
  const fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: "Plain" } }] }),
    { status: 200, headers: { "content-type": "application/json" } });
  assert.equal(await AI.chat({ baseUrl: "http://x", model: "m" }, [], { fetch }), "Plain");
});

test("chat gives friendly errors", async () => {
  const cfg = { baseUrl: "http://x", model: "m" };
  await assert.rejects(AI.chat(cfg, [], { fetch: async () => new Response("{}", { status: 401 }) }), /API key/);
  await assert.rejects(AI.chat(cfg, [], { fetch: async () => { throw new TypeError("Failed to fetch"); } }), /Couldn.t reach (OmniRoute|the AI service)/);
  await assert.rejects(AI.chat({ baseUrl: "", model: "" }, []), /Set up the AI service/);
});

test("listModels returns sorted ids", async () => {
  const fetch = async (url) => {
    assert.equal(url, "http://localhost:20128/v1/models");
    return new Response(JSON.stringify({ data: [{ id: "z" }, { id: "a" }] }), { status: 200 });
  };
  assert.deepEqual(await AI.listModels({ baseUrl: "localhost:20128" }, { fetch }), ["a", "z"]);
});

test("jobCoachMessages only includes the résumé when given", () => {
  const job = { title: "React Dev", company: "Acme", description: "React and AWS" };
  const without = AI.jobCoachMessages({ job, skills: ["React"], missing: ["AWS"], matched: ["React"], score: 80 });
  assert.equal(without[0].role, "system");
  assert.match(without[1].content, /React Dev/);
  assert.match(without[1].content, /lack: AWS/);
  assert.doesNotMatch(without[1].content, /Résumé/);
  const withCv = AI.jobCoachMessages({ job, skills: [], resume: "SECRET-CV" });
  assert.match(withCv[1].content, /SECRET-CV/);
});

test("safetyBriefingMessages lists conditions", () => {
  const m = AI.safetyBriefingMessages({
    name: "Me", place: "Delhi, India", score: 42, verdict: "Go with care",
    profiles: ["Asthma / lung condition"],
    hazards: [{ label: "Air quality", value: "AQI 180", level: "high" }]
  });
  assert.match(m[1].content, /42\/100/);
  assert.match(m[1].content, /Air quality: AQI 180 \(high risk\)/);
  assert.match(m[1].content, /Asthma/);
});

test("replyHtml escapes HTML and tidies Markdown", () => {
  const h = AI.replyHtml("## Fit:\n**Strong** <script>x</script>\n* one");
  assert.ok(!h.includes("<script>"));
  assert.ok(h.includes("&lt;script&gt;"));
  assert.ok(h.includes("<b>Fit:</b>"));
  assert.ok(h.includes("<b>Strong</b>"));
  assert.ok(h.includes("- one"));
});

test("chat sends no max_tokens by default", async () => {
  let body;
  const fetch = async (url, init) => { body = JSON.parse(init.body); return sseResponse(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\n', "data: [DONE]\n\n"]); };
  await AI.chat({ baseUrl: "http://x", model: "m" }, [], { fetch });
  assert.equal("max_tokens" in body, false);
});

test("chat explains empty replies from thinking models", async () => {
  const cfg = { baseUrl: "http://x", model: "m" };
  const thinkingOnly = async () => sseResponse([
    'data: {"choices":[{"delta":{"content":"","reasoning":"Let me think"}}]}\n\n',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n', "data: [DONE]\n\n"]);
  await assert.rejects(AI.chat(cfg, [], { fetch: thinkingOnly }), /hidden thinking/);
  const cutOff = async () => sseResponse([
    'data: {"choices":[{"delta":{"reasoning":"..."}}]}\n\n',
    'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n']);
  await assert.rejects(AI.chat(cfg, [], { fetch: cutOff }), /ran out of room/);
  const blank = async () => new Response(JSON.stringify({ choices: [{ message: { content: "  " } }] }), { status: 200 });
  await assert.rejects(AI.chat(cfg, [], { fetch: blank }), /empty reply/);
});

test("chat keeps the answer when reasoning comes first", async () => {
  const fetch = async () => sseResponse([
    'data: {"choices":[{"delta":{"reasoning":"hmm"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"Answer"}}]}\n\n', "data: [DONE]\n\n"]);
  assert.equal(await AI.chat({ baseUrl: "http://x", model: "m" }, [], { fetch }), "Answer");
});

test("429 errors say whether the free pool or your own limit is full", async () => {
  const cfg = { baseUrl: "http://x", model: "m" };
  const shared = JSON.stringify({ error: { message: "Provider returned error", code: 429, metadata: { raw: "temporarily rate-limited upstream", limit_source: "upstream_provider_shared_pool" } } });
  await assert.rejects(AI.chat(cfg, [], { fetch: async () => new Response(shared, { status: 429 }) }), /busy for everyone/);
  const own = JSON.stringify({ error: { message: "Rate limit exceeded: free-models-per-day", code: 429 } });
  await assert.rejects(AI.chat(cfg, [], { fetch: async () => new Response(own, { status: 429 }) }), /request limit/);
  await assert.rejects(AI.chat(cfg, [], { fetch: async () => new Response("{}", { status: 402 }) }), /credit/);
});

/* ---------- automatic fallback ---------- */

function fakeService(behaviour, models) {
  const calls = [];
  const fetch = async (url, init) => {
    if (url.endsWith("/models")) { calls.push("LIST"); return new Response(JSON.stringify({ data: models || [] }), { status: 200 }); }
    const model = JSON.parse(init.body).model;
    calls.push(model);
    const b = behaviour[model] || "ok";
    if (typeof b === "number") return new Response(JSON.stringify({ error: { message: "x", metadata: { limit_source: "upstream_provider_shared_pool" } } }), { status: b });
    if (b === "empty") return sseResponse(['data: {"choices":[{"delta":{"content":""},"finish_reason":"stop"}]}\n\n', "data: [DONE]\n\n"]);
    if (b === "midfail") return sseResponse(['data: {"choices":[{"delta":{"content":"Half"}}]}\n\n', 'data: {"error":{"message":"boom"}}\n\n']);
    return sseResponse([`data: {"choices":[{"delta":{"content":"from ${model}"}}]}\n\n`, "data: [DONE]\n\n"]);
  };
  return { fetch, calls };
}

test("chatAuto uses the main model when it works", async () => {
  AI._resetFallback();
  const s = fakeService({});
  let note;
  const out = await AI.chatAuto({ baseUrl: "http://x", model: "a" }, [], { fetch: s.fetch, onModel: (m, sk) => { note = AI.viaNote(m, sk); } });
  assert.equal(out, "from a");
  assert.deepEqual(s.calls, ["a"]);
  assert.equal(note, "");
});

test("chatAuto falls back to backups, then free models, and remembers what worked", async () => {
  AI._resetFallback();
  const models = [{ id: "p/old:free", created: 1 }, { id: "p/new:free", created: 9 }, { id: "p/paid", created: 5 },
    { id: "baidu/ernie-5.5-flash-preview:free", created: 2 }];
  const s = fakeService({ a: 429, b: "empty", "baidu/ernie-5.5-flash-preview:free": 503 }, models);
  const attempts = [];
  let via;
  const out = await AI.chatAuto({ baseUrl: "http://x", model: "a", backups: "b" }, [], {
    fetch: s.fetch, onAttempt: (m) => attempts.push(m), onModel: (m, sk) => { via = AI.viaNote(m, sk); } });
  // preferred free models first, then other free ones newest first; paid ones never added automatically
  assert.deepEqual(s.calls, ["a", "b", "LIST", "baidu/ernie-5.5-flash-preview:free", "p/new:free"]);
  assert.equal(out, "from p/new:free");
  assert.deepEqual(attempts, ["a", "b", "baidu/ernie-5.5-flash-preview:free", "p/new:free"]);
  assert.match(via, /Answered by new:free \(a, b, ernie-5.5-flash-preview:free were busy/);
  // next call starts with the model that worked
  const s2 = fakeService({ a: 429 }, models);
  await AI.chatAuto({ baseUrl: "http://x", model: "a", backups: "b" }, [], { fetch: s2.fetch });
  assert.deepEqual(s2.calls, ["p/new:free"]);
});

test("chatAuto does not switch on a bad key, partial answers or when auto is off", async () => {
  AI._resetFallback();
  const s = fakeService({ a: 401 });
  await assert.rejects(AI.chatAuto({ baseUrl: "http://x", model: "a", backups: "b" }, [], { fetch: s.fetch }), /API key/);
  assert.deepEqual(s.calls, ["a"]);
  const m = fakeService({ a: "midfail" });
  await assert.rejects(AI.chatAuto({ baseUrl: "http://x", model: "a", backups: "b" }, [], { fetch: m.fetch }), /boom/);
  assert.deepEqual(m.calls, ["a"]);
  const off = fakeService({ a: 429 }, [{ id: "z:free" }]);
  await assert.rejects(AI.chatAuto({ baseUrl: "http://x", model: "a", autoFree: false }, [], { fetch: off.fetch }), /busy for everyone/);
  assert.deepEqual(off.calls, ["a"]);
});

test("chatAuto stops after 5 tries with a clear message", async () => {
  AI._resetFallback();
  const ids = ["f1:free", "f2:free", "f3:free", "f4:free", "f5:free", "f6:free"];
  const busy = {}; ids.concat("a").forEach((m) => { busy[m] = 429; });
  const s = fakeService(busy, ids.map((id) => ({ id })));
  await assert.rejects(AI.chatAuto({ baseUrl: "http://x", model: "a" }, [], { fetch: s.fetch }), /Tried 5 models/);
  assert.equal(s.calls.filter((c) => c !== "LIST").length, 5);
});

test("parseModelList splits on commas and spaces", () => {
  assert.deepEqual(AI.parseModelList(" a, b\nc ,a "), ["a", "b", "c"]);
  assert.deepEqual(AI.parseModelList(""), []);
});

test("parseSkillList cleans up model replies", () => {
  assert.deepEqual(AI.parseSkillList("Patient care, ICU, BLS/ACLS, **Excel**, patient care"), ["Patient care", "ICU", "BLS/ACLS", "Excel"]);
  assert.deepEqual(AI.parseSkillList("Skills: AutoCAD\n- Revit\n2. Tally ERP."), ["AutoCAD", "Revit", "Tally ERP"]);
  assert.equal(AI.parseSkillList("x, " + "a".repeat(50) + ", one two three four five six").length, 0);
  const m = AI.skillExtractMessages("Nurse with ICU experience");
  assert.match(m[1].content, /Nurse with ICU/);
  assert.match(m[1].content, /comma-separated/);
});
