# gryffindor-

Four web apps and one phone app. Three of the web apps are built on free APIs from the
[public-apis](https://github.com/public-apis/public-apis) list, which is copied into
`public-apis/` and kept up to date automatically.

| App | What it does | APIs used (no keys needed) |
|---|---|---|
| **[SafeAir Daily](apps/climate/)** | A personal daily safety check. **Today:** one 0–100 safety score and verdict for heat, air quality, UV, pollen and earthquakes, with tap-to-explain cards, smart tips (best time out, when to air your home, mask, water, sunscreen, umbrella) and advice for your health profile. **Plan:** pick an activity (walk, run, cycle, kids' play, commute, outdoor work) and scrub an interactive 24-hour chart to find the best time. **5 days:** outlook with the best time each day. **Diary:** log how you feel; it spots links between your symptoms and air or heat. **Family:** watch several people and cities. Light/dark theme, °C/°F, share card, installable on your phone. | Open-Meteo (weather, air quality, geocoding), USGS Earthquakes |
| **[Job Radar](apps/jobs/)** | Pulls jobs from several boards and ranks them by how well they fit your résumé. Shows which skills you have and which you're missing for each job, plus the skills that would unlock the most jobs. Your résumé never leaves your browser. | Arbeitnow, Remote OK |
| **[Primer](apps/primer/)** | A tutor for ages 4–10, built to YC's "The Primer" request ([checklist](docs/primer-requirements.md)). A playful **warm-up check** finds each child's level. Lessons adapt after every answer and to **response time**, use the child's **interests** (dinosaurs, space…), and never just mark wrong: a mistake is **re-taught with pictures, a story or steps** (Primer learns which works for each child), then an easier "try one like it" question. Read aloud for pre-readers. Parents get a dashboard: alerts, weekly summary, at-home activities, mastery-over-time chart, "why it's teaching this", time limits, and every answer (CSV). Optional AI stories go through a strict child-safety filter. Nothing leaves the device. | None (optional: your own AI service) |
| **[API Drift Watch](apps/api-watch/)** | Keeps the other two apps working when an outside API changes. Each API has a **contract** listing the exact fields our code reads. Every day a GitHub Action calls each API and compares. If a field was renamed and the fix is safe, it **rewrites the code, runs the tests and opens a pull request**. Anything riskier (type change, removed field, unclear rename) becomes an issue. The page shows a live check and a "simulate API changes" demo. Built for Y Combinator's Fall 2026 request "Self-Maintaining APIs" ([why](docs/investor-research.md)). | All of the above |
| **[Pulseline](apps/pulseline/)** | A phone app (iPhone and Android) that reads **Apple Health**, **Health Connect** and the **Google Health API** and scores each day: **Recovery** (last night's HRV, resting heart rate, sleep, breathing, temperature and blood oxygen against your own 60-day normal), **Sleep** (stages and sleep need), **Strain** (heart-rate effort with a target based on recovery), stress, training load and 30-day trends. Merges watches, rings and apps without double counting. Everything is scored on the phone. | Apple Health, Health Connect (on-device), Google Health API (OAuth) |

The web apps are plain HTML/CSS/JavaScript with no build step and no server. Pulseline is an Expo (React Native) app; see [its README](apps/pulseline/README.md) to run it.

## Run locally

```bash
npm start          # or: python3 -m http.server 8000
# open http://localhost:8000
```

## Tests

```bash
npm test
```

The scoring logic (`apps/climate/risk.js`, `apps/jobs/fit.js`) has no DOM or network
code, so it's unit-tested in Node.

## API Drift Watch

```bash
npm run api-watch          # check the live APIs
npm run api-watch:demo     # run on sample responses with simulated breaking changes
node tools/api-watch.js --apply            # also rewrite code for safe renames
node tools/api-watch.js --update-baseline  # remember today's response shapes, to report new fields later
```

The daily run is `.github/workflows/api-watch.yml`. For it to open pull requests, turn on
**Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**.
Scheduled runs only happen on the default branch; you can also start it from **Actions → API Drift Watch**.
When you change which fields an app reads, update `apps/api-watch/contracts.js` (a test fails if an app
calls an API host that has no contract).

## Publish online (GitHub Pages)

1. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `claude/public-apis-repo-mjuqsh`, or run **Actions → Test and deploy apps → Run workflow**.
3. The site is published at `https://<your-username>.github.io/gryffindor-/`.

## Optional AI features (OmniRoute)

Both apps can use your own [OmniRoute](https://github.com/cheaper-inference/OmniRoute)
AI router, which gives one OpenAI-compatible API in front of many AI providers.

- **Job Radar:** a **✨ Coach me** button on each job explains your fit, drafts a
  cover-letter opener and suggests how to close your skill gaps. Only your skill list is
  sent unless you tick **Send my résumé text**.
- **SafeAir Daily:** a **✨ Your AI briefing** card on the Today tab turns today's
  conditions and your health profile into a short briefing, and you can ask follow-up questions.

**Automatic switching:** if the chosen model is busy, out of credit or sends no answer, the
apps try your **Backup models** in order, then (unless you untick it) other free models from
the service's list, up to 5 tries. The reply says which model answered, and a backup that
worked is tried first for the next 10 minutes. A wrong API key never triggers switching.

With no OmniRoute set up, these features stay hidden and the apps work as before.
The URL, model and key are saved only in your browser. There is no backend and no shared key.

To set it up:

```bash
npm install -g omniroute
# Allow the site to call it from the browser (add your Pages URL and/or local server):
CORS_ALLOWED_ORIGINS=https://<your-username>.github.io,http://localhost:8000 omniroute
```

1. Open the OmniRoute dashboard (default `http://localhost:20128`) and connect at least one AI provider.
2. In Job Radar open **✨ AI coach**, or in SafeAir open **⚙️ Settings → AI briefing**.
3. Enter the URL (`http://localhost:20128`), add the API key if your OmniRoute requires one,
   press **Test connection** and pick a model.

Calling `http://localhost` from the published `https://` site works in Chrome, Edge and Firefox.
Safari blocks it, so in Safari use the local server (`npm start`) or put OmniRoute behind HTTPS.
The client is `assets/ai.js` and is unit-tested in `tests/ai.test.js`.

## Automatic updates of the API list

`.github/workflows/sync-public-apis.yml` checks the original repo every day and commits any
new changes into `public-apis/`. You can also run it by hand from **Actions → Sync public-apis**.
To update by hand:

```bash
git subtree pull --prefix=public-apis https://github.com/public-apis/public-apis master --squash
```

## Limits of this first version

- **SafeAir Daily** keeps everything (people, diary) on your device only. Alerts work only while the page is open. Alerts while the phone is
  locked need a small backend with push notifications (next step). Pollen data covers
  Europe only. The app gives general guidance, not medical advice.
- **Job Radar** fit scores match on keywords against about 100 known skills, so they can miss
  skills phrased unusually. You can add missed skills by hand. The optional AI coach (above)
  gives a written assessment per job but does not change the ranking.
- **AI features** need each person to run or have access to their own OmniRoute. A shared,
  hosted AI for all visitors would need a backend to keep keys and costs under control.
