// Primer tutoring engine. Everything that decides what a child sees lives here:
// skills and their prerequisites, question generators, interest themes, explanations in three
// styles, mastery tracking, confusion detection, the level check, parent reports, alerts,
// at-home activities, time limits and the safety filter for AI-written text.
// No DOM, no network, no randomness of its own (pass an rng), so it is unit-tested in Node.
(function (root) {
  "use strict";

  /* ======================= content ======================= */

  var NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  var ALPHABET = "abcdefghijklmnopqrstuvwxyz".split("");

  // Interest themes: the things a child counts, the words they read and the friend in their stories.
  var THEMES = {
    animals: { label: "Animals", icon: "🐾", friend: "Pip the puppy",
      things: [["🐶", "puppy", "puppies"], ["🐱", "kitten", "kittens"], ["🐰", "bunny", "bunnies"], ["🐸", "frog", "frogs"], ["🐻", "bear", "bears"]],
      words: ["cat", "dog", "pig", "fox", "bat", "hen", "rat", "bug", "duck", "frog", "crab", "fish", "chick"],
      sentences: [["I can see a dog.", "🐶"], ["The cat is on the bed.", "🐱"], ["The duck is in the pond.", "🦆"], ["The frog can jump.", "🐸"], ["The fox ran to the box.", "🦊"], ["The hen sat on an egg.", "🐔"]] },
    space: { label: "Space", icon: "🚀", friend: "Astro the robot",
      things: [["🚀", "rocket", "rockets"], ["⭐", "star", "stars"], ["🪐", "planet", "planets"], ["🌙", "moon", "moons"], ["👽", "alien", "aliens"]],
      words: ["sun", "star", "jet"],
      sentences: [["The rocket goes up.", "🚀"], ["I can see the moon.", "🌙"], ["A star is in the sky.", "⭐"], ["The sun is hot.", "☀️"], ["The alien is green.", "👽"]] },
    food: { label: "Food", icon: "🍓", friend: "Chef Bun",
      things: [["🍎", "apple", "apples"], ["🍓", "strawberry", "strawberries"], ["🍪", "cookie", "cookies"], ["🍌", "banana", "bananas"], ["🧁", "cupcake", "cupcakes"]],
      words: ["cup", "jam", "milk", "egg", "bun", "nut"],
      sentences: [["I like a red apple.", "🍎"], ["The cake is big.", "🎂"], ["I have a cup of milk.", "🥛"], ["The egg is in a pan.", "🍳"], ["I can eat a banana.", "🍌"]] },
    vehicles: { label: "Things that go", icon: "🚗", friend: "Zoom the car",
      things: [["🚗", "car", "cars"], ["🚌", "bus", "buses"], ["🚂", "train", "trains"], ["🚲", "bike", "bikes"], ["🚜", "tractor", "tractors"]],
      words: ["bus", "van", "ship", "jet", "cab"],
      sentences: [["The bus is red.", "🚌"], ["The train is on the track.", "🚂"], ["I ride my bike.", "🚲"], ["I see a big ship.", "🚢"], ["The car can go fast.", "🚗"]] },
    dinosaurs: { label: "Dinosaurs", icon: "🦖", friend: "Rex the dinosaur",
      things: [["🦖", "T. rex", "T. rexes"], ["🦕", "dinosaur", "dinosaurs"], ["🥚", "egg", "eggs"], ["🦴", "bone", "bones"], ["🌋", "volcano", "volcanoes"]],
      words: ["egg", "rex", "big", "dig"],
      sentences: [["The dinosaur is big.", "🦖"], ["An egg is in the nest.", "🥚"], ["The dog can dig up a bone.", "🦴"], ["The long neck can eat a leaf.", "🦕"]] },
    sports: { label: "Sports", icon: "⚽", friend: "Coach Kit",
      things: [["⚽", "ball", "balls"], ["🏀", "basketball", "basketballs"], ["🎾", "tennis ball", "tennis balls"], ["🏅", "medal", "medals"], ["🥅", "goal", "goals"]],
      words: ["net", "run", "hop", "bat", "kick"],
      sentences: [["I can kick the ball.", "⚽"], ["The ball is in the net.", "🥅"], ["I got a medal.", "🏅"], ["We can run fast.", "🏃"]] },
    nature: { label: "Nature", icon: "🌼", friend: "Bee the bee",
      things: [["🌼", "flower", "flowers"], ["🐞", "ladybird", "ladybirds"], ["🦋", "butterfly", "butterflies"], ["🍄", "mushroom", "mushrooms"], ["🌳", "tree", "trees"]],
      words: ["sun", "bug", "log", "web", "bee"],
      sentences: [["The bee is on the flower.", "🐝"], ["The tree is tall.", "🌳"], ["A frog sat on a log.", "🐸"], ["The bug is red.", "🐞"], ["I can see a rainbow.", "🌈"]] }
  };
  var THEME_IDS = Object.keys(THEMES);

  var CVC = [
    ["cat", "🐱"], ["dog", "🐶"], ["pig", "🐷"], ["sun", "☀️"], ["bus", "🚌"], ["bed", "🛏️"], ["hat", "🎩"], ["cup", "☕"],
    ["fox", "🦊"], ["box", "📦"], ["bat", "🦇"], ["web", "🕸️"], ["map", "🗺️"], ["pen", "🖊️"], ["bug", "🐛"], ["hen", "🐔"],
    ["leg", "🦵"], ["van", "🚐"], ["rat", "🐀"], ["jet", "🛩️"], ["egg", "🥚"], ["net", "🥅"], ["log", "🪵"], ["nut", "🥜"]
  ];
  var BLENDS = [
    ["fish", "🐟"], ["ship", "🚢"], ["duck", "🦆"], ["sock", "🧦"], ["bath", "🛁"], ["shell", "🐚"], ["frog", "🐸"], ["crab", "🦀"],
    ["drum", "🥁"], ["star", "⭐"], ["flag", "🚩"], ["tent", "⛺"], ["milk", "🥛"], ["hand", "✋"], ["clock", "🕐"], ["chick", "🐤"], ["kick", "🦵"]
  ];
  // First-sound words: vowels use short-vowel words so the first sound is the letter's usual sound.
  var INITIAL = [
    ["apple", "🍎"], ["ball", "⚽"], ["cat", "🐱"], ["dog", "🐶"], ["egg", "🥚"], ["fish", "🐟"], ["goat", "🐐"], ["hat", "🎩"],
    ["juice", "🧃"], ["kite", "🪁"], ["lion", "🦁"], ["moon", "🌙"], ["nose", "👃"], ["octopus", "🐙"], ["pig", "🐷"], ["queen", "👑"],
    ["rabbit", "🐇"], ["sun", "☀️"], ["tree", "🌳"], ["umbrella", "☂️"], ["van", "🚐"], ["whale", "🐳"], ["zebra", "🦓"]
  ];
  var RHYMES = [
    ["cat", "hat", "bat", "rat", "mat"], ["dog", "log", "frog", "fog"], ["pig", "wig", "big", "dig"], ["sun", "bun", "run", "fun"],
    ["bed", "red", "fed"], ["hen", "pen", "ten", "men"], ["cake", "lake", "snake", "bake"], ["star", "car", "jar", "far"], ["bee", "tree", "see", "free"]
  ];
  var SIGHT = ["the", "and", "a", "to", "is", "in", "it", "you", "of", "he", "she", "was", "for", "on", "are",
    "with", "my", "we", "can", "see", "go", "said", "like", "have", "they", "here", "look", "come", "play", "big"];

  /* ======================= helpers ======================= */

  function int(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
  function shuffle(rng, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function repeat(emoji, n) { var s = []; for (var i = 0; i < n; i++) s.push(emoji); return s.join(" "); }
  function range(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; }
  function nw(n) { return NUMBER_WORDS[n] != null ? NUMBER_WORDS[n] : String(n); }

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

  // Context passed to every generator: { theme, easier }.
  function themeOf(ctx, rng) {
    var ids = ctx && ctx.interests && ctx.interests.length ? ctx.interests : THEME_IDS;
    return THEMES[ctx && ctx.themeId && THEMES[ctx.themeId] ? ctx.themeId : pick(rng, ids)] || THEMES.animals;
  }
  function nOpts(ctx, normal) { return ctx && ctx.easier ? Math.min(3, normal) : normal; }

  // Prefer words from the child's interests when the bank has some.
  function pickWord(rng, bank, ctx) {
    var t = ctx && ctx.theme;
    if (t && rng() < 0.6) {
      var fav = bank.filter(function (w) { return t.words.indexOf(w[0]) >= 0; });
      if (fav.length) return pick(rng, fav);
    }
    return pick(rng, bank);
  }

  /* ======================= skills ======================= */
  // Each skill: id, subject, title, needs (prerequisites), make(rng, ctx) -> item, activity (at-home idea).
  // Items carry `data` so explanations can be built for them in any style.

  var SKILLS = [
    /* ---- maths ---- */
    { id: "count5", subject: "math", title: "Count up to 5", needs: [],
      activity: "Count stairs, spoons or toys together, touching each one as you say the number.",
      make: function (rng, ctx) {
        var n = int(rng, 1, 5), th = ctx.theme.things[int(rng, 0, ctx.theme.things.length - 1)];
        return choiceItem({ prompt: "How many " + th[2] + "?", say: "How many " + th[2] + " can you count?", visual: repeat(th[0], n),
          options: choices(rng, n, [1, 2, 3, 4, 5], 3), answer: n, data: { type: "count", n: n, thing: th } });
      } },
    { id: "count10", subject: "math", title: "Count up to 10", needs: ["count5"],
      activity: "Line up 10 small things (pasta, coins). Count them, then take some away and count again.",
      make: function (rng, ctx) {
        var n = int(rng, 4, 10), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: "How many " + th[2] + "?", say: "How many " + th[2] + " can you count?", visual: repeat(th[0], n),
          options: choices(rng, n, nearNumbers(n, 1, 10), nOpts(ctx, 3)), answer: n, data: { type: "count", n: n, thing: th } });
      } },
    { id: "numerals20", subject: "math", title: "Recognise numbers to 20", needs: ["count10"],
      activity: "Spot numbers on doors, buses and price tags on a walk. Ask: is it bigger or smaller than 10?",
      make: function (rng, ctx) {
        var n = int(rng, 1, 20), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: "Tap the number " + nw(n) + ".", say: "Find the number " + nw(n),
          options: choices(rng, n, nearNumbers(n, 0, 20).concat([n > 9 ? n % 10 : n + 10]), nOpts(ctx, 4)), answer: n,
          data: { type: "numeral", n: n, thing: th } });
      } },
    { id: "compare", subject: "math", title: "Which group has more", needs: ["count10"],
      activity: "Make two piles of grapes. Ask which has more, then check by pairing them up one to one.",
      make: function (rng, ctx) {
        var a = int(rng, 1, 9), b = int(rng, 1, 9);
        while (b === a) b = int(rng, 1, 9);
        var th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: "Which group has more?", say: "Which group has more " + th[2] + "?", visual: null,
          options: [{ label: repeat(th[0], a), value: "A" }, { label: repeat(th[0], b), value: "B" }], answer: a > b ? "A" : "B",
          data: { type: "compare", a: a, b: b, thing: th } });
      } },
    { id: "add5", subject: "math", title: "Add within 5 (with pictures)", needs: ["count5"],
      activity: "Hold up fingers: 2 on one hand, 1 on the other. How many altogether?",
      make: function (rng, ctx) {
        var a = int(rng, 1, 4), b = int(rng, 1, 5 - a), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: a + " + " + b + " = ?", say: nw(a) + " plus " + nw(b) + "?", visual: repeat(th[0], a) + "  ➕  " + repeat(th[0], b),
          options: choices(rng, a + b, nearNumbers(a + b, 0, 10), 3), answer: a + b, data: { type: "add", a: a, b: b, thing: th } });
      } },
    { id: "add10", subject: "math", title: "Add within 10", needs: ["add5", "count10"],
      activity: "Roll two dice and add the dots. Count on from the bigger number.",
      make: function (rng, ctx) {
        var a = int(rng, 1, 9), b = int(rng, 1, 10 - a), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: a + " + " + b + " = ?", say: nw(a) + " plus " + nw(b) + "?",
          visual: ctx.easier ? repeat(th[0], a) + "  ➕  " + repeat(th[0], b) : null,
          options: choices(rng, a + b, nearNumbers(a + b, 0, 12), nOpts(ctx, 4)), answer: a + b, data: { type: "add", a: a, b: b, thing: th } });
      } },
    { id: "sub10", subject: "math", title: "Subtract within 10", needs: ["add10"],
      activity: "Put 8 crackers on a plate, eat 3, and count what's left. Say it as 8 take away 3.",
      make: function (rng, ctx) {
        var a = int(rng, 2, 10), b = int(rng, 1, a - 1), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: a + " − " + b + " = ?", say: nw(a) + " take away " + nw(b) + "?",
          visual: ctx.easier ? repeat(th[0], a - b) + " " + repeat("❌", b) : null,
          options: choices(rng, a - b, nearNumbers(a - b, 0, 10), nOpts(ctx, 4)), answer: a - b, data: { type: "sub", a: a, b: b, thing: th } });
      } },
    { id: "bonds10", subject: "math", title: "Number bonds to 10", needs: ["add10"],
      activity: "Play 'make 10' with fingers: you show 6, they show how many more make 10.",
      make: function (rng, ctx) {
        var a = int(rng, 1, 9), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: a + " + ? = 10", say: nw(a) + " plus what makes ten?",
          visual: ctx.easier ? repeat("🟦", a) + " " + repeat("⬜", 10 - a) : null,
          options: choices(rng, 10 - a, nearNumbers(10 - a, 0, 10), nOpts(ctx, 4)), answer: 10 - a, data: { type: "bond", a: a, thing: th } });
      } },
    { id: "add20", subject: "math", title: "Add within 20", needs: ["bonds10"],
      activity: "Add up the prices of two small things when shopping (e.g. 8p + 5p). Make 10 first.",
      make: function (rng, ctx) {
        var a = int(rng, 5, 15), b = int(rng, 2, 20 - a), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: a + " + " + b + " = ?", say: nw(a) + " plus " + nw(b) + "?",
          options: choices(rng, a + b, nearNumbers(a + b, 0, 25), nOpts(ctx, 4)), answer: a + b, data: { type: "add", a: a, b: b, thing: th } });
      } },
    { id: "sub20", subject: "math", title: "Subtract within 20", needs: ["add20", "sub10"],
      activity: "Count backwards from 20 together while doing jumping jacks, then try counting back in 2s.",
      make: function (rng, ctx) {
        var a = int(rng, 11, 20), b = int(rng, 2, a - 1), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: a + " − " + b + " = ?", say: nw(a) + " take away " + nw(b) + "?",
          options: choices(rng, a - b, nearNumbers(a - b, 0, 20), nOpts(ctx, 4)), answer: a - b, data: { type: "sub", a: a, b: b, thing: th } });
      } },
    { id: "placevalue", subject: "math", title: "Tens and ones", needs: ["add20"],
      activity: "Bundle straws or sticks into tens with a rubber band. Show 34 as 3 bundles and 4 loose ones.",
      make: function (rng, ctx) {
        var t = int(rng, 1, 9), o = int(rng, 0, 9), n = t * 10 + o, th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: "How many tens are in " + n + "?", say: "How many tens are in " + n + "?",
          visual: repeat("🔟", t) + (o ? " " + repeat("▪️", o) : ""),
          options: choices(rng, t, [o, t + 1, t - 1, n].filter(function (x) { return x >= 0; }), nOpts(ctx, 4)), answer: t,
          data: { type: "place", t: t, o: o, n: n, thing: th } });
      } },
    { id: "times", subject: "math", title: "Times tables 2, 5 and 10", needs: ["placevalue"],
      activity: "Count pairs of socks in 2s, fingers in 5s and toes in 10s.",
      make: function (rng, ctx) {
        var a = pick(rng, [2, 5, 10]), b = int(rng, 1, 10), th = pick(rng, ctx.theme.things);
        return choiceItem({ prompt: a + " × " + b + " = ?", say: a + " times " + b + "?",
          options: choices(rng, a * b, [a * (b + 1), a * (b - 1), a + b, a * b + 1].filter(function (x) { return x >= 0; }), nOpts(ctx, 4)), answer: a * b,
          data: { type: "times", a: a, b: b, thing: th } });
      } },

    /* ---- reading, phonics and writing ---- */
    { id: "letters", subject: "reading", title: "Letter names", needs: [],
      activity: "Sing the alphabet song while pointing at letters on a cereal box.",
      make: function (rng, ctx) {
        var l = pick(rng, ALPHABET), w = INITIAL.filter(function (x) { return x[0].charAt(0) === l; })[0];
        return choiceItem({ prompt: "Find the letter " + l.toUpperCase() + ".", say: "Find the letter " + l.toUpperCase(),
          options: choices(rng, l.toUpperCase(), ALPHABET.map(function (x) { return x.toUpperCase(); }), nOpts(ctx, 4)), answer: l.toUpperCase(),
          data: { type: "letter", letter: l, word: w } });
      } },
    { id: "firstsound", subject: "reading", title: "First sounds (phonics)", needs: ["letters"],
      activity: "Play I-spy with sounds: 'I spy something beginning with mmm'.",
      make: function (rng, ctx) {
        var w = pick(rng, INITIAL), first = w[0].charAt(0);
        return choiceItem({ prompt: "What does " + w[0] + " start with?", say: "What letter does " + w[0] + " start with?", visual: w[1],
          options: choices(rng, first, ALPHABET, nOpts(ctx, 4)), answer: first, data: { type: "first", word: w, letter: first } });
      } },
    { id: "lowercase", subject: "reading", title: "Capital and small letters", needs: ["letters"],
      activity: "Write capital letters on one set of cards and small letters on another. Play snap.",
      make: function (rng, ctx) {
        var l = pick(rng, ALPHABET), w = INITIAL.filter(function (x) { return x[0].charAt(0) === l; })[0];
        return choiceItem({ prompt: "Which small letter matches " + l.toUpperCase() + "?", say: "Find the small letter for " + l.toUpperCase(),
          options: choices(rng, l, ALPHABET, nOpts(ctx, 4)), answer: l, data: { type: "case", letter: l, word: w } });
      } },
    { id: "readcvc", subject: "reading", title: "Blend and read 3-letter words", needs: ["firstsound", "lowercase"],
      activity: "Say a word in sounds ('c-a-t') and let your child shout the whole word. Then swap.",
      make: function (rng, ctx) {
        var w = pickWord(rng, CVC, ctx);
        var pool = CVC.map(function (x) { return x[0]; }).filter(function (x) { return x !== w[0]; });
        pool.sort(function (x, y) { return overlap(y, w[0]) - overlap(x, w[0]); });
        return choiceItem({ prompt: "Which word is this?", say: "Which word matches the picture?", visual: w[1],
          options: choices(rng, w[0], pool.slice(0, 5), 3), answer: w[0], data: { type: "word", word: w } });
      } },
    { id: "spellcvc", subject: "reading", title: "Write 3-letter words", needs: ["readcvc"],
      activity: "Write a 3-letter word with a finger in sand, flour or on a steamy window.",
      make: function (rng, ctx) { return buildItem(rng, pickWord(rng, CVC, ctx), ctx.easier ? 1 : 2); } },
    { id: "sight", subject: "reading", title: "Sight words", needs: ["readcvc"],
      activity: "Stick 3 sight words on the fridge this week. Read them together every breakfast.",
      make: function (rng, ctx) {
        var w = pick(rng, SIGHT);
        return choiceItem({ prompt: "Tap the word you hear.", say: w, visual: "🔊",
          options: choices(rng, w, SIGHT, nOpts(ctx, 4)), answer: w, data: { type: "sight", text: w } });
      } },
    { id: "rhyme", subject: "reading", title: "Rhyming words", needs: ["readcvc"],
      activity: "Read rhyming books (e.g. Dr. Seuss) and pause before the rhyme so they can fill it in.",
      make: function (rng, ctx) {
        var fam = pick(rng, RHYMES), pair = shuffle(rng, fam).slice(0, 2), others = [];
        RHYMES.forEach(function (f) { if (f !== fam) others = others.concat(f); });
        return choiceItem({ prompt: "Which word rhymes with " + pair[0] + "?", say: "Which word rhymes with " + pair[0] + "?",
          options: choices(rng, pair[1], others, 3), answer: pair[1], data: { type: "rhyme", a: pair[0], b: pair[1] } });
      } },
    { id: "spellblend", subject: "reading", title: "Write longer words (sh, ch, ck, blends)", needs: ["spellcvc"],
      activity: "Make a shopping list together. Let them write the short words like 'milk' and 'fish'.",
      make: function (rng, ctx) { return buildItem(rng, pickWord(rng, BLENDS, ctx), ctx.easier ? 1 : 2); } },
    { id: "sentences", subject: "reading", title: "Read and understand sentences", needs: ["sight", "readcvc"],
      activity: "Read a picture book page together. Ask 'what happened?' and 'how do you know?'.",
      make: function (rng, ctx) {
        var s = pick(rng, ctx.theme.sentences), pool = [];
        THEME_IDS.forEach(function (id) { THEMES[id].sentences.forEach(function (x) { pool.push(x[1]); }); });
        return choiceItem({ prompt: s[0], say: null, visual: null,
          options: choices(rng, s[1], pool, 3).map(function (e) { return { label: e, value: e }; }), answer: s[1],
          data: { type: "sentence", text: s[0], emoji: s[1] } });
      } },
    { id: "writesentence", subject: "reading", title: "Build a sentence", needs: ["sentences"],
      activity: "Ask your child to tell you a sentence about their day. Write it, cut up the words, and rebuild it together.",
      make: function (rng, ctx) {
        var s = pick(rng, ctx.theme.sentences), words = s[0].replace(/\.$/, "").split(" ");
        return { kind: "order", prompt: "Put the words in order.", say: "Build the sentence: " + s[0], visual: s[1],
          tiles: shuffle(rng, words), answer: words.join(" "), data: { type: "order", text: s[0], words: words, emoji: s[1] } };
      } }
  ];

  function overlap(a, b) { var n = 0; for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) n++; return n; }

  function buildItem(rng, w, extra) {
    var letters = w[0].split("");
    var spare = shuffle(rng, ALPHABET.filter(function (l) { return letters.indexOf(l) < 0; })).slice(0, extra);
    return { kind: "build", prompt: "Spell the word.", say: "Spell " + w[0], visual: w[1],
      tiles: shuffle(rng, letters.concat(spare)), answer: w[0], data: { type: "spell", word: w } };
  }

  var BY_ID = {};
  SKILLS.forEach(function (s, i) { s.order = i; BY_ID[s.id] = s; });

  // Make a question for a skill. ctx: { interests, themeId, easier }.
  function makeItem(skill, rng, ctx) {
    var c = { interests: ctx && ctx.interests, themeId: ctx && ctx.themeId, easier: !!(ctx && ctx.easier) };
    c.theme = themeOf(c, rng);
    var item = skill.make(rng, c);
    item.skill = skill.id;
    item.theme = c.theme === THEMES[c.themeId] ? c.themeId : themeIdOf(c.theme);
    item.easier = c.easier;
    return item;
  }
  function themeIdOf(t) { for (var i = 0; i < THEME_IDS.length; i++) if (THEMES[THEME_IDS[i]] === t) return THEME_IDS[i]; return "animals"; }

  /* ======================= explanations in three styles ======================= */
  // visual: a picture that shows the idea. story: the child's theme friend acts it out.
  // steps: a short step-by-step method. reveal=true also gives the answer (used when re-teaching).

  var STYLES = ["visual", "story", "steps"];
  var STYLE_LABEL = { visual: "pictures", story: "stories", steps: "step-by-step" };

  function explain(item, style, reveal) {
    var d = item.data || {}, th = THEMES[item.theme] || THEMES.animals, f = th.friend;
    var e = (EXPLAIN[d.type] || EXPLAIN.generic)(d, style, f, item);
    var ans = answerText(item);
    if (reveal && e.answer !== false) e.text += " " + (e.answer || "The answer is " + ans + ".");
    e.style = style;
    e.say = e.say || e.text;
    return e;
  }

  function answerText(item) {
    if (item.kind !== "choice") return item.answer;
    var o = item.options.filter(function (x) { return x.value === item.answer; })[0];
    return o ? o.label : item.answer;
  }

  function seq(a, b) { return range(a, b).join(", "); }

  var EXPLAIN = {
    count: function (d, s, f) {
      var t = d.thing;
      if (s === "visual") return { text: "Each one gets a number. The last number is how many.", visual: range(1, d.n).map(function (i) { return t[0] + i; }).join(" "), answer: "There are " + d.n + "." };
      if (s === "story") return { text: f + " lines up the " + t[2] + " and taps each one: " + seq(1, Math.min(d.n, 3)) + "… Tap them with " + f + "!", answer: f + " counted " + d.n + "!" };
      return { text: "1. Touch the first one and say 1. 2. Move to the next and say the next number. 3. The last number you say is how many.", answer: "1 to " + d.n + ", so there are " + d.n + "." };
    },
    numeral: function (d, s, f) {
      var digits = String(d.n).split("");
      if (s === "visual") return { text: nw(d.n) + " looks like this:", visual: String(d.n) + "  =  " + repeat("•", Math.min(d.n, 20)) };
      if (s === "story") return { text: f + " has " + many(d.n, d.thing) + ". " + f + " writes the number on a sign: " + d.n + "." };
      return { text: digits.length > 1 ? "1. " + nw(d.n) + " is a teen or twenty number. 2. It starts with " + digits[0] + ". 3. Then comes " + digits[1] + ": " + d.n + "." : "1. Say " + nw(d.n) + ". 2. It is written with one digit: " + d.n + ".", answer: false };
    },
    compare: function (d, s, f) {
      var t = d.thing;
      if (s === "visual") return { text: "Line them up. The longer line has more.", visual: repeat(t[0], d.a) + "\n" + repeat(t[0], d.b), answer: (d.a > d.b ? "The first" : "The second") + " group has more." };
      if (s === "story") return { text: "Two teams of " + t[2] + " want to play with " + f + ". Each one needs a partner. Which team has some left over?", answer: (d.a > d.b ? "The first" : "The second") + " team has more." };
      return { text: "1. Count the first group. 2. Count the second group. 3. The bigger number is more.", answer: "It's " + d.a + " and " + d.b + ", so the " + (d.a > d.b ? "first" : "second") + " group has more." };
    },
    add: function (d, s, f) {
      var t = d.thing;
      if (s === "visual") return { text: "Put them together and count them all.", visual: repeat(t[0], d.a) + "  ➕  " + repeat(t[0], d.b), answer: "That's " + (d.a + d.b) + " altogether." };
      if (s === "story") return { text: f + " has " + many(d.a, t) + ". " + cap(nw(d.b)) + " more " + (d.b === 1 ? "comes" : "come") + " to play. How many are there now?", answer: "Now there are " + (d.a + d.b) + "!" };
      return { text: "1. Start at the bigger number, " + Math.max(d.a, d.b) + ". 2. Count on " + Math.min(d.a, d.b) + " more on your fingers.", answer: seq(Math.max(d.a, d.b) + 1, d.a + d.b) + ". So " + d.a + " + " + d.b + " = " + (d.a + d.b) + "." };
    },
    sub: function (d, s, f) {
      var t = d.thing;
      if (s === "visual") return { text: "Cross out the ones that go away. Count what's left.", visual: repeat(t[0], d.a - d.b) + " " + repeat("❌", d.b), answer: (d.a - d.b) + " are left." };
      if (s === "story") return { text: f + " has " + many(d.a, t) + ". " + cap(nw(d.b)) + (d.b === 1 ? " goes" : " go") + " home for a nap. How many are still playing?", answer: (d.a - d.b) + " are still playing." };
      return { text: "1. Start at " + d.a + ". 2. Count back " + d.b + " steps.", answer: seq(d.a - d.b, d.a - 1).split(", ").reverse().join(", ") + ". So " + d.a + " − " + d.b + " = " + (d.a - d.b) + "." };
    },
    bond: function (d, s, f) {
      if (s === "visual") return { text: "Fill up the ten frame. How many empty boxes?", visual: repeat("🟦", d.a) + " " + repeat("⬜", 10 - d.a), answer: (10 - d.a) + " empty boxes." };
      if (s === "story") return { text: f + " needs 10 " + d.thing[2] + " for a party and has " + nw(d.a) + ". How many more does " + f.split(" ")[0] + " need?", answer: f.split(" ")[0] + " needs " + (10 - d.a) + " more." };
      return { text: "1. Start at " + d.a + ". 2. Count up to 10 on your fingers. 3. Count the fingers you used.", answer: seq(d.a + 1, 10) + ": that's " + (10 - d.a) + "." };
    },
    place: function (d, s, f) {
      if (s === "visual") return { text: "Each 🔟 is a bag of ten. Count the bags.", visual: repeat("🔟", d.t) + (d.o ? " " + repeat("▪️", d.o) : ""), answer: d.t + " bags of ten." };
      if (s === "story") return { text: f + " packs " + d.thing[2] + " into boxes of 10. " + d.n + " " + d.thing[2] + " fill some boxes and leave " + d.o + " over. How many full boxes?", answer: d.t + " full boxes." };
      return { text: "1. Look at " + d.n + ". 2. The left digit tells the tens. 3. The right digit tells the ones.", answer: "So " + d.n + " is " + d.t + " tens and " + d.o + " ones." };
    },
    times: function (d, s, f) {
      if (s === "visual") return { text: d.b + " groups of " + d.a + ":", visual: range(1, Math.min(d.b, 10)).map(function () { return "(" + repeat("•", d.a) + ")"; }).join(" ") };
      if (s === "story") return { text: f + " has " + d.b + (d.b === 1 ? " bag" : " bags") + " with " + d.a + " " + d.thing[2] + " in each. Count them in " + d.a + "s!" };
      return { text: "Count in " + d.a + "s, " + d.b + " times:", answer: range(1, d.b).map(function (i) { return i * d.a; }).join(", ") + ". So " + d.a + " × " + d.b + " = " + d.a * d.b + "." };
    },
    letter: function (d, s, f) {
      var L = d.letter.toUpperCase();
      if (s === "visual") return { text: "This is " + L + ":", visual: L + " " + d.letter + (d.word ? "  " + d.word[1] : ""), answer: false };
      if (s === "story") return { text: f + " found a letter " + L + "! " + L + " is for " + (d.word ? d.word[0] + " " + d.word[1] : L) + ".", answer: false };
      return { text: "1. Look at the shape of " + L + ". 2. Find the button with the same shape. 3. Say its name: " + L + ".", answer: false };
    },
    "case": function (d, s, f) {
      var L = d.letter.toUpperCase();
      if (s === "visual") return { text: "Big " + L + " and small " + d.letter + " are the same letter.", visual: L + " → " + d.letter, answer: false };
      if (s === "story") return { text: "Big " + L + " is the grown-up, and small " + d.letter + " is the baby. They go everywhere together, like " + f + "!", answer: false };
      return { text: "1. Say the letter name, " + L + ". 2. Find the small letter with the same name: " + d.letter + ".", answer: false };
    },
    first: function (d, s, f) {
      var w = d.word[0];
      if (s === "visual") return { text: "Listen to the very start of the word.", visual: d.word[1] + " " + w.charAt(0).toUpperCase() + w.slice(1).replace(/./g, "·"), answer: w + " starts with " + d.letter + "." };
      if (s === "story") return { text: f + " says '" + w + "' very slowly: " + w.charAt(0) + "… " + w.charAt(0) + "… " + w + "!", answer: "The first sound is " + d.letter + "." };
      return { text: "1. Say '" + w + "' slowly. 2. Stop after the first sound. 3. Which letter makes that sound?", answer: w + " starts with " + d.letter + "." };
    },
    word: function (d, s, f) {
      var w = d.word[0];
      if (s === "visual") return { text: "Look at each letter, left to right.", visual: d.word[1] + "  " + w.split("").join(" "), answer: "It says " + w + "." };
      if (s === "story") return { text: f + " sings the sounds: " + w.split("").join("… ") + "… then squishes them together!", answer: "It's " + w + "!" };
      return { text: "1. Say each sound: " + w.split("").join(" - ") + ". 2. Say them faster. 3. Blend them into one word.", answer: "The word is " + w + "." };
    },
    spell: function (d, s, f) {
      var w = d.word[0];
      if (s === "visual") return { text: "Here are the sounds in order:", visual: d.word[1] + "  " + w.split("").map(function () { return "_"; }).join(" "), answer: "It's spelled " + w.split("").join(" - ") + "." };
      if (s === "story") return { text: f + " wants to write '" + w + "' on a card. Say it slowly together and write each sound you hear.", answer: "It's spelled " + w.split("").join(" - ") + "." };
      return { text: "1. Say '" + w + "' slowly. 2. Find the first sound's letter. 3. Then the next, until the end.", answer: "It's " + w.split("").join(", ") + "." };
    },
    sight: function (d, s, f) {
      if (s === "visual") return { text: "Look carefully at this word:", visual: d.text, answer: false };
      if (s === "story") return { text: "'" + d.text + "' is one of " + f + "'s 'look and say' words. You can't sound it out, so we learn its shape.", answer: "The word is '" + d.text + "'." };
      return { text: "1. Look at the word. 2. Say it. 3. Spell it: " + d.text.split("").join(" - ") + ". 4. Say it again.", answer: false };
    },
    rhyme: function (d, s, f) {
      var end = d.a.slice(-Math.min(3, d.a.length - 1));
      if (s === "visual") return { text: "Rhymes end the same way:", visual: d.a + " · " + d.b, answer: d.a + " and " + d.b + " rhyme." };
      if (s === "story") return { text: f + " likes silly songs where the ends match: " + d.a + ", " + d.b + "! Which one sounds like '" + end + "' at the end?", answer: d.b + " rhymes with " + d.a + "." };
      return { text: "1. Say '" + d.a + "'. 2. Say each word. 3. Pick the one that ends with the same sound.", answer: d.b + " rhymes with " + d.a + "." };
    },
    sentence: function (d, s, f) {
      if (s === "visual") return { text: "Find the most important word, then find its picture.", answer: "The picture is " + d.emoji + "." };
      if (s === "story") return { text: f + " reads it out loud: '" + d.text + "' What would that look like?", say: d.text + " What would that look like?", answer: "It's " + d.emoji + "." };
      return { text: "1. Read one word at a time. 2. Point at each word. 3. Ask: who or what is it about?", answer: "It's about " + d.emoji + "." };
    },
    order: function (d, s, f) {
      if (s === "visual") return { text: "Sentences start with a capital letter and end with a dot.", visual: d.emoji + "  " + d.words[0] + " …", answer: "It goes: " + d.text };
      if (s === "story") return { text: f + " says the sentence out loud: '" + d.text + "' Listen for the first word.", say: d.text, answer: false };
      return { text: "1. Find the word with a capital letter. That goes first. 2. Say the sentence and add the next word you hear.", answer: "It goes: " + d.text };
    },
    generic: function () { return { text: "Let's look at it together, one step at a time." }; }
  };
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function many(n, t) { return nw(n) + " " + (n === 1 ? t[1] : t[2]); }

  /* ======================= learning the child ======================= */

  // Which explanation style helps this child most: tried/worked counts per style.
  // Picks the best one (Beta(1,1) mean), but sometimes tries the least-used to keep learning.
  function pickStyle(learner, exclude, rng) {
    var st = learner.styles || {}, options = STYLES.filter(function (s) { return s !== exclude; });
    var least = options.slice().sort(function (a, b) { return ((st[a] || {}).tried || 0) - ((st[b] || {}).tried || 0); })[0];
    if (rng && rng() < 0.2) return least;
    return options.slice().sort(function (a, b) { return styleScore(st[b]) - styleScore(st[a]); })[0];
  }
  function styleScore(s) { s = s || {}; return ((s.worked || 0) + 1) / ((s.tried || 0) + 2); }
  function recordStyle(learner, style, worked) {
    learner.styles = learner.styles || {};
    var s = learner.styles[style] || (learner.styles[style] = { tried: 0, worked: 0 });
    s.tried++; if (worked) s.worked++;
  }
  function bestStyle(learner) {
    var st = learner.styles || {}, tried = STYLES.filter(function (s) { return st[s] && st[s].tried >= 3; });
    if (!tried.length) return null;
    tried.sort(function (a, b) { return styleScore(st[b]) - styleScore(st[a]); });
    return { style: tried[0], label: STYLE_LABEL[tried[0]], worked: st[tried[0]].worked, tried: st[tried[0]].tried };
  }

  // The child's usual answer time, from their recent first attempts.
  function paceMs(log) {
    var t = (log || []).filter(function (e) { return e.first && e.ms > 0; }).slice(-40).map(function (e) { return e.ms; }).sort(function (a, b) { return a - b; });
    return t.length >= 5 ? t[Math.floor(t.length / 2)] : null;
  }
  function speed(ms, pace) {
    if (!pace || !ms) return "normal";
    if (ms > Math.max(12000, pace * 2.5)) return "slow";
    if (ms < pace * 0.6) return "fast";
    return "normal";
  }
  // Confused = wrong, or right but very slow (likely guessed or unsure).
  function isConfused(correct, ms, pace) { return !correct || speed(ms, pace) === "slow"; }

  /* ======================= mastery (Bayesian Knowledge Tracing) ======================= */

  var P_INIT = 0.1, P_LEARN = 0.2, P_SLIP = 0.1;
  var MASTERED = 0.95, UNLOCK = 0.8;

  function guessRate(item) {
    if (item && item.kind === "choice" && item.options) return 1 / item.options.length;
    return 0.02;
  }
  function newSkillState() { return { p: P_INIT, seen: 0, correct: 0, last: 0, misses: 0 }; }

  // speedTag: "slow" right answers count as weaker evidence (half the update);
  // "fast" right answers count fully. Wrong answers always count fully.
  function update(state, correct, guess, now, speedTag) {
    var p = state.p, g = guess == null ? 0.25 : guess;
    var post = correct ? p * (1 - P_SLIP) / (p * (1 - P_SLIP) + (1 - p) * g)
                       : p * P_SLIP / (p * P_SLIP + (1 - p) * (1 - g));
    var next = post + (1 - post) * P_LEARN;
    if (correct && speedTag === "slow") next = p + (next - p) / 2;
    return { p: Math.min(0.999, next), seen: (state.seen || 0) + 1, correct: (state.correct || 0) + (correct ? 1 : 0),
      last: now || Date.now(), misses: correct ? 0 : (state.misses || 0) + 1 };
  }

  function getState(learner, id) { return (learner.skills && learner.skills[id]) || newSkillState(); }

  function status(learner, id) {
    var s = BY_ID[id], st = getState(learner, id);
    if (st.p >= MASTERED) return "mastered";
    var open = s.needs.every(function (n) { return getState(learner, n).p >= UNLOCK; });
    return open ? (st.seen ? "learning" : "ready") : "locked";
  }

  // Choose the next skill to practise: the earliest unlocked, unmastered skill (sometimes the second),
  // and every 4th item a review of the mastered skill seen longest ago, so learning sticks.
  function nextSkill(learner, subject, turn, rng) {
    var list = SKILLS.filter(function (s) { return s.subject === subject; });
    var open = list.filter(function (s) { var x = status(learner, s.id); return x === "learning" || x === "ready"; });
    var mastered = list.filter(function (s) { return status(learner, s.id) === "mastered"; });
    if (mastered.length && (turn % 4 === 3 || !open.length)) {
      mastered.sort(function (a, b) { return getState(learner, a.id).last - getState(learner, b.id).last; });
      return mastered[0];
    }
    if (!open.length) return list[0];
    var first = open.slice(0, 2);
    return first.length > 1 && rng() < 0.3 ? first[1] : first[0];
  }

  // The next question in a lesson, picked one at a time so each answer shapes the next.
  // A skill the child just missed or answered slowly comes back easier (fewer choices, picture support).
  function nextItem(learner, turn, rng, avoidPrompt) {
    var subjects = learner.focus && learner.focus !== "both" ? [learner.focus] : ["math", "reading"];
    var subj = subjects[turn % subjects.length];
    var skill = nextSkill(learner, subj, Math.floor(turn / subjects.length), rng);
    var st = getState(learner, skill.id);
    var ctx = { interests: learner.interests, easier: (st.misses || 0) > 0 || !!st.slow };
    var item;
    for (var tries = 0; tries < 5; tries++) {
      item = makeItem(skill, rng, ctx);
      if (item.prompt + item.visual !== avoidPrompt) break;
    }
    return item;
  }

  // A fresh, easier question on the same skill, used straight after re-teaching.
  function followUp(learner, skillId, rng) {
    return makeItem(BY_ID[skillId], rng, { interests: learner.interests, easier: true });
  }

  /* ======================= level check (diagnostic) ======================= */

  var START_BY_AGE = { math: { 4: 0, 5: 0, 6: 4, 7: 6, 8: 8 }, reading: { 4: 0, 5: 1, 6: 2, 7: 4, 8: 6 } };

  function subjectSkills(subject) { return SKILLS.filter(function (s) { return s.subject === subject; }); }

  function newPlacement(age, subjects) {
    var a = Math.max(4, Math.min(8, Math.round(age || 5)));
    var pl = { subjects: subjects || ["math", "reading"], turn: 0, state: {} };
    pl.subjects.forEach(function (subj) {
      pl.state[subj] = { i: Math.min(START_BY_AGE[subj][a], subjectSkills(subj).length - 1), dir: 0, misses: 0, done: false, answers: [] };
    });
    return pl;
  }

  function placementNext(pl) {
    var open = pl.subjects.filter(function (s) { return !pl.state[s].done; });
    if (!open.length) return null;
    var subj = open[pl.turn % open.length];
    return { subject: subj, skill: subjectSkills(subj)[pl.state[subj].i] };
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

  function placementResult(pl) {
    var skills = {};
    pl.subjects.forEach(function (subj) {
      var list = subjectSkills(subj), st = pl.state[subj], best = -1, asked = {};
      st.answers.forEach(function (a) { asked[a.i] = a.correct; if (a.correct && a.i > best) best = a.i; });
      list.forEach(function (s, i) {
        if (i in asked) skills[s.id] = { p: asked[i] ? 0.85 : 0.15, seen: 1, correct: asked[i] ? 1 : 0, last: 0, misses: 0 };
        else if (i < best) skills[s.id] = { p: 0.85, seen: 0, correct: 0, last: 0, misses: 0 };
      });
    });
    return skills;
  }

  function checkAnswer(item, given) {
    return String(given).trim().toLowerCase().replace(/\s+/g, " ") === String(item.answer).toLowerCase();
  }

  /* ======================= parents: profile, reports, alerts, why ======================= */

  var DAY = 864e5;
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function masteredCount(learner, subject) {
    return SKILLS.filter(function (s) { return s.subject === subject && status(learner, s.id) === "mastered"; }).length;
  }

  // Current level per subject: the highest mastered skill, and the one being worked on.
  function level(learner, subject) {
    var list = subjectSkills(subject), top = null, working = null;
    list.forEach(function (s) {
      var x = status(learner, s.id);
      if (x === "mastered") top = s;
      else if (!working && (x === "learning" || x === "ready")) working = s;
    });
    return { mastered: top ? top.title : null, working: working ? working.title : null, workingId: working ? working.id : null };
  }

  // One point per day for the mastery chart. Call after each lesson.
  function snapshot(learner, now) {
    var h = learner.history || (learner.history = []), d = dayKey(now || Date.now());
    var point = { d: d, math: masteredCount(learner, "math"), reading: masteredCount(learner, "reading") };
    if (h.length && h[h.length - 1].d === d) h[h.length - 1] = point; else h.push(point);
    if (h.length > 400) h.splice(0, h.length - 400);
    return h;
  }

  function minutesOn(log, day) {
    var ms = (log || []).filter(function (e) { return dayKey(e.t) === day; })
      .reduce(function (sum, e) { return sum + Math.min(e.ms || 0, 120000); }, 0);
    return Math.round(ms / 60000);
  }

  // Can the child start a lesson now? Respects the parent's daily limit and bedtime.
  function timeCheck(learner, log, now) {
    var lim = learner.limits || {}, d = new Date(now);
    if (lim.bedtime != null && lim.bedtime !== "") {
      var hr = d.getHours(), bed = +lim.bedtime, wake = lim.wake != null ? +lim.wake : 7;
      if (hr >= bed || hr < wake) return { ok: false, reason: "bedtime", message: "It's time to rest. Primer will be here tomorrow!" };
    }
    if (lim.daily) {
      var used = minutesOn(log, dayKey(now));
      if (used >= lim.daily) return { ok: false, reason: "daily", message: "That's all the learning for today. Great work! See you tomorrow." };
      return { ok: true, minutesLeft: lim.daily - used };
    }
    return { ok: true, minutesLeft: null };
  }

  function summary(learner, log, now) {
    now = now || Date.now();
    var week = now - 7 * DAY;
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
    recent.forEach(function (e) { days[dayKey(e.t)] = true; });
    return { subjects: bySubject, daysThisWeek: Object.keys(days).length, answeredThisWeek: recent.length };
  }

  // A weekly summary a parent can read in 20 seconds, plus at-home activities for what's being learned now.
  function weeklyReport(learner, log, now) {
    now = now || Date.now();
    var weekAgo = dayKey(now - 7 * DAY), h = learner.history || [];
    var before = h.filter(function (p) { return p.d <= weekAgo; }).slice(-1)[0] || { math: 0, reading: 0 };
    var s = summary(learner, log, now);
    var newlyMastered = (log || []).filter(function (e) { return e.t >= now - 7 * DAY && e.masteredNow; })
      .map(function (e) { return BY_ID[e.skill] ? BY_ID[e.skill].title : e.skill; });
    var activities = ["math", "reading"].map(function (subj) {
      var lv = level(learner, subj);
      return lv.workingId ? { subject: subj, skill: lv.working, text: BY_ID[lv.workingId].activity } : null;
    }).filter(Boolean);
    var minutes = 0;
    for (var i = 0; i < 7; i++) minutes += minutesOn(log, dayKey(now - i * DAY));
    return {
      days: s.daysThisWeek, minutes: minutes, answered: s.answeredThisWeek,
      gained: (masteredCount(learner, "math") - before.math) + (masteredCount(learner, "reading") - before.reading),
      newlyMastered: unique(newlyMastered), activities: activities,
      working: ["math", "reading"].map(function (k) { return level(learner, k).working; }).filter(Boolean)
    };
  }
  function unique(a) { var o = []; a.forEach(function (x) { if (o.indexOf(x) < 0) o.push(x); }); return o; }

  // Alerts for parents when a child is struggling.
  function alerts(learner, log, now) {
    now = now || Date.now();
    var out = [], week = (log || []).filter(function (e) { return e.t >= now - 7 * DAY && e.mode !== "placement"; });
    SKILLS.forEach(function (s) {
      var st = getState(learner, s.id), x = status(learner, s.id);
      var mine = week.filter(function (e) { return e.skill === s.id && e.first; });
      var wrong = mine.filter(function (e) { return !e.correct; }).length;
      var confused = week.filter(function (e) { return e.skill === s.id && e.confused; }).length;
      if (x !== "mastered" && (st.misses >= 3 || (mine.length >= 6 && wrong / mine.length >= 0.5) || confused >= 5)) {
        out.push({ skill: s.id, title: s.title, level: "struggling",
          text: learner.name + " is finding \"" + s.title + "\" hard (" + wrong + " of " + mine.length + " wrong this week). Try this together: " + s.activity });
      }
    });
    var last = (log || []).filter(function (e) { return e.mode !== "placement"; }).slice(-1)[0];
    if (learner.placed && (!last || now - last.t > 4 * DAY)) {
      out.push({ level: "inactive", text: "No lessons for " + (last ? Math.floor((now - last.t) / DAY) + " days" : "a while") + ". A few minutes most days works best." });
    }
    return out;
  }

  // Plain-language reason for what Primer is doing with a skill.
  function why(learner, id) {
    var s = BY_ID[id], st = getState(learner, id), x = status(learner, id);
    var pct = Math.round(st.p * 100);
    var unlocks = SKILLS.filter(function (o) { return o.needs.indexOf(id) >= 0; }).map(function (o) { return o.title; });
    var needs = s.needs.map(function (n) { return BY_ID[n].title; });
    if (x === "mastered") return "Mastered: Primer is " + pct + "% sure after " + st.seen + " answers. It comes back now and then as a review so it isn't forgotten." + (unlocks.length ? " It opened up: " + unlocks.join(", ") + "." : "");
    if (x === "locked") return "Later: first " + needs.filter(function (n, i) { return getState(learner, s.needs[i]).p < UNLOCK; }).join(" and ") + " needs to be solid.";
    var base = (needs.length ? "Working on this because " + needs.join(" and ") + (needs.length > 1 ? " are" : " is") + " solid. " : "This is a starting skill. ");
    return base + "Primer is " + pct + "% sure it's learned" + (st.seen ? " (" + st.correct + " of " + st.seen + " right)" : "") +
      ". It counts as mastered at 95%." + (unlocks.length ? " Next it unlocks: " + unlocks.join(", ") + "." : "");
  }

  /* ======================= AI-written text: prompt and safety filter ======================= */
  // Optional. With an AI service set up by a parent, Primer can ask for a short story explanation
  // in the child's theme. Every reply must pass safeChildText() or the built-in story is used instead.

  var BLOCKED = ["kill", "die", "dead", "death", "blood", "gun", "knife", "weapon", "fight", "hit", "hurt", "scary", "monster", "ghost",
    "hate", "stupid", "dumb", "idiot", "ugly", "fat", "sexy", "kiss", "naked", "drug", "beer", "wine", "alcohol", "smoke", "cigarette",
    "god", "devil", "hell", "damn", "crap", "war", "bomb", "steal", "lie", "secret", "password", "address", "phone", "email", "school name",
    "where do you live", "your name", "how old", "photo", "picture of you", "meet", "click", "http", "www", "download", "buy", "money", "credit"];

  function safeChildText(text, opts) {
    opts = opts || {};
    var t = String(text || "").replace(/\s+/g, " ").trim();
    var reasons = [];
    if (!t) reasons.push("empty");
    if (t.length > (opts.maxChars || 280)) reasons.push("too long");
    if (/[<>{}\[\]\\|`#*_~@]/.test(t)) reasons.push("markup or symbols");
    if (/https?:|www\.|\.com\b|@/i.test(t)) reasons.push("link or address");
    if (/\d{4,}/.test(t)) reasons.push("long number");
    var lower = " " + t.toLowerCase().replace(/[^a-z' ]/g, " ") + " ";
    BLOCKED.forEach(function (w) { if (lower.indexOf(" " + w + " ") >= 0 || lower.indexOf(" " + w + "s ") >= 0) reasons.push("word: " + w); });
    var words = t.split(" "), longWords = words.filter(function (w) { return w.replace(/[^a-z]/gi, "").length > 10; }).length;
    if (longWords > 2) reasons.push("hard words");
    var sentences = t.split(/[.!?]+/).filter(function (x) { return x.trim(); });
    if (sentences.some(function (x) { return x.trim().split(" ").length > 18; })) reasons.push("long sentence");
    if (/\?\s*$/.test(t) && /\byou\b.*\b(live|name|age|years old|parents?|mum|mom|dad)\b/i.test(t)) reasons.push("personal question");
    if (opts.mustInclude && opts.mustInclude.some(function (w) { return t.toLowerCase().indexOf(String(w).toLowerCase()) < 0; })) reasons.push("off topic");
    return { ok: !reasons.length, text: t, reasons: reasons };
  }

  function storyMessages(item, age) {
    var th = THEMES[item.theme] || THEMES.animals, d = item.data || {};
    var facts = JSON.stringify({ question: item.prompt, answer: answerText(item), skill: BY_ID[item.skill].title, details: stripThing(d) });
    return [
      { role: "system", content: "You write tiny story explanations for a children's learning app. The reader is " + (age || 6) +
        " years old. Rules: at most 3 short sentences and 45 words. Simple, kind, calm words a young child knows. The main character is " + th.friend +
        ". Explain HOW to work it out with the story; do not give the answer. No questions about the child, no names of real people, places, brands or websites, " +
        "nothing scary, sad, violent or grown-up, no emojis, no lists, plain text only." },
      { role: "user", content: "Write the story explanation for this question: " + facts }
    ];
  }
  function stripThing(d) { var o = {}; Object.keys(d).forEach(function (k) { o[k] = Array.isArray(d[k]) ? d[k].filter(function (x) { return typeof x === "string" && !/[^\x00-\x7F]/.test(x); }).join(" ") : d[k]; }); return o; }

  /* ======================= misc ======================= */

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
    SKILLS: SKILLS, byId: BY_ID, THEMES: THEMES, STYLES: STYLES, STYLE_LABEL: STYLE_LABEL, MASTERED: MASTERED, UNLOCK: UNLOCK,
    makeItem: makeItem, explain: explain, answerText: answerText,
    pickStyle: pickStyle, recordStyle: recordStyle, bestStyle: bestStyle, paceMs: paceMs, speed: speed, isConfused: isConfused,
    update: update, guessRate: guessRate, status: status, getState: getState, nextSkill: nextSkill, nextItem: nextItem, followUp: followUp,
    newPlacement: newPlacement, placementNext: placementNext, placementRecord: placementRecord, placementResult: placementResult,
    checkAnswer: checkAnswer, level: level, snapshot: snapshot, minutesOn: minutesOn, dayKey: dayKey, timeCheck: timeCheck,
    summary: summary, weeklyReport: weeklyReport, alerts: alerts, why: why,
    safeChildText: safeChildText, storyMessages: storyMessages, rngFrom: rngFrom
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Primer = api;
})(this);
