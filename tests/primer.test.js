const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../apps/primer/engine.js");

test("every skill makes valid questions", () => {
  for (const s of P.SKILLS) {
    for (let seed = 1; seed < 300; seed++) {
      const it = P.makeItem(s, P.rngFrom(seed), { easier: seed % 2 === 0 });
      assert.ok(it.prompt, s.id + " has a prompt");
      if (it.kind === "choice") {
        const values = it.options.map((o) => o.value);
        assert.ok(values.includes(it.answer), s.id + " answer is an option");
        assert.equal(new Set(values).size, values.length, s.id + " options are distinct");
        assert.ok(values.length >= 2);
      } else {
        const tiles = it.tiles.slice();
        for (const c of it.kind === "order" ? it.answer.split(" ") : it.answer.split("")) {
          const i = tiles.indexOf(c);
          assert.ok(i >= 0, s.id + " has a tile for every letter of " + it.answer);
          tiles.splice(i, 1);
        }
      }
      for (const style of P.STYLES) {
        for (const reveal of [false, true]) {
          const e = P.explain(it, style, reveal);
          assert.ok(e.text && !/undefined|NaN|null/.test(e.text + (e.visual || "")), s.id + " " + style + " explanation: " + e.text);
        }
      }
    }
  }
});

test("maths answers are correct", () => {
  for (let seed = 1; seed < 200; seed++) {
    for (const id of ["add5", "add10", "add20", "sub10", "sub20", "bonds10", "times"]) {
      const it = P.makeItem(P.byId[id], P.rngFrom(seed));
      const m = it.prompt.match(/(\d+) ([+−×]) (\d+|\?) = (\?|\d+)/);
      const a = +m[1], op = m[2];
      if (m[3] === "?") assert.equal(a + +it.answer, +m[4]);
      else assert.equal({ "+": a + +m[3], "−": a - +m[3], "×": a * +m[3] }[op], +it.answer, it.prompt);
      assert.ok(+it.answer >= 0);
    }
  }
});

test("prerequisites refer to earlier skills in the same subject", () => {
  for (const s of P.SKILLS) {
    for (const n of s.needs) {
      assert.ok(P.byId[n], s.id + " needs unknown " + n);
      assert.equal(P.byId[n].subject, s.subject);
      assert.ok(P.byId[n].order < s.order);
    }
  }
});

test("mastery rises with right answers and falls with wrong ones", () => {
  let st = { p: 0.1, seen: 0, correct: 0, last: 0 };
  const up = P.update(st, true, 0.25);
  assert.ok(up.p > st.p);
  const down = P.update(up, false, 0.25);
  assert.ok(down.p < up.p);
  for (let i = 0; i < 8; i++) st = P.update(st, true, 0.25);
  assert.ok(st.p >= P.MASTERED, "8 right in a row is mastered, got " + st.p);
  assert.equal(st.seen, 8);
});

test("a guess on 2 options counts for less than a right answer on 4", () => {
  const s = { p: 0.3, seen: 0, correct: 0, last: 0 };
  assert.ok(P.update(s, true, 0.5).p < P.update(s, true, 0.25).p);
});

test("new child starts at the beginning and skills unlock in order", () => {
  const kid = { skills: {} };
  assert.equal(P.status(kid, "count5"), "ready");
  assert.equal(P.status(kid, "add10"), "locked");
  assert.equal(P.nextSkill(kid, "math", 0, P.rngFrom(1)).id, "count5");
  assert.equal(P.nextSkill(kid, "reading", 0, P.rngFrom(1)).id, "letters");
  kid.skills.count5 = { p: 0.97, seen: 5, correct: 5, last: 1 };
  assert.equal(P.status(kid, "count5"), "mastered");
  assert.equal(P.status(kid, "add5"), "ready");
});

