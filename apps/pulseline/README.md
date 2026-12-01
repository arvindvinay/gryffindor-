# Pulseline

A phone app that reads your health data from **Apple Health** (iPhone) or
**Health Connect** (Android, where Google, Fitbit, Pixel Watch, Samsung Health,
Oura, Garmin and others store their data) and turns it into three daily
scores:

- **Recovery** — how ready your body is today, from last night's HRV, resting
  heart rate, sleep, breathing rate, temperature and blood oxygen, each compared
  with *your own* last 60 days.
- **Sleep** — how well you slept against how much you needed.
- **Strain** — how hard your heart worked today, with a target based on your
  recovery.

Everything is read and scored on the phone. There is no account and no server.

| Today | Sleep | Strain | Trends | Settings |
|---|---|---|---|---|
| ![Today](docs/screenshots/today-dark.png) | ![Sleep](docs/screenshots/sleep-dark.png) | ![Strain](docs/screenshots/strain-dark.png) | ![Trends](docs/screenshots/trends-dark.png) | ![Settings](docs/screenshots/settings-light.png) |

*Screenshots are the web preview with demo data; light and dark mode both work.*

## How it works

```
Apple Health (HealthKit) ──┐                      ┌─► Recovery, Sleep, Strain,
                           ├─► one data model ──► │   Stress, Training load,
Health Connect (Android) ──┘   src/health/types   └─► Trends   (src/engine/*)
```

1. **Read.** `src/health/source.ios.ts` and `src/health/source.android.ts`
   read the last 90 days and convert them into one shared shape
   (`HealthSnapshot`). Metro picks the file by platform; the web build and
   simulators use generated demo data (`src/health/demo.ts`).
2. **Clean up overlaps.** When a watch and a ring both record the same night,
   or a workout is synced by two apps, the source you rank higher in Settings
   wins, so nothing is counted twice (`src/engine/sources.ts`).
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
npm test           # 24 engine tests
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

## Files

```
src/
  app/            screens (Expo Router): index (Today), sleep, strain, trends, settings
  components/     ring, cards, charts, data gate, tab bars (native + web)
  engine/         scoring: sources, sleep, vitals, recovery, strain, stress, daily
  health/         data model, Apple Health + Health Connect adapters, demo data
  state/          loads data, keeps settings, shares the selected day
tests/engine.test.ts
```

Pulseline is a wellness app, not a medical device.
