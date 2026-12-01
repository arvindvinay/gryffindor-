import type { PointSample, Profile, Workout } from '../health/types';
import { MINUTE, clamp, mean } from './math';

/** Tanaka estimate of maximum heart rate; raised if the person has gone higher. */
export function maxHeartRate(age: number, observedMax?: number): number {
  const estimate = 208 - 0.7 * age;
  return observedMax !== undefined && observedMax > estimate ? observedMax : estimate;
}

export const ZONES = [
  { key: 1, label: 'Zone 1', from: 0.5 },
  { key: 2, label: 'Zone 2', from: 0.6 },
  { key: 3, label: 'Zone 3', from: 0.7 },
  { key: 4, label: 'Zone 4', from: 0.8 },
  { key: 5, label: 'Zone 5', from: 0.9 },
] as const;

export interface StrainResult {
  /** 0–100. Logarithmic: each extra point is harder to earn than the last. */
  score: number;
  /** Banister training impulse, the raw load behind the score. */
  trimp: number;
  zoneMinutes: number[];
  workoutTrimp: number;
}

/** Gaps longer than this between readings are not assumed to share a heart rate. */
const MAX_SAMPLE_GAP = 10 * MINUTE;

/**
 * Training impulse (Banister TRIMP): minutes weighted by how hard the heart is
 * working, as a share of heart-rate reserve (resting → max). The exponential
 * weighting makes hard minutes count far more than easy ones. Readings below
 * 30% of reserve (sitting, standing) are ignored.
 */
export function strainFromHeartRate(
  samples: readonly PointSample[],
  restingHr: number,
  maxHr: number,
  sex: Profile['sex'],
  workouts: readonly Workout[] = [],
): StrainResult {
  const [a, b] = sex === 'female' ? [0.86, 1.67] : sex === 'male' ? [0.64, 1.92] : [0.75, 1.8];
  const sorted = [...samples].sort((x, y) => x.time - y.time);
  const zoneMinutes = [0, 0, 0, 0, 0];
  let trimp = 0;
  let workoutTrimp = 0;
  const reserve = Math.max(1, maxHr - restingHr);

  for (let i = 0; i < sorted.length; i++) {
    const next = sorted[i + 1];
    const dt = next ? Math.min(next.time - sorted[i].time, MAX_SAMPLE_GAP) : MINUTE;
    const minutes = dt / MINUTE;
    const hrr = clamp((sorted[i].value - restingHr) / reserve, 0, 1.05);
    if (hrr < 0.3) continue;
    const impulse = minutes * hrr * a * Math.exp(b * hrr);
    trimp += impulse;
    if (workouts.some((w) => sorted[i].time >= w.start && sorted[i].time < w.end)) workoutTrimp += impulse;
    for (let z = ZONES.length - 1; z >= 0; z--) {
      if (hrr >= ZONES[z].from) {
        zoneMinutes[z] += minutes;
        break;
      }
    }
  }
  return { score: strainScore(trimp), trimp, zoneMinutes, workoutTrimp };
}

/** Maps TRIMP onto 0–100. About 100 TRIMP (an hour's steady run) ≈ 57. */
export function strainScore(trimp: number): number {
  return Math.round(100 * (1 - Math.exp(-trimp / 120)) * 10) / 10;
}

export interface StrainTarget {
  low: number;
  high: number;
}

/**
 * Suggested strain for today: your usual strain, scaled up on well-recovered
 * days and down on poorly recovered ones.
 */
export function strainTarget(recentStrain: readonly number[], recovery: number | undefined): StrainTarget {
  const usual = mean(recentStrain.slice(-28)) ?? 45;
  const r = recovery ?? 60;
  const center = clamp(usual * (0.6 + 0.8 * (r / 100)), 10, 90);
  return { low: Math.round(clamp(center - 6, 5, 95)), high: Math.round(clamp(center + 6, 5, 95)) };
}

export type LoadStatus = 'building' | 'detraining' | 'optimal' | 'high' | 'very-high';

export interface TrainingLoad {
  acute: number;
  chronic: number;
  ratio?: number;
  status: LoadStatus;
}

/**
 * Acute:chronic workload ratio. Compares the last 7 days with the last 6
 * weeks; 0.8–1.3 is the commonly cited range where fitness builds without a
 * sudden spike in injury risk.
 */
export function trainingLoad(dailyTrimp: readonly number[]): TrainingLoad {
  const acute = mean(dailyTrimp.slice(-7)) ?? 0;
  const chronicDays = dailyTrimp.slice(-42);
  const chronic = mean(chronicDays) ?? 0;
  if (chronicDays.length < 21 || chronic === 0) return { acute, chronic, status: 'building' };
  const ratio = acute / chronic;
  const status: LoadStatus =
    ratio < 0.8 ? 'detraining' : ratio <= 1.3 ? 'optimal' : ratio <= 1.5 ? 'high' : 'very-high';
  return { acute, chronic, ratio, status };
}
