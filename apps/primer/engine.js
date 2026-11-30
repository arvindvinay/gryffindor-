// Primer tutoring engine: skills, question generators, mastery tracking and lesson planning.
// No DOM, no network, no randomness of its own (pass an rng), so it can be unit-tested in Node.
(function (root) {
  "use strict";

  /* ---------------- word banks (emoji + word) ---------------- */

  var CVC = [
    ["cat", "🐱"], ["dog", "🐶"], ["pig", "🐷"], ["sun", "☀️"], ["bus", "🚌"], ["bed", "🛏️"],
    ["hat", "🎩"], ["cup", "☕"], ["fox", "🦊"], ["box", "📦"], ["bat", "🦇"], ["web", "🕸️"],
    ["map", "🗺️"], ["pen", "🖊️"], ["bug", "🐛"], ["hen", "🐔"], ["leg", "🦵"], ["van", "🚐"], ["rat", "🐀"]
  ];
  var BLENDS = [
    ["fish", "🐟"], ["ship", "🚢"], ["duck", "🦆"], ["sock", "🧦"], ["bath", "🛁"], ["shell", "🐚"],
    ["frog", "🐸"], ["crab", "🦀"], ["drum", "🥁"], ["star", "⭐"], ["flag", "🚩"], ["tent", "⛺"],
    ["milk", "🥛"], ["hand", "✋"], ["clock", "🕐"], ["chick", "🐤"]
  ];
  // First-sound words. Vowels use short-vowel words so the first sound is the letter's usual sound.
  var INITIAL = [
    ["apple", "🍎"], ["ball", "⚽"], ["cat", "🐱"], ["dog", "🐶"], ["egg", "🥚"], ["fish", "🐟"],
    ["goat", "🐐"], ["hat", "🎩"], ["juice", "🧃"], ["kite", "🪁"], ["lion", "🦁"], ["moon", "🌙"],
    ["nose", "👃"], ["octopus", "🐙"], ["pig", "🐷"], ["queen", "👑"], ["rabbit", "🐇"], ["sun", "☀️"],
    ["tree", "🌳"], ["umbrella", "☂️"], ["van", "🚐"], ["whale", "🐳"], ["zebra", "🦓"]
  ];
  var RHYMES = [
    ["cat", "hat", "bat", "rat", "mat"], ["dog", "log", "frog", "fog"], ["pig", "wig", "big", "dig"],
    ["sun", "bun", "run", "fun"], ["bed", "red", "fed"], ["hen", "pen", "ten", "men"], ["cake", "lake", "snake", "bake"],
    ["star", "car", "jar", "far"], ["bee", "tree", "see", "free"]
  ];
  var SIGHT = ["the", "and", "a", "to", "is", "in", "it", "you", "of", "he", "she", "was", "for", "on", "are",
    "with", "my", "we", "can", "see", "go", "said", "like", "have", "they", "here", "look", "come", "play", "big"];
  var SENTENCES = [
    ["I can see a dog.", "🐶"], ["The cat is on the bed.", "🐱"], ["The sun is hot.", "☀️"], ["A fish can swim.", "🐟"],
    ["I like my red bus.", "🚌"], ["The duck is in the pond.", "🦆"], ["The frog can jump.", "🐸"], ["I see a big ship.", "🚢"],
    ["The hen sat on an egg.", "🐔"], ["A star is in the sky.", "⭐"], ["The fox ran to the box.", "🦊"], ["I have a cup of milk.", "🥛"]
  ];
  var THINGS = ["🍎", "⭐", "🐟", "🎈", "🐞", "🍓", "🚗", "🌼", "🧸", "🍪"];
  var NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  var ALPHABET = "abcdefghijklmnopqrstuvwxyz".split("");

  /* ---------------- helpers ---------------- */

  function int(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
  function shuffle(rng, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function repeat(emoji, n) { var s = []; for (var i = 0; i < n; i++) s.push(emoji); return s.join(" "); }

  // Build distinct options: the answer plus distractors from `pool` (or produced by `make`).
  function choices(rng, answer, pool, n) {
    var seen = {}, opts = [answer];
    seen[String(answer)] = true;
    var cand = shuffle(rng, pool);
    for (var i = 0; i < cand.length && opts.length < n; i++) {
      if (!seen[String(cand[i])]) { seen[String(cand[i])] = true; opts.push(cand[i]); }
    }
    return shuffle(rng, opts);
  }
  function nearNumbers(answer, lo, hi) {
    var out = [];
    for (var d = 1; d <= 4; d++) { out.push(answer + d, answer - d); }
    return out.filter(function (x) { return x >= lo && x <= hi; });
  }

  function choiceItem(o) {
    o.kind = "choice";
    o.options = o.options.map(function (v) { return typeof v === "object" ? v : { label: String(v), value: String(v) }; });
    o.answer = String(o.answer);
    return o;
  }

  /* ---------------- skills ---------------- */
  // Each skill: id, subject, title (for parents), needs (prerequisites), make(rng) -> item.
  // Item: { kind: "choice"|"build", prompt, say, visual, options|tiles, answer, hint: {text, say, visual} }

  var SKILLS = [
    /* ---- maths ---- */
    { id: "count5", subject: "math", title: "Count up to 5", needs: [], make: function (rng) {
      var n = int(rng, 1, 5), e = pick(rng, THINGS);
      return choiceItem({ prompt: "How many?", say: "How many can you count?", visual: repeat(e, n),
        options: choices(rng, n, [1, 2, 3, 4, 5], 3), answer: n,
        hint: { text: "Touch each one and count out loud.", say: "Let's count together. " + NUMBER_WORDS.slice(1, n + 1).join(", ") } });
    } },
    { id: "count10", subject: "math", title: "Count up to 10", needs: ["count5"], make: function (rng) {
      var n = int(rng, 4, 10), e = pick(rng, THINGS);
      return choiceItem({ prompt: "How many?", say: "How many can you count?", visual: repeat(e, n),
        options: choices(rng, n, nearNumbers(n, 1, 10), 3), answer: n,
        hint: { text: "Count slowly, one at a time.", say: "Let's count together. " + NUMBER_WORDS.slice(1, n + 1).join(", ") } });
    } },
    { id: "numerals20", subject: "math", title: "Recognise numbers to 20", needs: ["count10"], make: function (rng) {
      var n = int(rng, 1, 20);
      return choiceItem({ prompt: "Tap the number " + NUMBER_WORDS[n] + ".", say: "Find the number " + NUMBER_WORDS[n],
        options: choices(rng, n, nearNumbers(n, 0, 20).concat([n > 9 ? n % 10 : n + 10]), 4), answer: n,
        hint: { text: NUMBER_WORDS[n] + " looks like this: " + n, say: NUMBER_WORDS[n] + " is written " + String(n).split("").join(" ") } });
    } },
    { id: "compare", subject: "math", title: "Which group has more", needs: ["count10"], make: function (rng) {
      var a = int(rng, 1, 9), b = int(rng, 1, 9);
      while (b === a) b = int(rng, 1, 9);
      var e1 = pick(rng, THINGS), e2 = pick(rng, THINGS);
      return choiceItem({ prompt: "Which has more?", say: "Which group has more?", visual: null,
        options: [{ label: repeat(e1, a), value: "A" }, { label: repeat(e2, b), value: "B" }], answer: a > b ? "A" : "B",
        hint: { text: "Count each group. The bigger number is more.", say: "One group has " + NUMBER_WORDS[a] + ". The other has " + NUMBER_WORDS[b] + "." } });
    } },
    { id: "add5", subject: "math", title: "Add within 5 (with pictures)", needs: ["count5"], make: function (rng) {
      var a = int(rng, 1, 4), b = int(rng, 1, 5 - a), e = pick(rng, THINGS);
      return choiceItem({ prompt: a + " + " + b + " = ?", say: NUMBER_WORDS[a] + " plus " + NUMBER_WORDS[b] + "?",
        visual: repeat(e, a) + "  ➕  " + repeat(e, b), options: choices(rng, a + b, nearNumbers(a + b, 0, 10), 3), answer: a + b,
        hint: { text: "Count all of them together.", say: "Count them all. " + NUMBER_WORDS.slice(1, a + b + 1).join(", ") } });
    } },
    { id: "add10", subject: "math", title: "Add within 10", needs: ["add5", "count10"], make: function (rng) {
      var a = int(rng, 1, 9), b = int(rng, 1, 10 - a);
      return choiceItem({ prompt: a + " + " + b + " = ?", say: NUMBER_WORDS[a] + " plus " + NUMBER_WORDS[b] + "?",
        options: choices(rng, a + b, nearNumbers(a + b, 0, 12), 4), answer: a + b,
        hint: { text: "Start at " + a + " and count on " + b + ".", visual: repeat("🔵", a) + " " + repeat("🟠", b),
          say: "Start at " + NUMBER_WORDS[a] + " and count on " + NUMBER_WORDS[b] } });
    } },
    { id: "sub10", subject: "math", title: "Subtract within 10", needs: ["add10"], make: function (rng) {
      var a = int(rng, 2, 10), b = int(rng, 1, a - 1);
      return choiceItem({ prompt: a + " − " + b + " = ?", say: NUMBER_WORDS[a] + " take away " + NUMBER_WORDS[b] + "?",
        options: choices(rng, a - b, nearNumbers(a - b, 0, 10), 4), answer: a - b,
        hint: { text: "Start with " + a + ", cross out " + b + ".", visual: repeat("🍎", a - b) + " " + repeat("❌", b),
          say: "Take away " + NUMBER_WORDS[b] + " and count what's left" } });
    } },
    { id: "bonds10", subject: "math", title: "Number bonds to 10", needs: ["add10"], make: function (rng) {
      var a = int(rng, 1, 9);
      return choiceItem({ prompt: a + " + ? = 10", say: NUMBER_WORDS[a] + " plus what makes ten?",
        options: choices(rng, 10 - a, nearNumbers(10 - a, 0, 10), 4), answer: 10 - a,
        hint: { text: "Fill the ten frame.", visual: repeat("🟦", a) + " " + repeat("⬜", 10 - a), say: "How many empty boxes are left?" } });
    } },
    { id: "add20", subject: "math", title: "Add within 20", needs: ["bonds10"], make: function (rng) {
      var a = int(rng, 5, 15), b = int(rng, 2, 20 - a);
      return choiceItem({ prompt: a + " + " + b + " = ?", say: NUMBER_WORDS[a] + " plus " + NUMBER_WORDS[b] + "?",
        options: choices(rng, a + b, nearNumbers(a + b, 0, 25), 4), answer: a + b,
        hint: { text: "Make 10 first: " + a + " + " + Math.max(0, 10 - a) + " = 10, then add the rest.", say: "Try making ten first" } });
    } },
    { id: "sub20", subject: "math", title: "Subtract within 20", needs: ["add20", "sub10"], make: function (rng) {
      var a = int(rng, 11, 20), b = int(rng, 2, a - 1);
      return choiceItem({ prompt: a + " − " + b + " = ?", say: NUMBER_WORDS[a] + " take away " + NUMBER_WORDS[b] + "?",
        options: choices(rng, a - b, nearNumbers(a - b, 0, 20), 4), answer: a - b,
        hint: { text: "Count back from " + a + ", " + b + " steps.", say: "Count back from " + NUMBER_WORDS[a] } });
    } },
    { id: "placevalue", subject: "math", title: "Tens and ones", needs: ["add20"], make: function (rng) {
      var t = int(rng, 1, 9), o = int(rng, 0, 9), n = t * 10 + o;
      return choiceItem({ prompt: "How many tens are in " + n + "?", say: "How many tens are in " + n + "?",
        visual: repeat("🔟", t) + (o ? " " + repeat("▪️", o) : ""),
        options: choices(rng, t, [o, t + 1, t - 1, n].filter(function (x) { return x >= 0; }), 4), answer: t,
        hint: { text: "The first digit of " + n + " tells you the tens.", say: "Look at the first digit" } });
    } },
    { id: "times", subject: "math", title: "Times tables 2, 5 and 10", needs: ["placevalue"], make: function (rng) {
      var a = pick(rng, [2, 5, 10]), b = int(rng, 1, 10);
      return choiceItem({ prompt: a + " × " + b + " = ?", say: a + " times " + b + "?",
        options: choices(rng, a * b, [a * (b + 1), a * (b - 1), a + b, a * b + 1].filter(function (x) { return x >= 0; }), 4), answer: a * b,
        hint: { text: "Count in " + a + "s, " + b + " times.", say: "Count in " + a + "s" } });
    } },

    /* ---- reading & writing ---- */
    { id: "letters", subject: "reading", title: "Letter names", needs: [], make: function (rng) {
      var l = pick(rng, ALPHABET);
      return choiceItem({ prompt: "Find the letter " + l.toUpperCase() + ".", say: "Find the letter " + l.toUpperCase(),
        options: choices(rng, l.toUpperCase(), ALPHABET.map(function (x) { return x.toUpperCase(); }), 4), answer: l.toUpperCase(),
        hint: { text: "It looks like this: " + l.toUpperCase(), say: l.toUpperCase() } });
    } },
    { id: "firstsound", subject: "reading", title: "First sounds", needs: ["letters"], make: function (rng) {
      var w = pick(rng, INITIAL), first = w[0].charAt(0);
      return choiceItem({ prompt: "What does " + w[0] + " start with?", say: "What letter does " + w[0] + " start with?", visual: w[1],
        options: choices(rng, first, ALPHABET, 4), answer: first,
        hint: { text: "Say it slowly: " + w[0].charAt(0) + "… " + w[0], say: w[0] + ". " + w[0] } });
    } },
    { id: "lowercase", subject: "reading", title: "Capital and small letters", needs: ["letters"], make: function (rng) {
      var l = pick(rng, ALPHABET);
      return choiceItem({ prompt: "Which small letter matches " + l.toUpperCase() + "?", say: "Find the small letter for " + l.toUpperCase(),
        options: choices(rng, l, ALPHABET, 4), answer: l,
        hint: { text: l.toUpperCase() + " and " + l + " are the same letter.", say: l.toUpperCase() } });
    } },
    { id: "readcvc", subject: "reading", title: "Read three-letter words", needs: ["firstsound", "lowercase"], make: function (rng) {
      var w = pick(rng, CVC);
      // Distractors share letters with the answer so the child has to read, not guess from the first letter.
      var pool = CVC.map(function (x) { return x[0]; }).filter(function (x) { return x !== w[0]; });
      pool.sort(function (x, y) { return overlap(y, w[0]) - overlap(x, w[0]); });
      return choiceItem({ prompt: "Which word is this?", say: "Which word matches the picture?", visual: w[1],
        options: choices(rng, w[0], pool.slice(0, 5), 3), answer: w[0],
        hint: { text: "Sound it out: " + w[0].split("").join(" - "), say: w[0].split("").join(", ") + ". " + w[0] } });
    } },
    { id: "spellcvc", subject: "reading", title: "Spell three-letter words", needs: ["readcvc"], make: function (rng) {
      var w = pick(rng, CVC);
      return buildItem(rng, w, 2);
    } },
    { id: "sight", subject: "reading", title: "Sight words", needs: ["readcvc"], make: function (rng) {
      var w = pick(rng, SIGHT);
      return choiceItem({ prompt: "Tap the word you hear.", say: w, visual: "🔊",
        options: choices(rng, w, SIGHT, 4), answer: w, hint: { text: "Listen again and look carefully.", say: w + ". " + w } });
    } },
    { id: "rhyme", subject: "reading", title: "Rhyming words", needs: ["readcvc"], make: function (rng) {
      var fam = pick(rng, RHYMES), pair = shuffle(rng, fam).slice(0, 2);
      var others = [];
      RHYMES.forEach(function (f) { if (f !== fam) others = others.concat(f); });
      return choiceItem({ prompt: "Which word rhymes with " + pair[0] + "?", say: "Which word rhymes with " + pair[0] + "?",
        options: choices(rng, pair[1], others, 3), answer: pair[1],
        hint: { text: "Rhymes sound the same at the end: " + pair[0] + ", " + pair[1] + "…", say: "Listen to the ends. " + pair[0] } });
    } },
    { id: "spellblend", subject: "reading", title: "Spell longer words (sh, ch, ck, blends)", needs: ["spellcvc"], make: function (rng) {
      return buildItem(rng, pick(rng, BLENDS), 2);
    } },
    { id: "sentences", subject: "reading", title: "Read short sentences", needs: ["sight", "readcvc"], make: function (rng) {
      var s = pick(rng, SENTENCES);
      var pool = SENTENCES.map(function (x) { return x[1]; });
      return choiceItem({ prompt: s[0], say: null, visual: null,
        options: choices(rng, s[1], pool, 3).map(function (e) { return { label: e, value: e }; }), answer: s[1],
        hint: { text: "Read it one word at a time.", say: s[0] } });
    } }
  ];

  function overlap(a, b) { var n = 0; for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) n++; return n; }

  function buildItem(rng, w, extra) {
    var letters = w[0].split("");
    var spare = shuffle(rng, ALPHABET.filter(function (l) { return letters.indexOf(l) < 0; })).slice(0, extra);
    return { kind: "build", prompt: "Spell the word.", say: "Spell " + w[0], visual: w[1],
      tiles: shuffle(rng, letters.concat(spare)), answer: w[0],
      hint: { text: "Say it slowly: " + w[0].split("").join(" - "), say: w[0].split("").join(", ") } };
  }

  var BY_ID = {};
  SKILLS.forEach(function (s, i) { s.order = i; BY_ID[s.id] = s; });

  /* ---------------- mastery: Bayesian Knowledge Tracing ---------------- */
  // p = chance the child has learned the skill. Updated on each first attempt.

  var P_INIT = 0.1, P_LEARN = 0.2, P_SLIP = 0.1;
  var MASTERED = 0.95, UNLOCK = 0.8;

  function guessRate(item) { return item && item.kind === "choice" && item.options ? 1 / item.options.length : 0.02; }

  function newSkillState() { return { p: P_INIT, seen: 0, correct: 0, last: 0 }; }

  function update(state, correct, guess, now) {
    var p = state.p, g = guess == null ? 0.25 : guess;
    var post = correct ? p * (1 - P_SLIP) / (p * (1 - P_SLIP) + (1 - p) * g)
                       : p * P_SLIP / (p * P_SLIP + (1 - p) * (1 - g));
    var next = post + (1 - post) * P_LEARN;
    return { p: Math.min(0.999, next), seen: state.seen + 1, correct: state.correct + (correct ? 1 : 0), last: now || Date.now() };
  }

  function getState(learner, id) { return (learner.skills && learner.skills[id]) || newSkillState(); }

  function status(learner, id) {
    var s = BY_ID[id], st = getState(learner, id);
    if (st.p >= MASTERED) return "mastered";
    var open = s.needs.every(function (n) { return getState(learner, n).p >= UNLOCK; });
    return open ? (st.seen ? "learning" : "ready") : "locked";
  }

  // Choose the next skill to practise.
  // Mostly the earliest unlocked, unmastered skill in the subject; every 4th item a review of
  // the mastered skill seen longest ago, so learning sticks.
  function nextSkill(learner, subject, turn, rng) {
    var list = SKILLS.filter(function (s) { return s.subject === subject; });
    var open = list.filter(function (s) { var x = status(learner, s.id); return x === "learning" || x === "ready"; });
    var mastered = list.filter(function (s) { return status(learner, s.id) === "mastered"; });
    if (mastered.length && (turn % 4 === 3 || !open.length)) {
      mastered.sort(function (a, b) { return getState(learner, a.id).last - getState(learner, b.id).last; });
      return mastered[0];
    }
    if (!open.length) return list[0];
    // Work on the two earliest open skills, mostly the first.
    var first = open.slice(0, 2);
    return first.length > 1 && rng() < 0.3 ? first[1] : first[0];
  }

  // The next question in a lesson. Picked one at a time so every answer shapes the next question.
  // Lessons alternate subjects (maths, reading, maths…) unless the parent chose one focus.
  function nextItem(learner, turn, rng, avoidPrompt) {
    var subjects = learner.focus && learner.focus !== "both" ? [learner.focus] : ["math", "reading"];
    var subj = subjects[turn % subjects.length];
    var skill = nextSkill(learner, subj, Math.floor(turn / subjects.length), rng);
    var item;
    for (var tries = 0; tries < 5; tries++) {
      item = skill.make(rng);
      if (item.prompt + item.visual !== avoidPrompt) break; // don't repeat the exact last question
    }
    item.skill = skill.id;
    return item;
  }

  /* ---------------- placement check ---------------- */
  // A short check that finds where to start. It begins at a level based on age, then:
  //  - right on the first question -> keep going up; two misses in a row ends the subject
  //  - wrong on the first question -> step down until one is right
  // Skills below the highest one answered correctly count as known; everything is still
  // confirmed through normal practice (known skills come back as reviews).

  var START_BY_AGE = { math: { 4: 0, 5: 0, 6: 4, 7: 6, 8: 8 }, reading: { 4: 0, 5: 1, 6: 2, 7: 4, 8: 6 } };

  function subjectSkills(subject) { return SKILLS.filter(function (s) { return s.subject === subject; }); }

  function newPlacement(age, subjects) {
    var a = Math.max(4, Math.min(8, Math.round(age || 5)));
    var pl = { subjects: subjects || ["math", "reading"], turn: 0, state: {} };
    pl.subjects.forEach(function (subj) {
      pl.state[subj] = { i: START_BY_AGE[subj][a], dir: 0, misses: 0, done: false, answers: [] };
    });
    return pl;
  }

  // Next skill to test, or null when the check is finished. Alternates subjects.
  function placementNext(pl) {
    var open = pl.subjects.filter(function (s) { return !pl.state[s].done; });
    if (!open.length) return null;
    var subj = open[pl.turn % open.length];
    var st = pl.state[subj];
    return { subject: subj, skill: subjectSkills(subj)[st.i] };
  }

  function placementRecord(pl, subject, correct) {
    var st = pl.state[subject], n = subjectSkills(subject).length;
    st.answers.push({ i: st.i, correct: !!correct });
    pl.turn++;
    if (st.dir === 0) {
      st.dir = correct ? 1 : -1;
      if (!correct) st.misses = 1;
    } else if (st.dir === 1) {
      st.misses = correct ? 0 : st.misses + 1;
      if (st.misses >= 2) st.done = true;
    } else if (correct) {
      st.done = true;
    }
    st.i += st.dir;
    if (st.i < 0 || st.i >= n) st.done = true;
    return pl;
  }

  // Starting mastery for every tested subject, from the placement answers.
  function placementResult(pl) {
    var skills = {};
    pl.subjects.forEach(function (subj) {
      var list = subjectSkills(subj), st = pl.state[subj], best = -1, asked = {};
      st.answers.forEach(function (a) { asked[a.i] = a.correct; if (a.correct && a.i > best) best = a.i; });
      list.forEach(function (s, i) {
        if (i in asked) skills[s.id] = { p: asked[i] ? 0.85 : 0.15, seen: 1, correct: asked[i] ? 1 : 0, last: 0 };
        else if (i < best) skills[s.id] = { p: 0.85, seen: 0, correct: 0, last: 0 };
      });
    });
    return skills;
  }

  function checkAnswer(item, given) { return String(given).trim().toLowerCase() === String(item.answer).toLowerCase(); }

  /* ---------------- reports for parents ---------------- */

  function summary(learner, log, now) {
    now = now || Date.now();
    var week = now - 7 * 864e5;
    var recent = (log || []).filter(function (e) { return e.t >= week; });
    var bySubject = {};
    ["math", "reading"].forEach(function (subj) {
      var skills = SKILLS.filter(function (s) { return s.subject === subj; }).map(function (s) {
        var st = getState(learner, s.id);
        return { id: s.id, title: s.title, status: status(learner, s.id), p: st.p, seen: st.seen, correct: st.correct };
      });
      var r = recent.filter(function (e) { return BY_ID[e.skill] && BY_ID[e.skill].subject === subj && e.first && e.mode !== "placement"; });
      bySubject[subj] = {
        skills: skills,
        mastered: skills.filter(function (s) { return s.status === "mastered"; }).length,
        total: skills.length,
        weekAnswered: r.length,
        weekAccuracy: r.length ? Math.round(100 * r.filter(function (e) { return e.correct; }).length / r.length) : null,
        next: (skills.filter(function (s) { return s.status === "learning" || s.status === "ready"; })[0] || {}).title || null,
        struggling: skills.filter(function (s) { return s.status === "learning" && s.seen >= 6 && s.p < 0.5; }).map(function (s) { return s.title; })
      };
    });
    var days = {};
    recent.forEach(function (e) { days[new Date(e.t).toDateString()] = true; });
    return { subjects: bySubject, daysThisWeek: Object.keys(days).length, answeredThisWeek: recent.length };
  }

  // Seeded random numbers (mulberry32), so a lesson can be replayed exactly from its seed.
  function rngFrom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var api = {
    SKILLS: SKILLS, byId: BY_ID, MASTERED: MASTERED, UNLOCK: UNLOCK,
    update: update, guessRate: guessRate, status: status, getState: getState, nextSkill: nextSkill,
    nextItem: nextItem, newPlacement: newPlacement, placementNext: placementNext, placementRecord: placementRecord, placementResult: placementResult,
    checkAnswer: checkAnswer, summary: summary, rngFrom: rngFrom,
    _banks: { CVC: CVC, BLENDS: BLENDS, INITIAL: INITIAL, RHYMES: RHYMES, SIGHT: SIGHT, SENTENCES: SENTENCES }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Primer = api;
})(this);
