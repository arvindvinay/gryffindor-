const test = require("node:test");
const assert = require("node:assert/strict");
const Fit = require("../apps/jobs/fit.js");

test("extractSkills respects word boundaries", () => {
  const s = Fit.extractSkills("Senior JavaScript dev. Node.js, React, C++ and C#. Some Java.");
  for (const k of ["JavaScript", "Node.js", "React", "C++", "C#", "Java"]) assert.ok(s.includes(k), k);
  assert.ok(!Fit.extractSkills("We use JavaScript").includes("Java"), "java must not match javascript");
  assert.ok(!Fit.extractSkills("reactive programming").includes("React"));
  assert.ok(!Fit.extractSkills("You will excel at the rest of the work").includes("Excel"));
  assert.ok(!Fit.extractSkills("Let's go to the office").includes("Go"));
  assert.ok(Fit.extractSkills("Backend in Golang").includes("Go"));
});

test("fit: matched, missing and score", () => {
  const job = { title: "Frontend Engineer (React, TypeScript)", tags: ["react"], description: "Next.js, Jest, GraphQL and AWS." };
  const f = Fit.fit(["React", "TypeScript", "Next.js", "Testing"], job);
  assert.deepEqual(f.matched.sort(), ["Next.js", "React", "Testing", "TypeScript"].sort());
  assert.deepEqual(f.missing.sort(), ["AWS", "GraphQL"]);
  assert.ok(f.score >= 75 && f.score <= 100, "score " + f.score);
});

test("fit: role keywords boost or penalise", () => {
  const job = { title: "React Developer", tags: [], description: "React and CSS" };
  const base = Fit.fit(["React"], job).score;
  assert.ok(Fit.fit(["React"], job, { roles: ["react developer"] }).score > base);
  assert.ok(Fit.fit(["React"], job, { roles: ["data scientist"] }).score < base);
});

test("fit: no recognisable skills gives null unless the title matches", () => {
  const job = { title: "Barista", tags: [], description: "Make great coffee" };
  assert.equal(Fit.fit(["React"], job).score, null);
  assert.equal(Fit.fit([], job, { roles: ["barista"] }).score, 60);
});

test("rank sorts by score then recency; skillGaps counts missing skills", () => {
  const jobs = [
    { id: "a", title: "Python Dev", tags: [], description: "Python, Django, AWS", postedAt: 1 },
    { id: "b", title: "Python Dev", tags: [], description: "Python, Django, Docker", postedAt: 2 },
    { id: "c", title: "Rust Dev", tags: [], description: "Rust", postedAt: 3 }
  ];
  const r = Fit.rank(jobs, ["Python", "Django"]);
  assert.deepEqual(r.map((j) => j.id), ["b", "a", "c"]);
  const gaps = Fit.skillGaps(r);
  assert.ok(gaps.some((g) => g.skill === "AWS" && g.jobs === 1));
  assert.ok(gaps.some((g) => g.skill === "Docker" && g.jobs === 1));
});

test("normalisers handle real API shapes", () => {
  const an = Fit.fromArbeitnow({ data: [{ slug: "x", title: "Dev", company_name: "Co", description: "<p>React &amp; Node</p>", remote: true, url: "https://a", tags: ["IT"], job_types: ["full time"], location: "Berlin", created_at: 1700000000 }] });
  assert.equal(an[0].id, "arbeitnow:x");
  assert.equal(an[0].description, "React & Node");
  assert.equal(an[0].postedAt, 1700000000000);
  const ro = Fit.fromRemoteOK([{ legal: "terms" }, { id: "9", position: "SRE", company: "Z", tags: ["aws"], description: "k8s", url: "https://r", epoch: 1700000000, salary_min: 90000, salary_max: 120000 }]);
  assert.equal(ro.length, 1, "legal notice entry is skipped");
  assert.equal(ro[0].salary, "$90k–$120k");
  assert.equal(Fit.dedupe([an[0], Object.assign({}, an[0], { id: "dup" })]).length, 1);
});

test("role bonus never reaches 100% while a skill is missing", () => {
  const job = { title: "React Developer", tags: [], description: "React, TypeScript, GraphQL" };
  assert.equal(Fit.fit(["React", "TypeScript"], job, { roles: ["react"] }).score, 95);
  assert.equal(Fit.fit(["React", "TypeScript", "GraphQL"], job, { roles: ["react"] }).score, 100);
  assert.ok(!Fit.extractSkills("Next.js").includes("JavaScript"));
});

test("accented letters are word characters (no TypeScript inside German words)", () => {
  assert.ok(!Fit.extractSkills("Unterstützung bei der Liquiditätsplanung").includes("TypeScript"));
  assert.ok(!Fit.extractSkills("Qualitätsanspruch täglich").includes("TypeScript"));
  assert.ok(Fit.extractSkills("Stack: JS/TS, React").includes("TypeScript"));
  assert.ok(!Fit.extractSkills("bottles of 500 ml").includes("Machine Learning"));
  assert.ok(!Fit.extractSkills("we ship containers worldwide").includes("Docker"));
});

