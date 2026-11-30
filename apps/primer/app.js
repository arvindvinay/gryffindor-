(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var KEY = "primer.v1";
  var LOG_MAX = 3000;
  var AVATARS = ["🦊", "🐼", "🦁", "🐸", "🐙", "🦄", "🐢", "🐧", "🦖", "🐝", "🐬", "🦉"];
  var PRAISE = ["Great job!", "You got it!", "Brilliant!", "Super!", "Well done!", "Yes!", "Fantastic!"];
  var rng = Math.random;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------------- storage (this device only) ---------------- */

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

  /* ---------------- speech & sounds ---------------- */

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
    var u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = 0.85; u.pitch = 1.1;
    speechSynthesis.speak(u);
  }

  var audio = null;
  function chime(good) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var notes = good ? [660, 880] : [300];
      notes.forEach(function (f, i) {
        var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.12;
        o.frequency.value = f; o.type = "sine";
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.3);
      });
    } catch (e) { /* sound is optional */ }
  }

  /* ---------------- views ---------------- */

  function show(id) {
    Array.prototype.forEach.call(document.querySelectorAll(".view"), function (v) { v.hidden = v.id !== id; });
    window.scrollTo(0, 0);
  }

  var current = null; // id of the child using the app

  function renderWho() {
    $("kids").innerHTML = data.learners.map(function (l) {
      return '<button class="kid" type="button" data-id="' + esc(l.id) + '"><span class="face">' + esc(l.avatar) +
        '</span>' + esc(l.name) + '<span class="meta">⭐ ' + (l.stars || 0) + "</span></button>";
    }).join("");
    show("v-who");
  }

  function renderHome() {
    var l = learner(current);
    $("home-avatar").textContent = l.avatar;
    $("home-hi").textContent = "Hi " + l.name + "!";
    $("home-stars").textContent = "⭐ " + (l.stars || 0) + " stars";
    show("v-home");
  }

  /* ---------------- add a child ---------------- */

  var chosenAvatar = AVATARS[0];
  function renderAdd() {
    $("kid-name").value = "";
    $("add-err").hidden = true;
    chosenAvatar = AVATARS[Math.floor(rng() * AVATARS.length)];
    $("avatars").innerHTML = AVATARS.map(function (a) {
      return '<button type="button" role="radio" aria-checked="' + (a === chosenAvatar) + '" aria-label="' + a + '" data-a="' + a + '">' + a + "</button>";
    }).join("");
    show("v-add");
    $("kid-name").focus();
  }

  function addChild() {
    var name = $("kid-name").value.trim();
    if (!name) { $("add-err").textContent = "Please type a name."; $("add-err").hidden = false; return; }
    var l = { id: "k" + Date.now().toString(36), name: name, age: +$("kid-age").value, avatar: chosenAvatar,
      skills: {}, stars: 0, placed: false, focus: "both", speech: true, lessonLength: 10, created: Date.now() };
    data.learners.push(l);
    save();
    current = l.id;
    startPlacement();
  }

  /* ---------------- lesson player ---------------- */
  // session: { mode: "lesson"|"placement", turn, length, item, attempts, stars, firstRight }

  var session = null;

  function startLesson() {
    var l = learner(current);
    if (!l.placed) return startPlacement();
    session = { mode: "lesson", turn: 0, length: l.lessonLength || 10, stars: 0, firstRight: 0, lastPrompt: null };
    $("banner").hidden = true;
    show("v-lesson");
    nextQuestion();
  }

  function startPlacement() {
    var l = learner(current);
    session = { mode: "placement", turn: 0, length: 0, stars: 0, firstRight: 0, pl: Primer.newPlacement(l.age) };
    $("banner").textContent = "Let's see what you already know. It's OK if something is new!";
    $("banner").hidden = false;
    show("v-lesson");
    nextQuestion();
  }

  function nextQuestion() {
    var l = learner(current), item;
    if (session.mode === "placement") {
      var step = Primer.placementNext(session.pl);
      if (!step) return finishPlacement();
      item = step.skill.make(rng);
      item.skill = step.skill.id;
      session.subject = step.subject;
    } else {
      if (session.turn >= session.length) return finishLesson();
      item = Primer.nextItem(l, session.turn, rng, session.lastPrompt);
      session.lastPrompt = item.prompt + item.visual;
    }
    session.item = item;
    session.attempts = 0;
    session.shownAt = Date.now();
    renderQuestion();
  }

  function renderDots() {
    var n = session.mode === "placement" ? 0 : session.length;
    var html = "";
    for (var i = 0; i < n; i++) html += '<span class="' + (i < session.turn ? "done" : i === session.turn ? "now" : "") + '"></span>';
    $("dots").innerHTML = html;
  }

  function renderQuestion() {
    var it = session.item;
    renderDots();
    $("q-visual").textContent = it.visual || "";
    $("q-prompt").textContent = it.prompt;
    $("q-prompt").className = "q-prompt" + (it.skill === "sentences" ? " sentence" : "");
    $("q-hint").hidden = true;
    $("btn-next").hidden = true;
    if (it.kind === "build") {
      $("q-options").innerHTML = "";
      $("q-build").hidden = false;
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
    // Sentence questions are for reading practice, so they aren't read aloud unless the child asks.
    speak(it.say);
  }

  function renderBuild() {
    var it = session.item;
    var used = session.slots.map(function (s) { return s.tile; });
    var html = "";
    for (var i = 0; i < it.answer.length; i++) {
      var s = session.slots[i];
      html += '<button class="slot' + (s ? " filled" : "") + '" type="button" data-slot="' + i + '" aria-label="Letter ' + (i + 1) + '">' + (s ? esc(s.letter) : "") + "</button>";
    }
    $("slots").innerHTML = html;
    $("slots").className = "slots";
    $("tiles").innerHTML = it.tiles.map(function (t, i) {
      return '<button class="tile" type="button" data-tile="' + i + '"' + (used.indexOf(i) >= 0 ? " disabled" : "") + ">" + esc(t) + "</button>";
    }).join("");
  }

  function record(correct, given) {
    var it = session.item, l = learner(current), first = session.attempts === 1;
    logFor(current).push({ t: Date.now(), skill: it.skill, q: it.prompt + (it.visual && it.kind === "choice" && it.visual.length < 12 ? " " + it.visual : ""),
      a: String(given), ok: String(it.answer), correct: correct, first: first, mode: session.mode, ms: Date.now() - session.shownAt });
    var lg = logFor(current);
    if (lg.length > LOG_MAX) lg.splice(0, lg.length - LOG_MAX);
    if (first && session.mode === "lesson") {
      l.skills[it.skill] = Primer.update(Primer.getState(l, it.skill), correct, Primer.guessRate(it));
    }
    save();
  }

  function answered(correct, given, el) {
    var it = session.item;
    session.attempts++;
    record(correct, given);

    if (session.mode === "placement") {
      // No hints or retries during the check: just move on kindly.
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
      if (session.attempts === 1) { session.stars++; session.firstRight++; }
      if (el) el.classList.add("right", "pop");
      if (it.kind === "build") $("slots").className = "slots right";
      chime(true);
      speak(pick(PRAISE));
      lock();
      session.turn++;
      setTimeout(nextQuestion, 1100);
      return;
    }

    chime(false);
    if (el) { el.classList.add("wrong"); el.disabled = true; }
    var box = $("q-options").parentNode;
    box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake");

    if (session.attempts === 1) {
      // First miss: a hint and another go.
      var h = it.hint || {};
      $("q-hint").innerHTML = "💡 " + esc(h.text || "Have another look.") + (h.visual ? '<span class="hv">' + esc(h.visual) + "</span>" : "");
      $("q-hint").hidden = false;
      speak(h.say || h.text);
      if (it.kind === "build") { session.slots = []; setTimeout(renderBuild, 500); }
    } else {
      // Second miss: show the answer gently, then move on.
      lock();
      if (it.kind === "build") {
        session.slots = it.answer.split("").map(function (c) { return { letter: c, tile: -1 }; });
        renderBuild();
        $("slots").className = "slots right";
      } else {
        Array.prototype.forEach.call(document.querySelectorAll(".opt"), function (b) {
          if (b.getAttribute("data-v").toLowerCase() === String(it.answer).toLowerCase()) b.classList.add("right");
        });
      }
      var label = it.kind === "build" ? it.answer : (it.options.filter(function (o) { return o.value === it.answer; })[0] || {}).label;
      var spoken = it.skill === "compare" ? "This group has more." : "It's " + label + ".";
      $("q-hint").innerHTML = "👉 " + esc(spoken) + " You'll see this again soon.";
      $("q-hint").hidden = false;
      speak(spoken);
      session.turn++;
      $("btn-next").hidden = false;
      $("btn-next").focus();
    }
  }

  function lock() {
    Array.prototype.forEach.call(document.querySelectorAll(".opt, .tile, .slot"), function (b) { b.disabled = true; });
  }

  function pick(a) { return a[Math.floor(rng() * a.length)]; }

  function finishPlacement() {
    var l = learner(current);
    var res = Primer.placementResult(session.pl);
    Object.keys(res).forEach(function (k) { l.skills[k] = res[k]; });
    l.placed = true;
    save();
    $("done-title").textContent = "All done, " + l.name + "!";
    $("done-stars").textContent = "⭐ ⭐ ⭐";
    l.stars = (l.stars || 0) + 3;
    save();
    $("done-note").textContent = "Now Primer knows where to start.";
    $("btn-again").textContent = "▶ Start learning!";
    show("v-done");
    speak("All done! Now let's start learning.");
  }

  function finishLesson() {
    var l = learner(current);
    l.stars = (l.stars || 0) + session.stars;
    save();
    $("done-title").textContent = pick(["Amazing work", "Great learning", "You did it"]) + ", " + l.name + "!";
    $("done-stars").textContent = session.stars ? "You earned " + repeatStar(session.stars) : "You kept trying. That's how we learn!";
    $("done-note").textContent = "⭐ " + l.stars + " stars in total";
    $("btn-again").textContent = "▶ One more!";
    show("v-done");
    speak(session.stars ? "You earned " + session.stars + " stars!" : "You kept trying. Well done!");
  }
  function repeatStar(n) { var s = ""; for (var i = 0; i < Math.min(n, 15); i++) s += "⭐"; return s; }

  /* ---------------- grown-ups ---------------- */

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
      return '<button class="chip" type="button" data-id="' + esc(l.id) + '" aria-pressed="' + (l.id === viewing) + '">' + esc(l.avatar + " " + l.name) + "</button>";
    }).join("");

    var l = learner(viewing), log = logFor(l.id), s = Primer.summary(l, log);
    var minutes = Math.round(log.filter(function (e) { return e.t >= Date.now() - 7 * 864e5; })
      .reduce(function (sum, e) { return sum + Math.min(e.ms || 0, 120000); }, 0) / 60000);
    var html = "";
    if (!l.placed) html += '<div class="note">' + esc(l.name) + " hasn't finished the level check yet. It runs at the start of the next lesson.</div>";

    html += '<div class="card"><h2>This week</h2><div class="stats">' +
      stat(s.daysThisWeek, "days practised") + stat(minutes, "minutes") + stat(s.answeredThisWeek, "questions answered") +
      stat(l.stars || 0, "stars earned") + "</div>";
    var notes = [];
    ["math", "reading"].forEach(function (k) {
      var sub = s.subjects[k];
      if (sub.struggling.length) notes.push("Finding <strong>" + esc(sub.struggling.join(", ")) + "</strong> tricky. Try it together away from the screen.");
    });
    if (!s.daysThisWeek && l.placed) notes.push("No practice this week yet. 10 minutes a day works better than one long session.");
    html += notes.map(function (n) { return '<div class="note">' + n + "</div>"; }).join("") + "</div>";

    [["math", "Maths"], ["reading", "Reading & spelling"]].forEach(function (pair) {
      var sub = s.subjects[pair[0]];
      html += '<div class="card"><h2>' + pair[1] + "</h2>" +
        '<p class="small muted">' + sub.mastered + " of " + sub.total + " skills mastered" +
        (sub.weekAccuracy != null ? " · " + sub.weekAccuracy + "% right first time this week" : "") +
        (sub.next ? " · Working on: <strong>" + esc(sub.next) + "</strong>" : "") + "</p>" +
        sub.skills.map(function (k) {
          var label = { mastered: "Mastered", learning: "Learning", ready: "Up next", locked: "Later" }[k.status];
          return '<div class="skill-row"><span>' + esc(k.title) + '</span><span class="bar" title="' + Math.round(k.p * 100) +
            '% sure"><i style="width:' + Math.round(k.p * 100) + '%"></i></span><span class="tag ' + k.status + '">' + label + "</span></div>";
        }).join("") + "</div>";
    });

    html += '<div class="card"><h2>Settings for ' + esc(l.name) + '</h2><div class="settings">' +
      '<div><label for="set-focus">Practise</label><select id="set-focus">' +
      opt("both", "Maths and reading", l.focus) + opt("math", "Maths only", l.focus) + opt("reading", "Reading only", l.focus) + "</select></div>" +
      '<div><label for="set-len">Lesson length</label><select id="set-len">' +
      opt("5", "5 questions (~3 min)", String(l.lessonLength)) + opt("10", "10 questions (~6 min)", String(l.lessonLength)) +
      opt("15", "15 questions (~10 min)", String(l.lessonLength)) + "</select></div>" +
      '<div><label for="set-speech">Read questions aloud</label><select id="set-speech">' +
      opt("on", "On", l.speech === false ? "off" : "on") + opt("off", "Off", l.speech === false ? "off" : "on") + "</select></div>" +
      '</div><div class="row mt"><button id="redo-place" class="secondary" type="button">Redo the level check</button>' +
      '<button id="del-kid" class="danger" type="button">Delete ' + esc(l.name) + "</button></div></div>";

    var recent = log.slice(-40).reverse();
    html += '<div class="card"><h2>Every answer</h2><p class="small muted">The full record of what was asked and answered, so you can check what Primer is doing. Stored only on this device.</p>' +
      (recent.length ? '<div class="log-wrap"><table class="log"><thead><tr><th>When</th><th>Question</th><th>Answer</th><th></th></tr></thead><tbody>' +
        recent.map(function (e) {
          return "<tr><td>" + esc(new Date(e.t).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })) +
            "</td><td>" + esc(e.q) + '<br><span class="muted small">' + esc((Primer.byId[e.skill] || {}).title || e.skill) + (e.mode === "placement" ? " · level check" : "") +
            "</span></td><td>" + esc(e.a) + (e.correct ? "" : ' <span class="muted small">(answer: ' + esc(e.ok) + ")</span>") + "</td><td>" + (e.correct ? "✅" : "❌") + "</td></tr>";
        }).join("") + "</tbody></table></div>" : '<p class="muted">Nothing yet.</p>') +
      '<div class="row mt"><button id="dl-log" class="secondary" type="button"' + (log.length ? "" : " disabled") + '>Download all (CSV)</button></div></div>';

    $("parent-body").innerHTML = html;
  }
  function stat(v, label) { return '<div class="stat"><b>' + esc(v) + "</b><span>" + esc(label) + "</span></div>"; }
  function opt(v, label, cur) { return '<option value="' + v + '"' + (v === cur ? " selected" : "") + ">" + esc(label) + "</option>"; }

  function downloadLog(l) {
    var rows = [["time", "skill", "question", "answer", "correct_answer", "correct", "first_try", "mode", "seconds"]];
    logFor(l.id).forEach(function (e) {
      rows.push([new Date(e.t).toISOString(), e.skill, e.q, e.a, e.ok, e.correct, e.first, e.mode, Math.round((e.ms || 0) / 100) / 10]);
    });
    var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(","); }).join("\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "primer-" + l.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------------- events ---------------- */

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
    Array.prototype.forEach.call($("avatars").children, function (x) { x.setAttribute("aria-checked", String(x === b)); });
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
    renderHome();
  });
  $("btn-say").addEventListener("click", function () {
    var it = session && session.item; if (!it) return;
    speak(it.say || it.prompt);
  });
  $("btn-next").addEventListener("click", nextQuestion);

  $("q-options").addEventListener("click", function (e) {
    var b = e.target.closest(".opt"); if (!b || b.disabled) return;
    var v = b.getAttribute("data-v");
    answered(Primer.checkAnswer(session.item, v), (session.item.options.filter(function (o) { return o.value === v; })[0] || {}).label || v, b);
  });
  $("tiles").addEventListener("click", function (e) {
    var b = e.target.closest(".tile"); if (!b || b.disabled) return;
    var it = session.item, i = +b.getAttribute("data-tile");
    if (session.slots.length >= it.answer.length) return;
    session.slots.push({ letter: it.tiles[i], tile: i });
    renderBuild();
    speak(it.tiles[i]);
    if (session.slots.length === it.answer.length) {
      var word = session.slots.map(function (s) { return s.letter; }).join("");
      setTimeout(function () { answered(Primer.checkAnswer(it, word), word, null); }, 250);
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
    if (e.target.id === "set-focus") l.focus = e.target.value;
    if (e.target.id === "set-len") l.lessonLength = +e.target.value;
    if (e.target.id === "set-speech") l.speech = e.target.value === "on";
    save();
  });
  $("parent-body").addEventListener("click", function (e) {
    var l = learner(viewing); if (!l) return;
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
  window.PrimerApp = { item: function () { return session && session.item; } };

  renderWho();
})();
