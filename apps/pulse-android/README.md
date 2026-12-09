# Pulse for Android

A native Android health dashboard: strain, recovery and sleep scores from your own data,
with the reason behind every score. Kotlin, Jetpack Compose, no server. Health data stays
on the phone.

## Data sources

| Source | How | Notes |
|---|---|---|
| **Health Connect** | Read-only permissions, synced on open | Covers Fitbit, Pixel Watch, Samsung Health, Garmin and anything else that writes to Health Connect. Last 30 days. |
| **Apple Health** | Import `export.zip` from the iPhone Health app | An Apple Watch only pairs with an iPhone, so a file import is the only route to Android. Parsed on the device; keeps the latest 120 days. |
| **Demo data** | Toggle in Settings | Clearly labelled; shown only while no real source has data. |

When both real sources have the same day, Health Connect wins field by field and Apple
Health fills the gaps.

## Screens

- **Home**: date navigator, three score rings, a written summary, today's plan, stress and
  energy, health monitor against your baseline, activities.
- **Score detail** (tap a ring): big ring, "Why this score" with every input and its weight,
  zones or sleep stages, and week/month trends.
- **Metric pages** (tap any Health monitor tile or Biology card): the day's value against your
  baseline, a week / month / 3-month trend, recent days you can jump to, and what the metric means.
- **Workout page** (tap any workout): duration, energy, average heart rate and zone, and that day's strain.
- **Fitness**: week strip, cardio load (7-day against 28-day) with a status, workouts.
- **Journal**: yes/no habits per day, and insights on next-day recovery once a habit has
  five "yes" and five "no" days.
- **Biology**: 30-day baselines and trends for HRV, resting HR, sleep, respiratory rate,
  blood oxygen, weight and steps.
- **Settings**: sources, sync, profile (age, sleep goal), demo data, delete all data.

## Scores

All scoring is in `app/src/main/java/app/pulse/health/score/ScoreEngine.kt`, with every
weight a named constant, and is unit-tested in `ScoreEngineTest.kt`.

- **Strain**: minutes in each heart-rate zone, weighted, on a saturating 0–100 curve.
- **Sleep**: duration against need, efficiency, deep + REM share, continuity.
- **Recovery**: HRV and resting HR against your 30-day baseline, sleep, yesterday's strain.
- **Stress**: hourly heart rate above resting baseline.
- **Energy**: starts from sleep and recovery, drains with the day's stress.
- **Cardio load**: 7-day average load against the 28-day average.

Pulse is not a medical device and does not give medical advice.

## Build

GitHub Actions builds a debug APK on every push to `claude/pulse-android`
(workflow: `.github/workflows/pulse-android.yml`). Download the `pulse-apk` artifact from
the run, unzip it, and open `pulse.apk` on the phone.

Locally, with Android Studio or the Android SDK and Gradle 8.13+:

```bash
cd apps/pulse-android
gradle :app:assembleDebug      # APK in app/build/outputs/apk/debug/
gradle :app:testDebugUnitTest
```

Each CI run signs with a fresh debug key, so uninstall the previous build before
installing a new one (this clears Pulse's local data; Health Connect data is untouched).
