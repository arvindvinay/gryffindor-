import { DAY, HOUR, MINUTE, addDays, startOfDay } from '../engine/math';
import {
  emptySnapshot,
  type HealthSnapshot,
  type SleepSegment,
  type SleepStage,
  type WorkoutKind,
} from './types';

/** Small seeded random generator so the demo looks the same on every run. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WATCH = 'Apple Watch';
const RING = 'Oura Ring';
const PHONE = 'iPhone';

interface Plan {
  kind: WorkoutKind;
  minutes: number;
  /** Share of heart-rate reserve. */
  intensity: number;
}

/** Weekly training plan by weekday (0 = Sunday). */
const WEEK: (Plan | undefined)[] = [
  { kind: 'cycle', minutes: 95, intensity: 0.62 },
  { kind: 'run', minutes: 45, intensity: 0.72 },
  { kind: 'strength', minutes: 50, intensity: 0.5 },
  undefined,
  { kind: 'hiit', minutes: 30, intensity: 0.82 },
  { kind: 'walk', minutes: 40, intensity: 0.38 },
  { kind: 'run', minutes: 70, intensity: 0.68 },
];

/**
 * 90 days of realistic data for one person: a watch every night, a ring on
 * some nights (so source priority has something to resolve), a weekly
 * training plan, and a short illness three weeks ago that shows up as raised
 * temperature and breathing rate, lower HRV and higher resting heart rate.
 */
