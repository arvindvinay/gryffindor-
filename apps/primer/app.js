(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var KEY = "primer.v1";
  var LOG_MAX = 3000;
  var AVATARS = ["🦊", "🐼", "🦁", "🐸", "🐙", "🦄", "🐢", "🐧", "🦖", "🐝", "🐬", "🦉"];
  var PRAISE = ["Great job!", "You got it!", "Brilliant!", "Super!", "Well done!", "Yes!", "Fantastic!"];
  var rng = Math.random;
  var hasAI = typeof window.AI !== "undefined";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pick(a) { return a[Math.floor(rng() * a.length)]; }
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  /* ======================= storage (this device only) ======================= */

  var data = load();
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.learners)) { d.log = d.log || {}; return d; }
    } catch (e) { /* private mode or bad data: start fresh */ }
    return { learners: [], log: {} };
  }
  var saveWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) {
      if (!saveWarned) { saveWarned = true; alert("Progress can't be saved in this browser (private mode or storage full). It will be lost when you close the page."); }
    }
  }
  function learner(id) { return data.learners.filter(function (l) { return l.id === id; })[0]; }
  function logFor(id) { return data.log[id] || (data.log[id] = []); }

  /* ======================= speech & sounds ======================= */

  var voice = null;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    var vs = speechSynthesis.getVoices().filter(function (v) { return /^en(-|_|$)/i.test(v.lang); });
    voice = vs.filter(function (v) { return /female|samantha|karen|serena|google us|google uk/i.test(v.name); })[0] || vs[0] || null;
  }
  if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  function speak(text) {
    var l = current && learner(current);
    if (!text || !("speechSynthesis" in window) || (l && l.speech === false)) return;
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(String(text).replace(/(\d)\. /g, "$1, "));
    if (voice) u.voice = voice;
    u.rate = 0.85; u.pitch = 1.1;
    speechSynthesis.speak(u);
  }

  var audio = null;
  function chime(good) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      (good ? [660, 880] : [300]).forEach(function (f, i) {
        var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.12;
        o.frequency.value = f; o.type = "sine";
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.3);
      });
    } catch (e) { /* sound is optional */ }
  }

  /* ======================= views ======================= */

  function show(id) {
    each(".view", function (v) { v.hidden = v.id !== id; });
    window.scrollTo(0, 0);
  }

  var current = null;

  function renderWho() {
    $("kids").innerHTML = data.learners.map(function (l) {
      return '<button class="kid" type="button" data-id="' + esc(l.id) + '"><span class="face">' + esc(l.avatar) +
        '</span>' + esc(l.name) + '<span class="meta">⭐ ' + (l.stars || 0) + "</span></button>";
    }).join("");
    var n = data.learners.reduce(function (sum, l) { return sum + Primer.alerts(l, logFor(l.id), Date.now()).length; }, 0);
    $("btn-grownups").innerHTML = "For grown-ups" + (n ? ' <span class="badge-alert">' + n + "</span>" : "");
    show("v-who");
  }

  function renderHome() {
    var l = learner(current), tc = Primer.timeCheck(l, logFor(l.id), Date.now());
    $("home-avatar").textContent = l.avatar;
    $("home-hi").textContent = "Hi " + l.name + "!";
    $("home-stars").textContent = "⭐ " + (l.stars || 0) + " stars";
    $("btn-start").hidden = !tc.ok;
    $("home-limit").hidden = tc.ok;
    $("home-limit").textContent = tc.ok ? "" : tc.message;
    show("v-home");
  }

  /* ======================= add a child ======================= */

  var chosenAvatar = AVATARS[0], chosenInterests = [];
  function interestChips(selected) {
    return Object.keys(Primer.THEMES).map(function (id) {
      var t = Primer.THEMES[id];
      return '<button type="button" class="interest" data-i="' + id + '" aria-pressed="' + (selected.indexOf(id) >= 0) + '">' + t.icon + " " + esc(t.label) + "</button>";
    }).join("");
  }
  function renderAdd() {
    $("kid-name").value = "";
    $("add-err").hidden = true;
    chosenAvatar = pick(AVATARS);
    chosenInterests = [];
    $("avatars").innerHTML = AVATARS.map(function (a) {
      return '<button type="button" role="radio" aria-checked="' + (a === chosenAvatar) + '" aria-label="' + a + '" data-a="' + a + '">' + a + "</button>";
    }).join("");
    $("interests").innerHTML = interestChips(chosenInterests);
    show("v-add");
    $("kid-name").focus();
  }
  function toggleInterest(list, id) {
    var i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else { list.push(id); if (list.length > 3) list.shift(); }
    return list;
  }

  function addChild() {
    var name = $("kid-name").value.trim();
    if (!name) { $("add-err").textContent = "Please type a name."; $("add-err").hidden = false; return; }
    var l = { id: "k" + Date.now().toString(36), name: name, age: +$("kid-age").value, avatar: chosenAvatar, interests: chosenInterests.slice(),
      skills: {}, styles: {}, history: [], stars: 0, placed: false, focus: "both", speech: true, lessonLength: 10,
      limits: { daily: 0, bedtime: "" }, ai: false, created: Date.now() };
    data.learners.push(l);
    save();
    current = l.id;
    startPlacement();
  }

  /* ======================= lesson player ======================= */
  // Flow for each question:
  //   right first time  -> praise, next question
  //   wrong             -> re-teach in the style that helps this child most, then another try
  //   wrong again       -> re-teach a different way with the worked answer, then a fresh, easier
  //                        question on the same skill ("try one like it")
  // Answers that are right but very slow count as weaker evidence and make the next one easier.

  var session = null;

  function startLesson() {
    var l = learner(current);
    if (!l.placed) return startPlacement();
    var tc = Primer.timeCheck(l, logFor(l.id), Date.now());
    if (!tc.ok) return renderHome();
    session = { mode: "lesson", turn: 0, length: l.lessonLength || 10, stars: 0, followUps: 0, lastPrompt: null, startedAt: Date.now() };
    $("banner").hidden = true;
    show("v-lesson");
    nextQuestion();
  }

  function startPlacement() {
    var l = learner(current);
    session = { mode: "placement", turn: 0, length: 0, stars: 0, pl: Primer.newPlacement(l.age) };
    $("banner").textContent = "Warm-up game! Let's see what you already know. It's OK if something is new.";
    $("banner").hidden = false;
    show("v-lesson");
    nextQuestion();
  }

  function nextQuestion(followUpItem) {
    var l = learner(current), item;
    aiAbort();
    if (followUpItem) {
      item = followUpItem;
    } else if (session.mode === "placement") {
      var step = Primer.placementNext(session.pl);
      if (!step) return finishPlacement();
      item = Primer.makeItem(step.skill, rng, { interests: l.interests });
      session.subject = step.subject;
    } else {
      var tc = Primer.timeCheck(l, logFor(l.id), Date.now());
      if (session.turn >= session.length || !tc.ok) return finishLesson(!tc.ok);
      item = Primer.nextItem(l, session.turn, rng, session.lastPrompt);
      session.lastPrompt = item.prompt + item.visual;
    }
    session.item = item;
    session.isFollowUp = !!followUpItem;
    session.attempts = 0;
    session.teachStyle = null;
    session.teachSource = null;
    // After "try one like it", the explanation just shown gets credit if this one goes well.
    session.creditStyle = followUpItem ? session.lastTeachStyle : null;
    session.shownAt = Date.now();
    renderQuestion();
    if (session.mode === "lesson") aiPrefetch(item);
  }

  function renderDots() {
    var n = session.mode === "placement" ? 0 : session.length, html = "";
    for (var i = 0; i < n; i++) html += '<span class="' + (i < session.turn ? "done" : i === session.turn ? "now" : "") + '"></span>';
    $("dots").innerHTML = html;
  }

  function renderQuestion() {
    var it = session.item;
    renderDots();
    $("q-visual").textContent = it.visual || "";
    $("q-prompt").textContent = (session.isFollowUp ? "Try one like it: " : "") + it.prompt;
    $("q-prompt").className = "q-prompt" + (it.skill === "sentences" ? " sentence" : "");
    $("q-teach").hidden = true;
    $("btn-next").hidden = true;
    if (it.kind === "build" || it.kind === "order") {
      $("q-options").innerHTML = "";
      $("q-build").hidden = false;
      $("q-build").className = "build" + (it.kind === "order" ? " words" : "");
      session.slots = [];
      renderBuild();
    } else {
      $("q-build").hidden = true;
      var isGroups = it.skill === "compare", isWord = it.options.some(function (o) { return o.label.length > 2; });
      $("q-options").className = "options" + (isGroups ? " groups two" : "");
      $("q-options").innerHTML = it.options.map(function (o) {
        return '<button class="opt' + (isWord && !isGroups ? " word" : "") + '" type="button" data-v="' + esc(o.value) + '">' + esc(o.label) + "</button>";
      }).join("");
    }
    // Sentence reading isn't read aloud: that's the skill being practised. 🔊 still helps if needed.
    speak(it.say);
  }

  function slotCount(it) { return it.kind === "order" ? it.answer.split(" ").length : it.answer.length; }
  function built() { return session.slots.map(function (s) { return s.text; }).join(session.item.kind === "order" ? " " : ""); }

  function renderBuild() {
    var it = session.item, used = session.slots.map(function (s) { return s.tile; }), html = "";
    for (var i = 0; i < slotCount(it); i++) {
      var s = session.slots[i];
      html += '<button class="slot' + (s ? " filled" : "") + '" type="button" data-slot="' + i + '" aria-label="Space ' + (i + 1) + '">' + (s ? esc(s.text) : "") + "</button>";
    }
    $("slots").innerHTML = html;
    $("slots").className = "slots";
    $("tiles").innerHTML = it.tiles.map(function (t, i) {
      return '<button class="tile" type="button" data-tile="' + i + '"' + (used.indexOf(i) >= 0 ? " disabled" : "") + ">" + esc(t) + "</button>";
    }).join("");
  }

  function showTeach(e, extra) {
    var label = { visual: "👀 Let's look", story: "📖 Story time", steps: "🪜 Step by step" }[e.style] || "💡";
    $("q-teach").innerHTML = '<span class="teach-label">' + label + "</span>" + esc(e.text) +
      (e.visual ? '<span class="hv">' + esc(e.visual) + "</span>" : "") + (extra ? '<span class="teach-extra">' + esc(extra) + "</span>" : "");
    $("q-teach").hidden = false;
    speak(e.say);
  }

  // Build an explanation, using an AI story if one is ready and passed the safety filter.
  function teach(style, reveal) {
    var it = session.item, e = Primer.explain(it, style, reveal), src = "built-in";
    if (style === "story" && !reveal && ai.story && ai.story.item === it) { e.text = ai.story.text; e.say = ai.story.text; src = "AI (checked)"; }
    session.teachStyle = style;
    session.teachSource = src;
    return e;
  }

  function record(correct, given) {
    var it = session.item, l = learner(current), first = session.attempts === 1, ms = Date.now() - session.shownAt;
    var pace = Primer.paceMs(logFor(current)), sp = Primer.speed(ms, pace);
    var confused = Primer.isConfused(correct, ms, pace);
    var entry = { t: Date.now(), skill: it.skill, q: it.prompt + (it.visual && it.kind === "choice" && it.visual.length < 12 ? " " + it.visual : ""),
      a: String(given), ok: String(Primer.answerText(it)), correct: correct, first: first, mode: session.mode, ms: ms, speed: sp,
      confused: confused, followUp: session.isFollowUp, theme: it.theme,
      taught: session.teachStyle ? { style: session.teachStyle, source: session.teachSource } : null };
    if (first && session.mode === "lesson") {
      var before = Primer.status(l, it.skill);
      var st = Primer.update(Primer.getState(l, it.skill), correct, Primer.guessRate(it), Date.now(), sp);
      st.slow = correct && sp === "slow";
      l.skills[it.skill] = st;
      if (before !== "mastered" && Primer.status(l, it.skill) === "mastered") entry.masteredNow = true;
    }
    var lg = logFor(current);
    lg.push(entry);
    if (lg.length > LOG_MAX) lg.splice(0, lg.length - LOG_MAX);
    save();
    return entry;
  }

  function answered(correct, given, el) {
    var it = session.item, l = learner(current);
    session.attempts++;
    // Did the explanation we showed help? (Only counts for the try straight after it.)
    if (session.teachStyle && session.attempts > 1) Primer.recordStyle(l, session.teachStyle, correct);
    if (session.creditStyle && session.attempts === 1) { Primer.recordStyle(l, session.creditStyle, correct); session.creditStyle = null; }
    var entry = record(correct, given);

    if (session.mode === "placement") {
      Primer.placementRecord(session.pl, session.subject, correct);
      session.turn++;
      if (el) el.classList.add(correct ? "right" : "pop");
      chime(true);
      speak(correct ? pick(PRAISE) : "Thanks! Let's try another.");
      lock();
      setTimeout(nextQuestion, 900);
      return;
    }

    if (correct) {
      if (session.attempts === 1) session.stars++;
      if (el) el.classList.add("right", "pop");
      if (it.kind !== "choice") $("slots").className = "slots right";
      chime(true);
      speak(entry.masteredNow ? "Wow! You learned " + Primer.byId[it.skill].title + "!" : pick(PRAISE));
      lock();
      if (!session.isFollowUp) session.turn++;
      setTimeout(function () { nextQuestion(); }, entry.masteredNow ? 1800 : 1100);
      return;
    }

    chime(false);
    if (el) { el.classList.add("wrong"); el.disabled = true; }
    var box = $("q-card");
    box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake");

    if (session.attempts === 1) {
      // Re-teach in the style that has helped this child most, then let them try again.
      showTeach(teach(Primer.pickStyle(l, null, rng), false));
      if (it.kind !== "choice") { session.slots = []; setTimeout(renderBuild, 500); }
      return;
    }

    // Still stuck: explain a different way, show the worked answer, then a fresh easier one.
    lock();
    var e = teach(Primer.pickStyle(l, session.teachStyle, rng), true);
    if (it.kind !== "choice") {
      session.slots = (it.kind === "order" ? it.answer.split(" ") : it.answer.split("")).map(function (c) { return { text: c, tile: -1 }; });
      renderBuild();
      $("slots").className = "slots right";
    } else {
      each(".opt", function (b) { if (b.getAttribute("data-v").toLowerCase() === String(it.answer).toLowerCase()) b.classList.add("right"); });
    }
    session.lastTeachStyle = session.teachStyle;
    var canFollow = !session.isFollowUp && session.followUps < 3;
    showTeach(e, canFollow ? "Now you try one like it." : "We'll practise this again soon.");
    if (!session.isFollowUp) session.turn++;
    session.pendingFollow = canFollow ? Primer.followUp(l, it.skill, rng) : null;
    if (canFollow) session.followUps++;
    $("btn-next").textContent = canFollow ? "Try one like it ▶" : "Next ▶";
    $("btn-next").hidden = false;
    $("btn-next").focus();
  }

  function lock() { each(".opt, .tile, .slot", function (b) { b.disabled = true; }); }

  function finishPlacement() {
    var l = learner(current);
    var res = Primer.placementResult(session.pl);
    Object.keys(res).forEach(function (k) { l.skills[k] = res[k]; });
    l.placed = true;
    l.stars = (l.stars || 0) + 3;
    Primer.snapshot(l, Date.now());
    save();
    $("done-title").textContent = "All done, " + l.name + "!";
    $("done-stars").textContent = "⭐ ⭐ ⭐";
    $("done-note").textContent = "Now Primer knows where to start.";
    $("btn-again").textContent = "▶ Start learning!";
    $("btn-again").hidden = false;
    show("v-done");
    speak("All done! Now let's start learning.");
  }

  function finishLesson(timeUp) {
    var l = learner(current);
    l.stars = (l.stars || 0) + session.stars;
    Primer.snapshot(l, Date.now());
    save();
    var tc = Primer.timeCheck(l, logFor(l.id), Date.now());
    $("done-title").textContent = pick(["Amazing work", "Great learning", "You did it"]) + ", " + l.name + "!";
    $("done-stars").textContent = session.stars ? "You earned " + stars(session.stars) : "You kept trying. That's how we learn!";
    $("done-note").textContent = timeUp || !tc.ok ? tc.message || "That's all for today!" : "⭐ " + l.stars + " stars in total";
    $("btn-again").textContent = "▶ One more!";
    $("btn-again").hidden = !tc.ok;
    show("v-done");
    speak(session.stars ? "You earned " + session.stars + " stars!" : "You kept trying. Well done!");
  }
  function stars(n) { var s = ""; for (var i = 0; i < Math.min(n, 15); i++) s += "⭐"; return s; }

  /* ======================= optional AI stories ======================= */
  // Only when a grown-up turned it on for this child AND set up an AI service in settings.
  // The story is requested in the background when a question appears; it is used only if it
  // arrives in time and passes Primer.safeChildText(). Otherwise the built-in story is used.

  var ai = { story: null, ctl: null };
  function aiOn(l) { return hasAI && l && l.ai && AI.isConfigured(AI.loadConfig()); }
  function aiAbort() { if (ai.ctl) { try { ai.ctl.abort(); } catch (e) { /* ignore */ } } ai.ctl = null; ai.story = null; }
  function aiPrefetch(item) {
    var l = learner(current);
    if (!aiOn(l)) return;
    ai.ctl = new AbortController();
    var cfg = AI.loadConfig();
    AI.chatAuto(cfg, Primer.storyMessages(item, l.age), { signal: ai.ctl.signal }).then(function (text) {
      var friend = Primer.THEMES[item.theme].friend.split(" ")[0];
      var check = Primer.safeChildText(text, { maxChars: 300, mustInclude: [friend] });
      if (session && session.item === item && check.ok) ai.story = { item: item, text: check.text };
      else if (!check.ok) ai.rejected = (ai.rejected || 0) + 1;
    }).catch(function () { /* fall back to the built-in story */ });
  }

  /* ======================= grown-ups ======================= */

  var gateAnswer = 0, viewing = null;
  function openGate() {
    var a = 6 + Math.floor(rng() * 4), b = 6 + Math.floor(rng() * 4);
    gateAnswer = a * b;
    $("gate-q").textContent = a + " × " + b + " = ?";
    $("gate-a").value = "";
    $("gate-err").hidden = true;
    show("v-gate");
    $("gate-a").focus();
  }

  function renderParent() {
    show("v-parent");
    $("parent-empty").hidden = data.learners.length > 0;
    if (!data.learners.length) { $("parent-tabs").innerHTML = ""; $("parent-body").innerHTML = ""; return; }
    if (!learner(viewing)) viewing = data.learners[0].id;
    $("parent-tabs").innerHTML = data.learners.map(function (l) {
      var n = Primer.alerts(l, logFor(l.id), Date.now()).length;
      return '<button class="chip" type="button" data-id="' + esc(l.id) + '" aria-pressed="' + (l.id === viewing) + '">' + esc(l.avatar + " " + l.name) +
        (n ? ' <span class="badge-alert">' + n + "</span>" : "") + "</button>";
    }).join("");

    var l = learner(viewing), log = logFor(l.id), now = Date.now();
    var s = Primer.summary(l, log, now), wk = Primer.weeklyReport(l, log, now), al = Primer.alerts(l, log, now);
    var pace = Primer.paceMs(log), best = Primer.bestStyle(l);
    var html = "";

    if (!l.placed) html += '<div class="note">' + esc(l.name) + " hasn't finished the warm-up level check yet. It runs at the start of the next lesson.</div>";

    // Alerts
    if (al.length) {
      html += '<div class="card alert-card"><h2>⚠️ Needs attention</h2>' + al.map(function (a) { return '<p class="alert">' + esc(a.text) + "</p>"; }).join("") + "</div>";
    }

    // Weekly summary + at-home activities
    html += '<div class="card"><h2>This week</h2><div class="stats">' +
      stat(wk.days, "days practised") + stat(wk.minutes || (wk.answered ? "<1" : 0), "minutes") + stat(wk.answered, "questions answered") + stat(wk.newlyMastered.length, "new skills mastered") + "</div>" +
      '<p class="summary-line">' + esc(weekSentence(l, wk)) + "</p>" +
      (wk.activities.length ? "<h3>Try at home</h3><ul class=\"acts\">" + wk.activities.map(function (a) {
        return "<li><strong>" + esc(a.skill) + ":</strong> " + esc(a.text) + "</li>";
      }).join("") + "</ul>" : "") + "</div>";

    // Mastery over time
    html += '<div class="card"><h2>Mastery over time</h2>' + chartHtml(l) + "</div>";

    // Learner profile
    var lvM = Primer.level(l, "math"), lvR = Primer.level(l, "reading");
    html += '<div class="card"><h2>' + esc(l.name) + "'s profile</h2><dl class=\"profile\">" +
      "<dt>Maths level</dt><dd>" + esc(lvM.working ? "Working on " + lvM.working : lvM.mastered ? "Finished: " + lvM.mastered : "Just starting") + "</dd>" +
      "<dt>Reading level</dt><dd>" + esc(lvR.working ? "Working on " + lvR.working : lvR.mastered ? "Finished: " + lvR.mastered : "Just starting") + "</dd>" +
      "<dt>Pace</dt><dd>" + (pace ? "Usually answers in about " + Math.max(1, Math.round(pace / 1000)) + (Math.round(pace / 1000) <= 1 ? " second." : " seconds.") + " Slow, unsure answers make the next question easier." : "Primer is still learning " + esc(l.name) + "'s pace.") + "</dd>" +
      "<dt>What helps</dt><dd>" + (best ? esc("Explanations with " + best.label + " work best (" + best.worked + " of " + best.tried + " times).") : "Primer tries pictures, stories and step-by-step help, and learns which works best.") + "</dd>" +
      "<dt>Interests</dt><dd><div class=\"interests\" id=\"set-interests\">" + interestChips(l.interests || []) + "</div><span class=\"small muted\">Lessons use these themes. Pick up to 3.</span></dd>" +
      "</dl></div>";

    // Skills with "why"
    [["math", "Maths"], ["reading", "Reading, phonics & writing"]].forEach(function (pair) {
      var sub = s.subjects[pair[0]];
      html += '<div class="card"><h2>' + pair[1] + "</h2>" +
        '<p class="small muted">' + sub.mastered + " of " + sub.total + " skills mastered" +
        (sub.weekAccuracy != null ? " · " + sub.weekAccuracy + "% right first time this week" : "") + ". Tap a skill to see why Primer is teaching it.</p>" +
        sub.skills.map(function (k) {
          var label = { mastered: "Mastered", learning: "Learning", ready: "Up next", locked: "Later" }[k.status];
          return '<details class="skill"><summary class="skill-row"><span>' + esc(k.title) + '</span><span class="bar" title="' + Math.round(k.p * 100) +
            '% sure"><i style="width:' + Math.round(k.p * 100) + '%"></i></span><span class="tag ' + k.status + '">' + label + "</span></summary>" +
            '<p class="why small">' + esc(Primer.why(l, k.id)) + '</p><p class="why small"><strong>At home:</strong> ' + esc(Primer.byId[k.id].activity) + "</p></details>";
        }).join("") + "</div>";
    });

    // Controls
    html += '<div class="card"><h2>Time and content controls</h2><div class="settings">' +
      sel("set-focus", "Practise", [["both", "Maths and reading"], ["math", "Maths only"], ["reading", "Reading only"]], l.focus) +
      sel("set-len", "Lesson length", [["5", "5 questions (~3 min)"], ["10", "10 questions (~6 min)"], ["15", "15 questions (~10 min)"]], String(l.lessonLength)) +
      sel("set-daily", "Daily time limit", [["0", "No limit"], ["10", "10 minutes"], ["15", "15 minutes"], ["20", "20 minutes"], ["30", "30 minutes"]], String((l.limits || {}).daily || 0)) +
      sel("set-bed", "No lessons after", [["", "Any time"], ["18", "6 pm"], ["19", "7 pm"], ["20", "8 pm"], ["21", "9 pm"]], String((l.limits || {}).bedtime || "")) +
      sel("set-speech", "Read questions aloud", [["on", "On"], ["off", "Off"]], l.speech === false ? "off" : "on") +
      "</div>" + aiSettingsHtml(l) +
      '<div class="row mt"><button id="redo-place" class="secondary" type="button">Redo the level check</button>' +
      '<button id="del-kid" class="danger" type="button">Delete ' + esc(l.name) + "</button></div></div>";

    // How Primer decides (transparency)
    html += '<div class="card"><h2>How Primer decides what to teach</h2><ul class="small acts">' +
      "<li>Skills are arranged in a map. A skill opens only when the skills it builds on are solid (80% sure).</li>" +
      "<li>After every answer Primer updates how sure it is that " + esc(l.name) + " knows that skill. At 95% it counts as mastered and moves on.</li>" +
      "<li>Right answers that took much longer than usual count for less, and the next question on that skill is made easier (fewer choices, pictures).</li>" +
      "<li>A wrong answer is never just marked wrong. Primer explains it with pictures, a story or steps, whichever has worked best, and lets " + esc(l.name) + " try again. If still stuck, it explains a different way, shows the answer and gives a similar, easier question.</li>" +
      "<li>Every 4th question reviews something already mastered, so it isn't forgotten.</li>" +
      "<li>All content is written in advance and checked. Optional AI stories must pass a safety filter (length, simple words, no links, no personal questions, a list of blocked words) or the built-in story is used.</li>" +
      "</ul></div>";

    // Log
    var recent = log.slice(-50).reverse();
    html += '<div class="card"><h2>Every answer</h2><p class="small muted">The full record of what Primer asked, what ' + esc(l.name) +
      " answered, and how it helped. Stored only on this device.</p>" +
      (recent.length ? '<div class="log-wrap"><table class="log"><thead><tr><th>When</th><th>Question</th><th>Answer</th><th>Help given</th></tr></thead><tbody>' +
        recent.map(function (e) {
          return "<tr><td>" + esc(new Date(e.t).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })) +
            "</td><td>" + esc(e.q) + '<br><span class="muted small">' + esc((Primer.byId[e.skill] || {}).title || e.skill) +
            (e.mode === "placement" ? " · level check" : "") + (e.followUp ? " · similar question" : "") + "</span></td><td>" +
            (e.correct ? "✅ " : "❌ ") + esc(e.a) + (e.correct ? "" : ' <span class="muted small">(answer: ' + esc(e.ok) + ")</span>") +
            (e.speed === "slow" ? ' <span class="muted small">· slow</span>' : "") + "</td><td>" +
            (e.taught ? esc(Primer.STYLE_LABEL[e.taught.style] + (e.taught.source !== "built-in" ? " · " + e.taught.source : "")) : '<span class="muted">-</span>') + "</td></tr>";
        }).join("") + "</tbody></table></div>" : '<p class="muted">Nothing yet.</p>') +
      '<div class="row mt"><button id="dl-log" class="secondary" type="button"' + (log.length ? "" : " disabled") + '>Download all (CSV)</button></div></div>';

    $("parent-body").innerHTML = html;
    bindChart(l);
    if (hasAI && $("ai-url")) AI.bindSettings({ url: "ai-url", key: "ai-key", model: "ai-model", models: "ai-models", test: "ai-test", clear: "ai-clear", status: "ai-status" });
  }

  function weekSentence(l, wk) {
    if (!wk.days) return l.name + " hasn't practised this week yet.";
    var s = l.name + " practised on " + wk.days + (wk.days === 1 ? " day" : " days") + " for " + (wk.minutes ? "about " + wk.minutes + (wk.minutes === 1 ? " minute" : " minutes") : "under a minute");
    s += wk.newlyMastered.length ? " and mastered " + wk.newlyMastered.join(", ") + "." : ".";
    if (wk.working.length) s += " Now working on " + wk.working.join(" and ") + ".";
    return s;
  }
  function stat(v, label) { return '<div class="stat"><b>' + esc(v) + "</b><span>" + esc(label) + "</span></div>"; }
  function sel(id, label, opts, cur) {
    return '<div><label for="' + id + '">' + esc(label) + '</label><select id="' + id + '">' + opts.map(function (o) {
      return '<option value="' + o[0] + '"' + (o[0] === cur ? " selected" : "") + ">" + esc(o[1]) + "</option>";
    }).join("") + "</select></div>";
  }
  function aiSettingsHtml(l) {
    if (!hasAI) return "";
    return '<details class="ai-box mt"' + (l.ai ? " open" : "") + '><summary><strong>AI stories (optional, off by default)</strong></summary>' +
      '<p class="small muted">Primer works fully without AI. If you turn this on, it asks your own AI service (OpenRouter or OmniRoute) for short story explanations in ' +
      esc(l.name) + "'s favourite themes. Each story must pass Primer's safety filter, or the built-in story is used. No names or answers are sent, only the question.</p>" +
      '<label class="toggle-line"><input type="checkbox" id="set-ai"' + (l.ai ? " checked" : "") + "> Use AI stories for " + esc(l.name) + "</label>" +
      '<label class="small" for="ai-url">AI service URL</label><input id="ai-url" type="text" inputmode="url" autocomplete="off" spellcheck="false">' +
      '<label class="small mt" for="ai-model">Model</label><input id="ai-model" type="text" list="ai-models" autocomplete="off" spellcheck="false" placeholder="Press Test"><datalist id="ai-models"></datalist>' +
      '<label class="small mt" for="ai-key">API key</label><input id="ai-key" type="password" autocomplete="off" spellcheck="false">' +
      '<div class="row mt"><button id="ai-test" class="secondary" type="button">Test connection</button><button id="ai-clear" class="secondary" type="button">Remove AI settings</button></div>' +
      '<p id="ai-status" class="small muted" role="status" aria-live="polite"></p></details>';
  }

  /* ---- mastery chart: skills mastered per day, maths and reading ---- */
  // Drawn at phone width so labels stay readable; it scales up on wider screens.
  var CW = 380, CH = 200, CL = 26, CR = 78, CT = 12, CB = 26;

  function chartSeries(l) {
    var h = (l.history || []).slice();
    if (!h.length) return [];
    // Fill in days with no practice by carrying the last value forward; show at most 60 days.
    var out = [], start = new Date(h[0].d + "T12:00:00"), end = new Date(Primer.dayKey(Date.now()) + "T12:00:00");
    if ((end - start) / 864e5 > 59) start = new Date(end.getTime() - 59 * 864e5);
    var last = { math: 0, reading: 0 }, i = 0;
    h.forEach(function (p) { if (p.d < Primer.dayKey(start.getTime())) last = p; });
    for (var t = start.getTime(); t <= end.getTime(); t += 864e5) {
      var key = Primer.dayKey(t);
      while (i < h.length && h[i].d <= key) { last = h[i]; i++; }
      out.push({ d: key, math: last.math, reading: last.reading });
    }
    return out;
  }

  function chartHtml(l) {
    var pts = chartSeries(l);
    if (pts.length < 2) return '<p class="muted">The chart fills in as ' + esc(l.name) + " practises over the coming days.</p>";
    var W = CW, H = CH, L = CL, R = CR, T = CT, B = CB;
    var maxY = Math.max(4, Primer.SKILLS.filter(function (s) { return s.subject === "math"; }).length);
    var x = function (i) { return L + (W - L - R) * (i / (pts.length - 1)); };
    var y = function (v) { return T + (H - T - B) * (1 - v / maxY); };
    var path = function (k) { return pts.map(function (p, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p[k]).toFixed(1); }).join(" "); };
    var grid = "", ticks = [0, Math.round(maxY / 2), maxY];
    ticks.forEach(function (v) {
      grid += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="axis" x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + "</text>";
    });
    var fmt = function (d) { return new Date(d + "T12:00:00").toLocaleDateString([], { month: "short", day: "numeric" }); };
    var lastP = pts[pts.length - 1];
    var ly = { math: y(lastP.math), reading: y(lastP.reading) };
    if (Math.abs(ly.math - ly.reading) < 14) { var mid = (ly.math + ly.reading) / 2; var up = lastP.math >= lastP.reading; ly.math = mid + (up ? -8 : 8); ly.reading = mid + (up ? 8 : -8); }
    return '<div class="legend"><span><i class="sw s1"></i>Maths</span><span><i class="sw s2"></i>Reading</span></div>' +
      '<div class="chart" id="chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Skills mastered over time: maths ' + lastP.math + ", reading " + lastP.reading + ' today">' +
      grid + '<text class="axis" x="' + L + '" y="' + (H - 8) + '">' + esc(fmt(pts[0].d)) + '</text><text class="axis" x="' + (W - R) + '" y="' + (H - 8) + '" text-anchor="end">Today</text>' +
      '<path class="ln s1" d="' + path("math") + '"/><path class="ln s2" d="' + path("reading") + '"/>' +
      '<circle class="dot s1" cx="' + x(pts.length - 1) + '" cy="' + y(lastP.math) + '" r="4"/><circle class="dot s2" cx="' + x(pts.length - 1) + '" cy="' + y(lastP.reading) + '" r="4"/>' +
      '<text class="lbl" x="' + (W - R + 10) + '" y="' + (ly.math + 4) + '">Maths ' + lastP.math + '</text><text class="lbl" x="' + (W - R + 10) + '" y="' + (ly.reading + 4) + '">Reading ' + lastP.reading + "</text>" +
      '<line id="xh" class="xh" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" visibility="hidden"/>' +
      '<rect id="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg>' +
      '<div id="tip" class="tip" hidden></div></div>' +
      '<p class="small muted">Number of skills mastered (out of ' + maxY + " maths and " + Primer.SKILLS.filter(function (s) { return s.subject === "reading"; }).length + " reading).</p>" +
      '<details class="small"><summary>Show as a table</summary><table class="log"><thead><tr><th>Day</th><th>Maths</th><th>Reading</th></tr></thead><tbody>' +
      pts.slice().reverse().map(function (p) { return "<tr><td>" + esc(fmt(p.d)) + "</td><td>" + p.math + "</td><td>" + p.reading + "</td></tr>"; }).join("") +
      "</tbody></table></details>";
  }

  function bindChart(l) {
    var hit = $("hit"); if (!hit) return;
    var pts = chartSeries(l), svg = hit.ownerSVGElement, W = CW, L = CL, R = CR;
    function move(ev) {
      var r = svg.getBoundingClientRect(), cx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      var vx = cx * (W / r.width), i = Math.round((vx - L) / ((W - L - R) / (pts.length - 1)));
      i = Math.max(0, Math.min(pts.length - 1, i));
      var px = L + (W - L - R) * (i / (pts.length - 1));
      $("xh").setAttribute("x1", px); $("xh").setAttribute("x2", px); $("xh").setAttribute("visibility", "visible");
      var p = pts[i], tip = $("tip");
      tip.innerHTML = "<strong>" + esc(new Date(p.d + "T12:00:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })) +
        '</strong><span><i class="sw s1"></i>Maths ' + p.math + '</span><span><i class="sw s2"></i>Reading ' + p.reading + "</span>";
      tip.hidden = false;
      var left = px * (r.width / W);
      tip.style.left = Math.min(Math.max(left - 60, 0), r.width - 130) + "px";
    }
    hit.addEventListener("mousemove", move);
    hit.addEventListener("touchstart", move, { passive: true });
    hit.addEventListener("touchmove", move, { passive: true });
    hit.addEventListener("mouseleave", function () { $("tip").hidden = true; $("xh").setAttribute("visibility", "hidden"); });
  }

  function downloadLog(l) {
    var rows = [["time", "skill", "question", "answer", "correct_answer", "correct", "first_try", "mode", "seconds", "speed", "help_style", "help_source", "similar_question"]];
    logFor(l.id).forEach(function (e) {
      rows.push([new Date(e.t).toISOString(), e.skill, e.q, e.a, e.ok, e.correct, e.first, e.mode, Math.round((e.ms || 0) / 100) / 10, e.speed || "",
        e.taught ? e.taught.style : "", e.taught ? e.taught.source : "", !!e.followUp]);
    });
    var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(","); }).join("\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "primer-" + l.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ======================= events ======================= */

  $("kids").addEventListener("click", function (e) {
    var b = e.target.closest(".kid"); if (!b) return;
    current = b.getAttribute("data-id");
    renderHome();
    speak("Hi " + learner(current).name + "!");
  });
  $("btn-add").addEventListener("click", renderAdd);
  $("btn-grownups").addEventListener("click", openGate);
  $("avatars").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    chosenAvatar = b.getAttribute("data-a");
    each("#avatars button", function (x) { x.setAttribute("aria-checked", String(x === b)); });
  });
  $("interests").addEventListener("click", function (e) {
    var b = e.target.closest(".interest"); if (!b) return;
    toggleInterest(chosenInterests, b.getAttribute("data-i"));
    $("interests").innerHTML = interestChips(chosenInterests);
  });
  $("add-save").addEventListener("click", addChild);
  $("kid-name").addEventListener("keydown", function (e) { if (e.key === "Enter") addChild(); });
  $("add-cancel").addEventListener("click", renderWho);

  $("btn-start").addEventListener("click", startLesson);
  $("btn-switch").addEventListener("click", function () { current = null; renderWho(); });
  $("btn-again").addEventListener("click", startLesson);
  $("btn-finish").addEventListener("click", renderHome);
  $("btn-quit").addEventListener("click", function () {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    aiAbort();
    var l = learner(current);
    if (session && session.mode === "lesson") { l.stars = (l.stars || 0) + session.stars; Primer.snapshot(l, Date.now()); save(); }
    renderHome();
  });
  $("btn-say").addEventListener("click", function () {
    var it = session && session.item; if (!it) return;
    speak(it.say || it.prompt);
  });
  $("btn-next").addEventListener("click", function () {
    var f = session.pendingFollow;
    session.pendingFollow = null;
    nextQuestion(f || undefined);
  });

  $("q-options").addEventListener("click", function (e) {
    var b = e.target.closest(".opt"); if (!b || b.disabled) return;
    var v = b.getAttribute("data-v");
    answered(Primer.checkAnswer(session.item, v), (session.item.options.filter(function (o) { return o.value === v; })[0] || {}).label || v, b);
  });
  $("tiles").addEventListener("click", function (e) {
    var b = e.target.closest(".tile"); if (!b || b.disabled) return;
    var it = session.item, i = +b.getAttribute("data-tile");
    if (session.slots.length >= slotCount(it)) return;
    session.slots.push({ text: it.tiles[i], tile: i });
    renderBuild();
    speak(it.tiles[i]);
    if (session.slots.length === slotCount(it)) {
      var answer = built();
      setTimeout(function () { answered(Primer.checkAnswer(it, answer), answer, null); }, 250);
    }
  });
  $("slots").addEventListener("click", function (e) {
    var b = e.target.closest(".slot"); if (!b || b.disabled) return;
    var i = +b.getAttribute("data-slot");
    if (i < session.slots.length) { session.slots.splice(i, 1); renderBuild(); }
  });
  $("btn-clear").addEventListener("click", function () { session.slots = []; renderBuild(); });

  $("gate-ok").addEventListener("click", function () {
    if (+$("gate-a").value === gateAnswer) { viewing = current || viewing; renderParent(); }
    else { $("gate-err").hidden = false; }
  });
  $("gate-a").addEventListener("keydown", function (e) { if (e.key === "Enter") $("gate-ok").click(); });
  $("gate-cancel").addEventListener("click", renderWho);
  $("parent-close").addEventListener("click", function () { current = null; renderWho(); });
  $("parent-tabs").addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    viewing = b.getAttribute("data-id"); renderParent();
  });
  $("parent-body").addEventListener("change", function (e) {
    var l = learner(viewing); if (!l) return;
    l.limits = l.limits || {};
    if (e.target.id === "set-focus") l.focus = e.target.value;
    if (e.target.id === "set-len") l.lessonLength = +e.target.value;
    if (e.target.id === "set-speech") l.speech = e.target.value === "on";
    if (e.target.id === "set-daily") l.limits.daily = +e.target.value;
    if (e.target.id === "set-bed") l.limits.bedtime = e.target.value;
    if (e.target.id === "set-ai") l.ai = e.target.checked;
    save();
  });
  $("parent-body").addEventListener("click", function (e) {
    var l = learner(viewing); if (!l) return;
    var chip = e.target.closest(".interest");
    if (chip) {
      l.interests = toggleInterest(l.interests || [], chip.getAttribute("data-i"));
      save();
      $("set-interests").innerHTML = interestChips(l.interests);
      return;
    }
    if (e.target.id === "dl-log") downloadLog(l);
    if (e.target.id === "redo-place" && confirm("Run the level check again next time " + l.name + " starts a lesson? What they've learned so far is kept as a starting point.")) {
      l.placed = false; save(); renderParent();
    }
    if (e.target.id === "del-kid" && confirm("Delete " + l.name + " and all their progress from this device? This can't be undone.")) {
      data.learners = data.learners.filter(function (x) { return x.id !== l.id; });
      delete data.log[l.id];
      if (current === l.id) current = null;
      viewing = null; save(); renderParent();
    }
  });

  // Read-only hook for automated tests.
  window.PrimerApp = { item: function () { return session && session.item; }, data: function () { return data; } };

  renderWho();
})();
