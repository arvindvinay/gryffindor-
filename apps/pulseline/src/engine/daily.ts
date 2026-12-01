import type { HealthSnapshot, HrvMethod, IntervalSample, PointSample, Profile, Workout } from '../health/types';
import { DAY, HOUR, addDays, dayKey, mean, startOfDay } from './math';
import { baseline, scoreRecovery, type Recovery } from './recovery';
import {
  buildNights,
  mainNightFor,
  napsFor,
  scoreSleep,
  sleepNeed,
  type Night,
  type SleepNeed,
  type SleepScore,
} from './sleep';
import { dedupeWorkouts, resolveSleepSources } from './sources';
import {
  maxHeartRate,
  strainFromHeartRate,
  strainTarget,
  trainingLoad,
  type StrainResult,
  type StrainTarget,
  type TrainingLoad,
} from './strain';
import { stressForDay, type StressDay } from './stress';
import { overnightVitals, type OvernightVitals } from './vitals';

export interface DayReport {
  date: string;
  dayStart: number;
  night?: Night;
  naps: Night[];
  sleepNeed: SleepNeed;
  sleep?: SleepScore;
  vitals: OvernightVitals;
  recovery?: Recovery;
  strain: StrainResult;
  strainTarget: StrainTarget;
  load: TrainingLoad;
  stress: StressDay;
  steps: number;
  activeKcal: number;
  workouts: Workout[];
  /** Mean heart rate while awake, used for the next night's heart-rate dip. */
  daytimeHr?: number;
}

export interface EngineOptions {
  hrvMethod: HrvMethod;
  /** Defaults to now. Days are computed up to and including this day. */
  now?: number;
}

