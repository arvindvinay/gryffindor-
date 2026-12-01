import type { IntervalSample, PointSample, Workout } from '../health/types';
import { MINUTE, clamp, mean, overlap } from './math';

export type StressLevel = 'rest' | 'low' | 'medium' | 'high';

export interface StressBlock {
  start: number;
  level: StressLevel | 'active' | 'none';
  /** Average heart rate in the block, if any. */
  hr?: number;
}

export interface StressDay {
  /** 0–100: average of levels across measured, non-active blocks. */
  score?: number;
  highMinutes: number;
  blocks: StressBlock[];
}

const BLOCK = 15 * MINUTE;
const WORKOUT_COOLDOWN = 12 * MINUTE;
/** Steps per 15 minutes above which raised heart rate is put down to movement. */
const ACTIVE_STEPS = 250;

const LEVEL_VALUE: Record<StressLevel, number> = { rest: 0, low: 33, medium: 66, high: 100 };

/**
 * Physiological stress: heart rate raised above resting while you are not
 * moving. Blocks during or just after a workout, or with lots of steps, are
 * marked active instead, because the raised heart rate is explained.
 */
export function stressForDay(
  dayStart: number,
  dayEnd: number,
  heartRate: readonly PointSample[],
  steps: readonly IntervalSample[],
  workouts: readonly Workout[],
  restingHr: number,
  maxHr: number,
  sleepIntervals: readonly [number, number][],
): StressDay {
  const blocks: StressBlock[] = [];
  let highMinutes = 0;
  const reserve = Math.max(1, maxHr - restingHr);

  for (let t = dayStart; t < dayEnd; t += BLOCK) {
    const end = t + BLOCK;
    if (sleepIntervals.some(([a, b]) => overlap(t, end, a, b) > BLOCK / 2)) continue;
    const hr = mean(heartRate.filter((h) => h.time >= t && h.time < end).map((h) => h.value));
    if (hr === undefined) {
      blocks.push({ start: t, level: 'none' });
      continue;
    }
    const inWorkout = workouts.some((w) => overlap(t, end, w.start, w.end + WORKOUT_COOLDOWN) > 0);
    const stepCount = steps.reduce((sum, s) => {
      const len = s.end - s.start;
      return sum + (len > 0 ? (s.value * overlap(t, end, s.start, s.end)) / len : 0);
    }, 0);
    if (inWorkout || stepCount > ACTIVE_STEPS) {
      blocks.push({ start: t, level: 'active', hr });
      continue;
    }
    const hrr = clamp((hr - restingHr) / reserve, 0, 1);
    const level: StressLevel = hrr < 0.1 ? 'rest' : hrr < 0.2 ? 'low' : hrr < 0.3 ? 'medium' : 'high';
    if (level === 'high') highMinutes += BLOCK / MINUTE;
    blocks.push({ start: t, level, hr });
  }

  const measured = blocks.filter((b): b is StressBlock & { level: StressLevel } =>
    b.level !== 'active' && b.level !== 'none',
  );
  const score = mean(measured.map((b) => LEVEL_VALUE[b.level]));
  return { score: score === undefined ? undefined : Math.round(score), highMinutes, blocks };
}