test("every 4th maths question reviews a mastered skill", () => {
  const kid = { skills: { count5: { p: 0.99, seen: 9, correct: 9, last: 1 } } };
  assert.equal(P.nextSkill(kid, "math", 3, () => 0.9).id, "count5");
  assert.notEqual(P.nextSkill(kid, "math", 0, () => 0.9).id, "count5");
});

test("lessons alternate subjects unless a focus is set", () => {
  const kid = { skills: {} };
  const rng = P.rngFrom(3);
  assert.equal(P.byId[P.nextItem(kid, 0, rng).skill].subject, "math");
  assert.equal(P.byId[P.nextItem(kid, 1, rng).skill].subject, "reading");
  kid.focus = "reading";
  assert.equal(P.byId[P.nextItem(kid, 0, rng).skill].subject, "reading");
});

function runPlacement(age, knowUpTo) {
  const pl = P.newPlacement(age);
  let q, n = 0;
  while ((q = P.placementNext(pl))) {
    const idx = P.SKILLS.filter((s) => s.subject === q.subject).indexOf(q.skill);
    P.placementRecord(pl, q.subject, idx <= knowUpTo[q.subject]);
    if (++n > 40) throw new Error("placement didn't finish");
  }
  return { n, skills: P.placementResult(pl) };
}

test("level check is short and starts practice at the right place", () => {
  const r = runPlacement(6, { math: 6, reading: 3 });
  assert.ok(r.n <= 14, "asked " + r.n);
  const kid = { skills: r.skills };
  // Known skills are partly known, the first unknown one is where practice starts.
  assert.ok(kid.skills.sub10.p > 0.5);
  assert.ok(kid.skills.bonds10.p < 0.5);
  assert.ok(kid.skills.readcvc.p > 0.5);
});

test("a child who misses the first question steps down", () => {
  const r = runPlacement(8, { math: 1, reading: -1 });
  assert.ok(r.skills.count10.p > 0.5, "count10 known");
  assert.ok(r.skills.add20.p < 0.5);
  assert.ok(r.skills.letters.p < 0.5, "reading: knows nothing");
});

test("a 4-year-old who knows nothing gets a very short check", () => {
  const r = runPlacement(4, { math: -1, reading: -1 });
  assert.ok(r.n <= 4, "asked " + r.n);
});

test("summary reports mastery, accuracy and what to work on", () => {
  const now = Date.UTC(2026, 10, 30);
  const kid = { skills: { count5: { p: 0.98, seen: 6, correct: 6, last: 1 }, count10: { p: 0.3, seen: 8, correct: 2, last: 2 } } };
  const log = [
    { t: now - 1000, skill: "count10", correct: false, first: true },
    { t: now - 2000, skill: "count10", correct: true, first: true },
    { t: now - 9 * 864e5, skill: "count10", correct: true, first: true }
  ];
  const s = P.summary(kid, log, now);
  assert.equal(s.subjects.math.mastered, 1);
  assert.equal(s.subjects.math.weekAnswered, 2);
  assert.equal(s.subjects.math.weekAccuracy, 50);
  assert.equal(s.subjects.math.next, "Count up to 10");
  assert.deepEqual(s.subjects.math.struggling, ["Count up to 10"]);
  assert.equal(s.daysThisWeek, 1);
});

test("answers are checked without caring about case or spaces", () => {
  assert.ok(P.checkAnswer({ answer: "cat" }, " CAT "));
  assert.ok(!P.checkAnswer({ answer: "cat" }, "cot"));
});

/* ---- YC Primer requirements ---- */

test("interest themes: counting and reading use the child's interests", () => {
  for (let seed = 1; seed < 50; seed++) {
    const it = P.makeItem(P.byId.count10, P.rngFrom(seed), { interests: ["dinosaurs"] });
    assert.equal(it.theme, "dinosaurs");
    assert.ok(P.THEMES.dinosaurs.things.some((t) => it.visual.includes(t[0])));
    const s = P.makeItem(P.byId.sentences, P.rngFrom(seed), { interests: ["space"] });
    assert.ok(P.THEMES.space.sentences.some((x) => x[0] === s.prompt));
  }
});