/** Index of the first item with time >= t in an array sorted by `key`. */
function lowerBound<T>(items: readonly T[], t: number, key: (item: T) => number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (key(items[mid]) < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function slice<T extends { time: number }>(sorted: readonly T[], start: number, end: number): T[] {
  return sorted.slice(lowerBound(sorted, start, (s) => s.time), lowerBound(sorted, end, (s) => s.time));
}

function sliceIntervals(sorted: readonly IntervalSample[], start: number, end: number): IntervalSample[] {
  // Intervals are short (minutes to an hour), so a day of padding finds every overlap.
  return sorted
    .slice(lowerBound(sorted, start - DAY, (s) => s.start), lowerBound(sorted, end, (s) => s.start))
    .filter((s) => s.end > start);
}

const byTime = <T extends { time: number }>(a: readonly T[]) => [...a].sort((x, y) => x.time - y.time);
const byStart = (a: readonly IntervalSample[]) => [...a].sort((x, y) => x.start - y.start);

/**
 * Steps and calories are often counted by both a phone and a watch. Adding
 * sources together would double count, so take the source with the highest
 * total for the day.
 */
function bestSourceTotal(samples: readonly IntervalSample[], start: number, end: number): number {
  const totals = new Map<string, number>();
  for (const s of samples) {
    const len = s.end - s.start;
    const share = len > 0 ? Math.max(0, Math.min(s.end, end) - Math.max(s.start, start)) / len : 1;
    totals.set(s.source, (totals.get(s.source) ?? 0) + s.value * share);
  }
  return Math.round(Math.max(0, ...totals.values()));
}

function percentile(values: readonly number[], p: number): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/** Score every day in the snapshot, oldest first. */
export function computeHistory(snapshot: HealthSnapshot, profile: Profile, options: EngineOptions): DayReport[] {
  const now = options.now ?? Date.now();
  const heartRate = byTime(snapshot.heartRate);
  const steps = byStart(snapshot.steps);
  const energy = byStart(snapshot.activeEnergyKcal);
  const nights = buildNights(resolveSleepSources(snapshot.sleep, profile.sourcePriority));
  const workouts = dedupeWorkouts(snapshot.workouts, profile.sourcePriority);
  // A brief spike from a bad reading shouldn't set max HR, so use the 99.9th percentile.
  const maxHr = maxHeartRate(profile.age, percentile(heartRate.map((h) => h.value), 0.999));
  const windowed: HealthSnapshot = { ...snapshot, heartRate, hrv: byTime(snapshot.hrv) };

  const reports: DayReport[] = [];
  const lastDay = startOfDay(now);
  for (let dayStart = startOfDay(snapshot.rangeStart); dayStart <= lastDay; dayStart = addDays(dayStart, 1)) {
    const dayEnd = Math.min(addDays(dayStart, 1), now);
    const prev = reports[reports.length - 1];
    const history = reports.slice(-60);

    const night = mainNightFor(nights, dayStart);
    const naps = napsFor(nights, dayStart, night);
    const vitals: OvernightVitals = night
      ? overnightVitals(
          {
            ...windowed,
            heartRate: slice(heartRate, night.start - HOUR, night.end + 12 * HOUR),
            hrv: slice(windowed.hrv, night.start - HOUR, night.end + HOUR),
          },
          night,
          options.hrvMethod,
        )
      : {};

    const baselines = {
      hrv: baseline(history.map((r) => (r.vitals.hrvMethod === vitals.hrvMethod ? r.vitals.hrvMs : undefined)), 3),
      restingHr: baseline(history.map((r) => r.vitals.restingHr), 1.5),
      respiratoryRate: baseline(history.map((r) => r.vitals.respiratoryRate), 0.4),
      oxygenSaturation: baseline(history.map((r) => r.vitals.oxygenSaturation), 0.8),
    };

    // Debt is measured against base need plus strain, not the total need, so
    // yesterday's debt repayment doesn't feed back into today's debt.
    const deficit = reports.slice(-7).reduce((t, r) => {
      const owed = r.sleepNeed.baseMin + r.sleepNeed.strainMin;
      return t + Math.max(0, owed - (r.night?.asleepMin ?? owed));
    }, 0);
    const napMin = naps.reduce((t, n) => t + n.asleepMin, 0);
    const need = sleepNeed(profile, prev?.strain.score, deficit, napMin);
    const sleep = night ? scoreSleep(night, need.totalMin, profile.age, vitals.restingHr, prev?.daytimeHr) : undefined;
    const recovery = scoreRecovery({ ...vitals, sleepScore: sleep?.score }, baselines);

    // Heart rate while awake: exclude every sleep that overlaps the day.
    const sleepIntervals = nights
      .filter((n) => n.end > dayStart && n.start < dayEnd)
      .flatMap((n) => n.asleepIntervals);
    const awakeHr: PointSample[] = slice(heartRate, dayStart, dayEnd).filter(
      (h) => !sleepIntervals.some(([a, b]) => h.time >= a && h.time < b),
    );
    const restingHr = vitals.restingHr ?? baselines.restingHr?.mean ?? 60;
    const dayWorkouts = workouts.filter((w) => w.start < dayEnd && w.end > dayStart);
    const strain = strainFromHeartRate(awakeHr, restingHr, maxHr, profile.sex, dayWorkouts);
    const daySteps = sliceIntervals(steps, dayStart, dayEnd);

    reports.push({
      date: dayKey(dayStart),
      dayStart,
      night,
      naps,
      sleepNeed: need,
      sleep,
      vitals,
      recovery,
      strain,
      strainTarget: strainTarget(history.map((r) => r.strain.score), recovery?.score),
      load: trainingLoad([...history.map((r) => r.strain.trimp), strain.trimp]),
      stress: stressForDay(dayStart, dayEnd, awakeHr, daySteps, dayWorkouts, restingHr, maxHr, sleepIntervals),
      steps: bestSourceTotal(daySteps, dayStart, dayEnd),
      activeKcal: bestSourceTotal(sliceIntervals(energy, dayStart, dayEnd), dayStart, dayEnd),
      workouts: dayWorkouts,
      daytimeHr: mean(awakeHr.map((h) => h.value)),
    });
  }
  return reports;
}