export function generateDemoSnapshot(now = Date.now(), days = 90): HealthSnapshot {
  const rand = mulberry32(7);
  const noise = (scale: number) => (rand() + rand() + rand() - 1.5) * scale;
  const today = startOfDay(now);
  const start = addDays(today, -days);
  const s = emptySnapshot('demo', start, now);

  const baseRhr = 54;
  const baseHrv = 58;
  const maxHr = 186;
  let fatigue = 0;

  for (let d = 0; d <= days; d++) {
    const dayStart = addDays(start, d);
    const weekday = new Date(dayStart).getDay();
    const daysAgo = days - d;
    const sick = daysAgo <= 23 && daysAgo >= 20 ? 1 - Math.abs(daysAgo - 21.5) / 2 : 0;

    // --- Sleep: the night before this day.
    const bedtime = dayStart - 60 * MINUTE + noise(50 * MINUTE) + (weekday === 6 || weekday === 0 ? 50 * MINUTE : 0);
    const sleepMin = 455 + noise(70) - fatigue * 10 + sick * 40;
    const wake = bedtime + sleepMin * MINUTE;
    if (wake > now) continue;
    const segs = sleepCycles(bedtime, wake, rand, WATCH, sick);
    s.sleep.push(...segs);
    if (d % 3 === 0) {
      // The ring also recorded this night, a few minutes offset.
      s.sleep.push(...sleepCycles(bedtime + 4 * MINUTE, wake - 3 * MINUTE, rand, RING, sick));
    }

    // Saturday-night drinks (logged in the demo journal) show up on Sunday morning.
    const afterAlcohol = weekday === 0 ? 1 : 0;
    const rhr = baseRhr + fatigue * 2.2 + sick * 7 + afterAlcohol * 3 + noise(1.6);
    const hrv = baseHrv - fatigue * 6 - sick * 22 - afterAlcohol * 11 + noise(6);
    for (let t = bedtime + 10 * MINUTE; t < wake; t += 5 * MINUTE) {
      const depth = Math.sin(((t - bedtime) / (wake - bedtime)) * Math.PI);
      s.heartRate.push({ time: t, value: Math.round(rhr + 6 - depth * 6 + noise(2)), source: WATCH });
    }
    for (let i = 1; i <= 4; i++) {
      const t = bedtime + ((wake - bedtime) * i) / 5;
      s.hrv.push({ time: t, value: Math.max(12, hrv + noise(8)), method: 'rmssd', source: WATCH });
    }
    s.respiratoryRate.push({ time: wake - HOUR, value: 14.2 + sick * 2.4 + noise(0.4), source: WATCH });
    s.oxygenSaturation.push({ time: wake - 2 * HOUR, value: Math.min(100, 96.8 - sick * 1.8 + noise(0.6)), source: WATCH });
    s.temperatureDeviation.push({ time: wake - HOUR, value: sick * 0.9 + noise(0.15), source: WATCH });

    // --- Day: background heart rate, steps and the planned workout.
    const plan = sick > 0.2 ? undefined : WEEK[weekday];
    const workoutStart = dayStart + (weekday === 0 || weekday === 6 ? 9.5 : 17.5) * HOUR + noise(30 * MINUTE);
    const workoutEnd = plan ? workoutStart + plan.minutes * MINUTE : 0;
    const dayEnd = Math.min(dayStart + 23 * HOUR, now);
    for (let t = wake + 5 * MINUTE; t < dayEnd; t += 5 * MINUTE) {
      if (plan && t >= workoutStart && t < workoutEnd) continue;
      const hour = new Date(t).getHours();
      // A busy, stressful stretch most weekday afternoons.
      const busy = weekday >= 1 && weekday <= 5 && hour >= 14 && hour < 16 ? 18 : 0;
      s.heartRate.push({ time: t, value: Math.round(rhr + 16 + busy + noise(8)), source: WATCH });
    }
    for (let h = 7; h < 22; h++) {
      const t = dayStart + h * HOUR;
      if (t + HOUR > now) break;
      const stepsThisHour = Math.max(0, 450 + noise(500) + (h === 12 || h === 18 ? 900 : 0));
      s.steps.push({ start: t, end: t + HOUR, value: Math.round(stepsThisHour), source: PHONE });
      s.steps.push({ start: t, end: t + HOUR, value: Math.round(stepsThisHour * 0.94), source: WATCH });
      s.activeEnergyKcal.push({ start: t, end: t + HOUR, value: 18 + stepsThisHour * 0.035, source: WATCH });
    }

    if (plan && workoutEnd <= now) {
      for (let t = workoutStart; t < workoutEnd; t += 30_000) {
        const progress = (t - workoutStart) / (workoutEnd - workoutStart);
        const warm = Math.min(1, progress * 6);
        const intervals = plan.kind === 'hiit' ? Math.sin(progress * Math.PI * 16) * 0.12 : 0;
        const hrr = plan.intensity * warm + intervals + noise(0.03);
        s.heartRate.push({ time: t, value: Math.round(rhr + hrr * (maxHr - rhr)), source: WATCH });
      }
      const kcal = plan.minutes * (4 + plan.intensity * 9);
      s.workouts.push({ id: `w${d}`, start: workoutStart, end: workoutEnd, kind: plan.kind, energyKcal: kcal, source: WATCH });
      if (plan.kind === 'run') {
        // The same run also synced from a second app: should be de-duplicated.
        s.workouts.push({ id: `s${d}`, start: workoutStart + MINUTE, end: workoutEnd, kind: 'run', energyKcal: kcal, source: 'Strava' });
      }
      fatigue = Math.min(3, fatigue + plan.intensity * plan.minutes / 45);
    }
    fatigue = Math.max(0, fatigue * 0.55);

    if (d % 7 === 0) s.vo2Max.push({ time: dayStart + 12 * HOUR, value: 47 + d * 0.02 + noise(0.5), source: WATCH });
  }
  s.rangeEnd = Math.max(now, s.rangeStart + DAY);
  return s;
}

/** Roughly 90-minute cycles: deep early in the night, more REM towards morning. */
function sleepCycles(
  start: number,
  end: number,
  rand: () => number,
  source: string,
  sick: number,
): SleepSegment[] {
  const segs: SleepSegment[] = [];
  let t = start;
  let cycle = 0;
  const push = (stage: SleepStage, minutes: number) => {
    const e = Math.min(end, t + minutes * MINUTE);
    if (e > t) segs.push({ start: t, end: e, stage, source });
    t = e;
  };
  push('awake', 6 + rand() * 10);
  while (t < end) {
    const early = Math.max(0, 1 - cycle / 4);
    push('light', 25 + rand() * 20);
    push('deep', (8 + 30 * early) * (1 - sick * 0.4) + rand() * 6);
    push('light', 12 + rand() * 10);
    push('rem', 8 + cycle * 7 + rand() * 8);
    if (rand() < 0.35 + sick * 0.3) push('awake', 3 + rand() * 6);
    cycle++;
  }
  return segs;
}
