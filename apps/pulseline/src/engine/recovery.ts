import { clamp, mean, normalCdf, stdDev } from './math';
import type { OvernightVitals } from './vitals';

export const BASELINE_DAYS = 60;
/** Days of history needed before a metric's baseline is trusted. */
export const MIN_BASELINE_DAYS = 7;

export interface Baseline {
  mean: number;
  sd: number;
  days: number;
}

/**
 * Personal normal for a metric: mean and spread of the previous 60 days.
 * A minimum spread stops tiny day-to-day noise looking like a big change for
 * people whose readings are unusually steady.
 */
export function baseline(history: readonly (number | undefined)[], minSd: number): Baseline | undefined {
  const values = history.slice(-BASELINE_DAYS).filter((v): v is number => v !== undefined);
  if (values.length < MIN_BASELINE_DAYS) return undefined;
  const m = mean(values)!;
  return { mean: m, sd: Math.max(stdDev(values) ?? minSd, minSd), days: values.length };
}

export type RecoveryInput = OvernightVitals & { sleepScore?: number };

export interface RecoveryFactor {
  key: 'hrv' | 'restingHr' | 'sleep' | 'respiratoryRate' | 'temperature' | 'oxygen';
  label: string;
  /** Standard deviations better (+) or worse (−) than normal. */
  z: number;
  weight: number;
  value: number;
  baseline?: number;
}

export interface Recovery {
  score: number;
  /** True while there isn't yet enough history for HRV and resting HR. */
  calibrating: boolean;
  factors: RecoveryFactor[];
}

export interface RecoveryBaselines {
  hrv?: Baseline;
  restingHr?: Baseline;
  respiratoryRate?: Baseline;
  oxygenSaturation?: Baseline;
}

/**
 * Recovery compares last night with the person's own normal. Higher HRV and
 * lower resting heart rate than usual are good signs; a raised breathing rate,
 * a temperature shift or low blood oxygen are early signs of strain or illness.
 * Each factor becomes a z-score, the weighted average is mapped to 1–100
 * through the normal curve, so a normal night scores about 62.
 */
export function scoreRecovery(today: RecoveryInput, b: RecoveryBaselines): Recovery | undefined {
  const factors: RecoveryFactor[] = [];
  const add = (f: RecoveryFactor) => factors.push({ ...f, z: clamp(f.z, -3, 3) });

  if (today.hrvMs !== undefined && b.hrv) {
    // HRV is skewed, so compare on a log scale.
    const sdLog = b.hrv.sd / b.hrv.mean;
    add({
      key: 'hrv',
      label: 'HRV',
      z: Math.log(today.hrvMs / b.hrv.mean) / sdLog,
      weight: 0.35,
      value: today.hrvMs,
      baseline: b.hrv.mean,
    });
  }
  if (today.restingHr !== undefined && b.restingHr) {
    add({
      key: 'restingHr',
      label: 'Resting heart rate',
      z: -(today.restingHr - b.restingHr.mean) / b.restingHr.sd,
      weight: 0.2,
      value: today.restingHr,
      baseline: b.restingHr.mean,
    });
  }
  if (today.sleepScore !== undefined) {
    add({ key: 'sleep', label: 'Sleep', z: (today.sleepScore - 75) / 12, weight: 0.25, value: today.sleepScore });
  }
  if (today.respiratoryRate !== undefined && b.respiratoryRate) {
    // Only a rise matters; breathing slower than usual is not a warning sign.
    const z = (today.respiratoryRate - b.respiratoryRate.mean) / b.respiratoryRate.sd;
    add({
      key: 'respiratoryRate',
      label: 'Breathing rate',
      z: -Math.max(0, z),
      weight: 0.08,
      value: today.respiratoryRate,
      baseline: b.respiratoryRate.mean,
    });
  }
  if (today.temperatureDeviation !== undefined) {
    // Deviation is already relative to normal; beyond ±0.3 °C starts to count.
    const excess = Math.max(0, Math.abs(today.temperatureDeviation) - 0.3);
    add({ key: 'temperature', label: 'Temperature', z: -excess / 0.25, weight: 0.07, value: today.temperatureDeviation });
  }
  if (today.oxygenSaturation !== undefined) {
    const low = Math.max(0, (b.oxygenSaturation?.mean ?? 96) - today.oxygenSaturation);
    add({
      key: 'oxygen',
      label: 'Blood oxygen',
      z: -low / 1.5,
      weight: 0.05,
      value: today.oxygenSaturation,
      baseline: b.oxygenSaturation?.mean,
    });
  }

  if (factors.length === 0) return undefined;
  const totalWeight = factors.reduce((t, f) => t + f.weight, 0);
  const z = factors.reduce((t, f) => t + f.z * f.weight, 0) / totalWeight;
  return {
    score: Math.round(clamp(100 * normalCdf(0.3 + z), 1, 100)),
    calibrating: !b.hrv || !b.restingHr,
    factors,
  };
}

export type RecoveryZone = 'low' | 'moderate' | 'high';

export function recoveryZone(score: number): RecoveryZone {
  if (score >= 67) return 'high';
  if (score >= 34) return 'moderate';
  return 'low';
}