test("real-time difficulty: after a miss the same skill comes back easier", () => {
  const kid = { skills: { count5: { p: 0.99, seen: 9, correct: 9, last: 1 }, count10: { p: 0.4, seen: 3, correct: 1, last: 2, misses: 1 } }, focus: "math" };
  const it = P.nextItem(kid, 0, P.rngFrom(2));
  assert.equal(it.skill, "count10");
  assert.ok(it.easier);
  assert.equal(it.options.length, 3);
  const add = P.makeItem(P.byId.add10, P.rngFrom(4), { easier: true });
  assert.ok(add.visual, "easier addition shows pictures");
  assert.equal(add.options.length, 3);
});

test("response time: slow right answers count for less", () => {
  const s = { p: 0.4, seen: 2, correct: 1, last: 0 };
  assert.ok(P.update(s, true, 0.25, 1, "slow").p < P.update(s, true, 0.25, 1, "normal").p);
  assert.ok(P.update(s, true, 0.25, 1, "slow").p > s.p);
  const log = [3000, 4000, 5000, 4000, 3500, 4200].map((ms) => ({ first: true, ms }));
  const pace = P.paceMs(log);
  assert.equal(pace, 4000);
  assert.equal(P.speed(20000, pace), "slow");
  assert.equal(P.speed(2000, pace), "fast");
  assert.ok(P.isConfused(true, 20000, pace));
  assert.ok(P.isConfused(false, 1000, pace));
  assert.ok(!P.isConfused(true, 4000, pace));
});

test("re-teaching: three styles, and Primer learns which one works for the child", () => {
  const it = P.makeItem(P.byId.add10, P.rngFrom(5), { interests: ["animals"] });
  const texts = P.STYLES.map((s) => P.explain(it, s, false).text);
  assert.equal(new Set(texts).size, 3, "styles differ");
  assert.ok(P.explain(it, "story", false).text.includes("Pip the puppy"));
  assert.ok(!P.explain(it, "steps", false).text.includes("= " + it.answer), "first explanation doesn't give the answer");
  assert.ok(P.explain(it, "steps", true).text.includes(it.answer), "re-teach shows the worked answer");
  const kid = {};
  for (let i = 0; i < 5; i++) { P.recordStyle(kid, "story", true); P.recordStyle(kid, "visual", false); }
  assert.equal(P.pickStyle(kid, null, () => 0.9), "story");
  assert.notEqual(P.pickStyle(kid, "story", () => 0.9), "story", "second explanation is a different style");
  assert.equal(P.bestStyle(kid).style, "story");
});

test("follow-up question after re-teaching is on the same skill and easier", () => {
  const f = P.followUp({ interests: ["food"] }, "sub10", P.rngFrom(8));
  assert.equal(f.skill, "sub10");
  assert.ok(f.easier);
});

test("mastery over time: one snapshot per day", () => {
  const kid = { skills: { count5: { p: 0.99 } } };
  const d1 = Date.UTC(2026, 10, 1, 12), d2 = d1 + 864e5;
  P.snapshot(kid, d1); P.snapshot(kid, d1 + 1000);
  kid.skills.letters = { p: 0.99 };
  P.snapshot(kid, d2);
  assert.equal(kid.history.length, 2);
  assert.deepEqual([kid.history[0].math, kid.history[0].reading, kid.history[1].reading], [1, 0, 1]);
});