test("implied skills: React/TypeScript developers aren't told they lack JavaScript", () => {
  const job = { title: "Frontend Engineer", tags: ["javascript", "html", "css"], description: "JavaScript, HTML and CSS." };
  const f = Fit.fit(["React", "TypeScript"], job);
  assert.ok(f.matched.includes("JavaScript") && f.matched.includes("HTML/CSS"));
  assert.deepEqual(f.missing, []);
  assert.ok(Fit.withImplied(["Django"]).includes("Python"));
  assert.ok(Fit.withImplied(["Next.js"]).includes("JavaScript"));
});

test("broad words in descriptions are not requirements", () => {
  const job = { title: "Frontend Engineer", tags: ["react"], description: "React. Security matters. Work with our sales team. Great communication skills." };
  const f = Fit.fit(["React"], job);
  for (const s of ["Security", "Sales", "Communication"]) assert.ok(!f.jobSkills.includes(s), s);
  const sales = Fit.fit(["Sales"], { title: "Sales Manager", tags: ["sales"], description: "" });
  assert.ok(sales.matched.includes("Sales"));
});

test("one shared skill is not a near-perfect match", () => {
  const f = Fit.fit(["Python"], { title: "Data Academy", tags: [], description: "Learn Python." });
  assert.ok(f.score < 80, "score " + f.score);
});

test("role matching handles spellings and synonyms", () => {
  assert.ok(Fit.roleMatch("Senior Front-End Engineer", ["frontend developer"]));
  assert.ok(Fit.roleMatch("Full Stack Developer (React)", ["fullstack"]));
  assert.ok(Fit.roleMatch("React Engineer", ["react developer"]));
  assert.ok(Fit.roleMatch("Backend-Entwickler (m/w/d)", ["backend developer"]));
  assert.ok(!Fit.roleMatch("Senior Product Designer", ["frontend", "react developer"]));
  assert.ok(!Fit.roleMatch("Data Engineer", ["data analyst"]));
});

test("non-matching roles rank below matching ones", () => {
  const roles = ["frontend developer"];
  const designer = Fit.fit(["React", "Figma"], { title: "Senior Product Designer", tags: [], description: "Figma, React, UX design" }, { roles });
  const fe = Fit.fit(["React", "Figma"], { title: "Frontend Engineer", tags: [], description: "React and Figma" }, { roles });
  assert.ok(fe.score > designer.score + 20, fe.score + " vs " + designer.score);
});

test("SAP and security skills are recognised", () => {
  const s = Fit.extractSkills("SAP Security consultant: SAP GRC, S/4HANA roles and authorizations, BTP, SailPoint, Splunk SIEM");
  for (const k of ["SAP", "SAP Security", "IAM", "Cybersecurity", "GRC"]) assert.ok(s.includes(k), k);
  assert.ok(!Fit.extractSkills("we use a pam spray and sod the lawn").includes("IAM"));
  const f = Fit.fit(["SAP Security"], { title: "SAP Security Analyst", tags: [], description: "SAP GRC access control, roles and authorizations" });
  assert.ok(f.score >= 75, "score " + f.score);
});

test("search links for other job sites", () => {
  assert.equal(Fit.searchQuery(["sap security", "iam"], ["SAP"]), "sap security");
  assert.equal(Fit.searchQuery([], ["SAP", "IAM", "GRC", "Cybersecurity"]), "SAP IAM GRC");
  assert.deepEqual(Fit.searchLinks("", "x", false), []);
  const links = Fit.searchLinks("sap security", "Bengaluru", true);
  assert.deepEqual(links.map((l) => l.name), ["LinkedIn", "Indeed", "Dice", "Glassdoor", "Company career sites"]);
  const by = Object.fromEntries(links.map((l) => [l.name, new URL(l.url)]));
  assert.equal(by.LinkedIn.searchParams.get("keywords"), "sap security");
  assert.equal(by.LinkedIn.searchParams.get("location"), "Bengaluru");
  assert.equal(by.LinkedIn.searchParams.get("f_WT"), "2");
  assert.equal(by.Indeed.searchParams.get("q"), "sap security");
  assert.equal(by.Dice.searchParams.get("q"), "sap security");
  assert.match(by["Company career sites"].searchParams.get("q"), /site:boards\.greenhouse\.io OR site:jobs\.lever\.co/);
  for (const l of links) assert.equal(new URL(l.url).protocol, "https:");
});

test("skills outside the built-in list still match (any profession)", () => {
  const job = { title: "Staff Nurse - ICU", tags: ["healthcare"], description: "Provide patient care in the ICU. BLS and ACLS certification required." };
  const f = Fit.fit(["Patient care", "ICU", "BLS/ACLS"], job, { roles: ["nurse"] });
  assert.deepEqual(f.matched.sort(), ["BLS/ACLS", "ICU", "Patient care"].sort());
  assert.ok(f.score >= 90, "score " + f.score);
  const other = Fit.fit(["Patient care", "ICU"], { title: "Accountant", tags: [], description: "Tally and GST filing" }, { roles: ["nurse"] });
  assert.equal(other.score, null);
  assert.ok(Fit.fit(["Tally ERP", "GST filing"], { title: "Accountant", tags: [], description: "Tally ERP and GST filing" }).score >= 75);
  assert.ok(!Fit.fit(["ICU"], { title: "x", tags: [], description: "a quick music lesson" }).matched.includes("ICU"));
});
