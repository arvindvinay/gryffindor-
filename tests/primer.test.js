const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../apps/primer/engine.js");

test("every skill makes valid questions", () => {
  for (const s of P.SKILLS) {
    for (let seed = 1; seed < 300; seed++) {
      const it = s.make(P.rngFrom(seed));
      assert.ok(it.prompt, s.id + " has a prompt");
      if (it.kind === "choice") {
        const values = it.options.map((o) => o.value);
        assert.ok(values.includes(it.answer), s.id + " answer is an option");
        assert.equal(new Set(values).size, values.length, s.id + " options are distinct");
        assert.ok(values.length >= 2);
      } else {
        const tiles = it.tiles.slice();
        for (const c of it.answer) {
          const i = tiles.indexOf(c);
          assert.ok(i >= 0, s.id + " has a tile for every letter of " + it.answer);
          tiles.splice(i, 1);
        }
      }
      assert.ok(it.hint && (it.hint.text || it.hint.say), s.id + " has a hint");
    }
  }
});

test("maths answers are correct", () => {
  for (let seed = 1; seed < 200; seed++) {
    for (const id of ["add5", "add10", "add20", "sub10", "sub20", "bonds10", "times"]) {
      const it = P.byId[id].make(P.rngFrom(seed));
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