test("time controls: daily limit and bedtime", () => {
  const now = new Date(2026, 10, 30, 16, 0).getTime();
  // 9 answers of a minute each; each answer counts at most 2 minutes (a child who wanders off isn't charged).
  const log = Array.from({ length: 9 }, (_, i) => ({ t: now - (i + 1) * 60000, ms: 60000 }));
  assert.ok(P.timeCheck({ limits: { daily: 10 } }, log, now).ok);
  assert.equal(P.timeCheck({ limits: { daily: 10 } }, log, now).minutesLeft, 1);
  log.push({ t: now - 30000, ms: 60000 });
  const c = P.timeCheck({ limits: { daily: 10 } }, log, now);
  assert.ok(!c.ok); assert.equal(c.reason, "daily");
  assert.equal(P.timeCheck({ limits: { bedtime: "15" } }, [], now).reason, "bedtime");
  assert.ok(P.timeCheck({ limits: {} }, log, now).ok);
});

test("weekly report: activities for what's being learned, and progress", () => {
  const now = Date.UTC(2026, 10, 30, 12);
  const kid = { name: "Mia", skills: { count5: { p: 0.99 }, letters: { p: 0.99 } }, history: [{ d: "2026-11-20", math: 0, reading: 0 }] };
  const log = [{ t: now - 3600e3, skill: "count5", correct: true, first: true, ms: 5000, masteredNow: true }];
  const r = P.weeklyReport(kid, log, now);
  assert.equal(r.gained, 2);
  assert.deepEqual(r.newlyMastered, ["Count up to 5"]);
  assert.equal(r.activities.length, 2);
  assert.ok(r.activities[0].text.length > 20);
  assert.ok(P.SKILLS.every((s) => s.activity && s.activity.length > 20), "every skill has an at-home activity");
});

test("alerts when a child is struggling or inactive", () => {
  const now = Date.UTC(2026, 10, 30, 12);
  const kid = { name: "Mia", placed: true, skills: { count5: { p: 0.99 }, count10: { p: 0.3, seen: 8, correct: 2, misses: 3 } } };
  const log = Array.from({ length: 8 }, (_, i) => ({ t: now - i * 60000, skill: "count10", first: true, correct: i < 2, mode: "lesson" }));
  const a = P.alerts(kid, log, now);
  assert.ok(a.some((x) => x.skill === "count10" && /hard/.test(x.text)));
  const idle = P.alerts(kid, [{ t: now - 6 * 864e5, skill: "count5", mode: "lesson" }], now);
  assert.ok(idle.some((x) => x.level === "inactive"));
});

test("transparency: Primer explains why it is teaching each skill", () => {
  const kid = { skills: { count5: { p: 0.99, seen: 6, correct: 6 } } };
  assert.match(P.why(kid, "count5"), /Mastered/);
  assert.match(P.why(kid, "count10"), /because Count up to 5 is solid/);
  assert.match(P.why(kid, "add10"), /^Later/);
});

test("AI text safety filter blocks unsafe or off-topic text", () => {
  const ok = P.safeChildText("Pip the puppy has five bones. Two more come to play. Count them all with Pip!", { mustInclude: ["Pip"] });
  assert.ok(ok.ok, ok.reasons.join());
  const bad = [
    "Pip found a knife in the kitchen.",
    "Visit www.example.com to learn more with Pip.",
    "Pip wants to know where do you live? Tell Pip your address!",
    "Pip says call 5551234567 now.",
    "<b>Pip</b> counts.",
    "Pip counts " + "very ".repeat(80) + "slowly.",
    "Rex counts the bones."
  ];
  for (const t of bad) assert.ok(!P.safeChildText(t, { mustInclude: ["Pip"] }).ok, t);
  const msgs = P.storyMessages(P.makeItem(P.byId.add5, P.rngFrom(1), { interests: ["space"] }), 6);
  assert.match(msgs[0].content, /Astro the robot/);
  assert.ok(!/Mia|name/.test(msgs[1].content), "no child details sent");
});

test("sentence building: words in order", () => {
  const it = P.makeItem(P.byId.writesentence, P.rngFrom(3), { interests: ["animals"] });
  assert.equal(it.kind, "order");
  assert.ok(P.checkAnswer(it, it.answer));
  assert.ok(!P.checkAnswer(it, it.tiles.slice().reverse().join(" ")) || it.tiles.length < 2);
});
