/* SafeAir Daily: DEV-ONLY worst-case fixtures (break-ui).
 * Loaded only on localhost when the URL has ?data=demo|worst|empty|one|many
 * (see the inline loader in index.html). In fixture mode the app reads this
 * store instead of localStorage and never saves, so your real data is safe.
 * Never shipped to users: the loader refuses any non-localhost host. */
(function () {
  var mode = new URLSearchParams(location.search).get("data");
  var MODES = ["demo", "worst", "empty", "one", "many"];
  if (MODES.indexOf(mode) === -1) return;

  function place(name, admin1, country, lat, lon) { return { name: name, admin1: admin1, country: country, lat: lat, lon: lon }; }
  function person(id, name, pl, profiles) { return { id: id, name: name, place: pl, profiles: profiles || [], limits: { aqi: null, feelsLike: null } }; }
  function dayKey(daysAgo) {
    var d = new Date(); d.setDate(d.getDate() - daysAgo);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function entry(pid, daysAgo, feeling, symptoms, note, aqi, feels) {
    return { id: pid + "-d" + daysAgo, personId: pid, date: dayKey(daysAgo), feeling: feeling, symptoms: symptoms, note: note, aqi: aqi, feelsLike: feels, place: "" };
  }

  var LONDON = place("London", "England", "United Kingdom", 51.50853, -0.12574);
  var PARIS = place("Paris", "Île-de-France", "France", 48.85341, 2.3488);

  var sets = {};

  sets.demo = {
    people: [person("me", "Me", LONDON), person("mum", "Mum", PARIS, ["elderly"])],
    diary: [entry("me", 1, "good", [], "Walked to work", 42, 14.2), entry("me", 2, "meh", ["Sneezing"], "", 61, 12.8)]
  };

  /* Names respect the form's 30-char maxlength, except the last one: when the
   * name field is left blank the app uses the city name, which has no limit. */
  var ALL_SYMPTOMS = ["Cough", "Wheezing", "Short of breath", "Headache", "Itchy eyes", "Sneezing", "Tired", "Dizzy"];
  var NOTE_140 = "Walked the kids to school along the ring road, then the bus was cancelled so I walked back too; chest felt tight by lunch and eyes itchy";
  sets.worst = {
    people: [
      person("w1", "Christopher Montgomery III", place("Kingstown", "Saint George Parish", "Saint Vincent and the Grenadines", 13.15527, -61.22742), ["asthma", "heart", "elderly", "pregnant", "allergy", "runner"]),
      person("w2", "Đặng Thị Ngọc Hân", place("Thiruvananthapuram", "Kerala", "India", 8.4855, 76.94924)),
      person("w3", "J", place("Kinshasa", "Kinshasa City", "Democratic Republic of Congo", -4.32758, 15.31357)),
      person("w4", "🦊 Fox", place("Bandar Seri Begawan", "Brunei-Muara District", "Brunei", 4.89035, 114.94006)),
      person("w5", "نور الهدى عبد الرحمن", place("Riyadh", "Riyadh Region", "Saudi Arabia", 24.68773, 46.72185)),
      person("w6", "王秀英", place("Beijing", "Beijing", "China", 39.9075, 116.39723)),
      person("w7", "Llanfairpwllgwyngyll", place("Llanfairpwllgwyngyll", "Wales", "United Kingdom", 53.22141, -4.20329))
    ],
    diary: [
      entry("w1", 0, "bad", ALL_SYMPTOMS, NOTE_140, 487, 46.8),
      entry("w1", 1, "meh", ["Short of breath"], "", null, null),
      entry("w1", 2, "great", [], "😷😷😷 mask day", 0, -31.4),
      entry("w1", 3, "good", ["Itchy eyes", "Sneezing"], "bartholomew.fitzgerald@northwind-industries-holdings.example.com says hi", 1000, 22)
    ]
  };

  sets.empty = { people: [], diary: [] };

  sets.one = {
    people: [person("o1", "Me", LONDON)],
    diary: [entry("o1", 0, "good", ["Cough"], "", 1, 1)]
  };

  /* Realistic upper bound: a big family/team watch list and a year of diary. */
  var CITIES = [
    ["Tokyo", "Tokyo", "Japan", 35.6895, 139.69171], ["Delhi", "Delhi", "India", 28.65195, 77.23149],
    ["Lagos", "Lagos", "Nigeria", 6.45407, 3.39467], ["São Paulo", "São Paulo", "Brazil", -23.5475, -46.63611],
    ["Mexico City", "Mexico City", "Mexico", 19.42847, -99.12766], ["Cairo", "Cairo", "Egypt", 30.06263, 31.24967],
    ["Phoenix", "Arizona", "United States", 33.44838, -112.07404], ["Sydney", "New South Wales", "Australia", -33.86785, 151.20732]
  ];
  var many = { people: [], diary: [] };
  for (var i = 0; i < 24; i++) {
    var c = CITIES[i % CITIES.length];
    many.people.push(person("m" + i, ["Grandma", "Grandpa", "Aunt Rosa", "Uncle Tomasz", "Cousin Mei", "Priya", "Sam", "Dana"][i % 8] + " " + (i + 1), place(c[0], c[1], c[2], c[3], c[4])));
  }
  var feels = ["great", "good", "meh", "bad"];
  for (var d = 0; d < 365; d++) many.diary.push(entry("m0", d, feels[d % 4], d % 3 ? [] : ["Cough"], d % 5 ? "" : "Day " + d, (d * 37) % 300, (d % 50) - 10));
  sets.many = many;

  var s = sets[mode];
  window.SAFEAIR_FIXTURE = {
    people: s.people, diary: s.diary, activeId: s.people[0] ? s.people[0].id : null,
    settings: { units: "c", theme: "system" }, tab: new URLSearchParams(location.search).get("tab") || "today"
  };

  /* Bottom-centre segmented control. Plain chrome, not part of the design under test. */
  document.addEventListener("DOMContentLoaded", function () {
    var bar = document.createElement("div");
    bar.setAttribute("style", "position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;display:flex;gap:2px;padding:3px;background:#e5e5e5;border-radius:10px;font:12px/1 system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.2)");
    [["demo", "Demo data"], ["worst", "Worst case"], ["empty", "Empty"], ["one", "One"], ["many", "24 people · 365 days"]].forEach(function (m) {
      var a = document.createElement("a");
      var u = new URL(location.href); u.searchParams.set("data", m[0]);
      a.href = u.toString(); a.textContent = m[1];
      a.setAttribute("style", "padding:7px 10px;border-radius:8px;color:#222;text-decoration:none;white-space:nowrap;" + (m[0] === mode ? "background:#fff;font-weight:600" : ""));
      bar.appendChild(a);
    });
    document.body.appendChild(bar);
  });
})();
