# Pulseline

A phone app that reads your health data from **Apple Health** (iPhone),
**Health Connect** (Android, where Fitbit, Pixel Watch, Samsung Health, Oura,
Garmin and others store their data) and the **Google Health API** (your Google
account's Fitbit, Pixel Watch and Google Health app data, on either phone), and
turns it into three daily scores:

- **Recovery** — how ready your body is today, from last night's HRV, resting
  heart rate, sleep, breathing rate, temperature and blood oxygen, each compared
  with *your own* last 60 days.
- **Sleep** — how well you slept against how much you needed.
- **Strain** — how hard your heart worked today, with a target based on your
  recovery.

Everything is scored on the phone. There is no Pulseline account and no server:
Apple Health and Health Connect data never leave the phone, and Google Health
data goes straight from Google to the phone, only if you connect it.

| Today | Sleep | Strain | Trends | Settings |
|---|---|---|---|---|
| ![Today](docs/screenshots/today-dark.png) | ![Sleep](docs/screenshots/sleep-dark.png) | ![Strain](docs/screenshots/strain-dark.png) | ![Trends](docs/screenshots/trends-dark.png) | ![Settings](docs/screenshots/settings-light.png) |

*Screenshots are the web preview with demo data; light and dark mode both work.*

## How it works

```
Apple Health (HealthKit) ──┐
Health Connect (Android) ──┼─► one data model ──► merge ──► Recovery, Sleep, Strain,
Google Health API (cloud) ─┘   src/health/types             Stress, Training load, Trends
```

1. **Read.** `src/health/source.ios.ts` and `src/health/source.android.ts`
   read the last 90 days from the phone's store; `src/health/google-health.ts`
   reads the same span from the Google Health API. Each converts its data into
   one shared shape (`HealthSnapshot`). Metro picks the phone file by
   platform; the web build and simulators use generated demo data
   (`src/health/demo.ts`).
2. **Merge and clean up overlaps.** Snapshots from every connected source are
   combined. When a watch and a ring both record the same night, a Fitbit
   night reaches both Health Connect and Google Health, or a workout is synced
   by two apps, the source you rank higher in Settings wins, so nothing is
   counted twice (`src/engine/sources.ts`).
3. **Score.** `computeHistory` (`src/engine/daily.ts`) walks day by day, so each
   day is compared only with the days before it.

The engine is plain TypeScript with no React Native imports, so it is unit
tested in Node.

### The scores

| Score | Inputs | Method |
|---|---|---|
| HRV | Beat-to-beat intervals or the store's HRV samples during sleep | RMSSD (default) with missed/extra beats filtered out, or SDNN. One method is used consistently. |
| Resting HR | Heart rate while asleep | Average over the asleep periods; the store's own resting-HR value is a fallback. |
| Baselines | Previous 60 days | Mean and spread; needs 7 days before it's trusted ("calibrating" until then). |
| Recovery (1–100) | HRV, resting HR, sleep score, breathing rate, temperature, blood oxygen | Each becomes a z-score against your baseline (HRV on a log scale). A weighted average goes through the normal curve, so a normal night ≈ 62. A raised breathing rate or temperature only ever lowers it. |
| Sleep (0–100) | Sleep stages, sleep need, heart rate | Time asleep vs need (40%), deep & REM vs age-adjusted targets (20%), efficiency (15%), awakenings (15%), heart-rate dip vs daytime (10%). |
| Sleep need | Base need, yesterday's strain, last 7 nights, naps | Base + up to 45 min for strain + a quarter of the 7-day debt (max 60 min) − naps. |
| Strain (0–100) | Heart rate while awake | Banister TRIMP over heart-rate reserve (resting → max), ignoring readings below 30%, mapped to 100·(1 − e^(−TRIMP/120)). |
| Strain target | Last 28 days of strain, today's recovery | Your usual strain × (0.6 + 0.8 × recovery). |
| Training load | Daily TRIMP | Last 7 days ÷ last 42 days; 0.8–1.3 is the "optimal" band. |
| Stress | Heart rate, steps, workouts | 15-minute blocks of raised heart rate while *not* moving; blocks with workouts (plus 12 min after) or lots of steps count as active instead. |

## Run it

```bash
npm install
npm test           # 32 tests: scoring engine and Google Health client
npm run typecheck
npm run lint
npm run web        # browser preview with demo data
```

Apple Health and Health Connect need native code, so they don't work in Expo
Go. Build a development build on your phone:

```bash
npx expo run:ios       # needs a Mac with Xcode
npx expo run:android   # needs Android Studio, or use EAS:
npx eas-cli@latest build --profile development --platform android
```

### Permissions

- **iOS:** the HealthKit config plugin adds the HealthKit capability and the
  usage text in `app.json`. On first launch, tap **Connect Apple Health** and
  choose which data to share. iOS never tells an app which read permissions
  were refused, so missing data simply shows as "—".
- **Android:** the read permissions are listed in `app.json`. Reading more
  than 30 days back needs the extra "health data history" permission, which
  is requested separately. Publishing on Google Play requires declaring
  Health Connect access in the Play Console.

## Google Health API

[Google Health API](https://developers.google.com/health) (v4,
`health.googleapis.com`) is Google's cloud store for Fitbit, Pixel Watch and
Google Health app data. It replaced the Fitbit Web API, which Google turned off
on 2 November 2026.

**What Pulseline reads**

| Data | API data type | How |
|---|---|---|
| Sleep with stages | `sleep` | list, 25 sessions a page |
| Workouts | `exercise` | list |
| HRV (RMSSD) | `heart-rate-variability` | list |
| Resting heart rate | `daily-resting-heart-rate` | list (daily) |
| Breathing rate | `respiratory-rate-sleep-summary` | list |
| Blood oxygen | `oxygen-saturation` | list |
| Temperature vs normal | `daily-sleep-temperature-derivations` | nightly − baseline |
| VO₂ max | `daily-vo2-max` | list (daily) |
| Heart rate | `heart-rate` | roll-up: 1-minute averages, 14 days per request (stored per second, so listing would be millions of points) |
| Steps, active calories | `steps`, `active-energy-burned` | roll-up: 15-minute sums |

Scopes, all read-only: `googlehealth.sleep.readonly`,
`googlehealth.activity_and_fitness.readonly`,
`googlehealth.health_metrics_and_measurements.readonly`. If the person
doesn't grant one, or their device doesn't record a type, that type is skipped
and the rest still load; Settings lists what was skipped.

**Setting it up** (one-time, in your own Google Cloud project):

1. In [Google Cloud console](https://console.cloud.google.com/), create a
   project and enable the **Google Health API**.
2. Configure the **OAuth consent screen** and add the three scopes above.
   While the app is in testing, add your Google account as a test user. Health
   scopes are sensitive, so a public release needs Google's app verification.
3. Create OAuth client IDs under **Credentials**:
   - **iOS** client for bundle ID `com.pulseline.app`. Put its client ID in
     `.env` as `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (see `.env.example`).
     `app.config.ts` then registers the sign-in URL scheme.
   - **Android** client for package `com.pulseline.app` with the SHA-1 of your
     signing key (`npx eas-cli@latest credentials` shows it for EAS builds).
     Nothing to put in `.env`; Google matches it by package and key.
4. Rebuild the development build. **Settings → Google Health → Connect**.

Sign-in uses the native Google Sign-In SDK
([@react-native-google-signin/google-signin](https://react-native-google-signin.github.io/docs/install)),
which keeps and refreshes the access token on the device. On a 401 the client
drops the cached token and retries once.

## Files

```
src/
  app/            screens (Expo Router): index (Today), sleep, strain, trends, settings
  components/     ring, cards, charts, data gate, tab bars (native + web)
  engine/         scoring: sources, sleep, vitals, recovery, strain, stress, daily
  health/         data model; Apple Health, Health Connect and Google Health API
                  adapters; merge; demo data
  state/          loads data, keeps settings, shares the selected day
tests/            engine.test.ts, google-health.test.ts (fake fetch with API-shaped responses)
```

Pulseline is a wellness app, not a medical device.
