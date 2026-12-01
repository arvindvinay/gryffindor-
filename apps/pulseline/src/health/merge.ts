import { emptySnapshot, type HealthSnapshot } from './types';

/**
 * Combines snapshots from several sources (e.g. Apple Health + Google Health).
 * Overlaps are not removed here: the engine resolves sleep and workouts by
 * source priority and takes the highest-counting source for steps and
 * calories, so a Fitbit night that reached both stores is still counted once.
 */
export function mergeSnapshots(parts: readonly HealthSnapshot[]): HealthSnapshot {
  if (parts.length === 1) return parts[0];
  const merged = emptySnapshot(
    parts[0]?.platform ?? 'demo',
    Math.min(...parts.map((p) => p.rangeStart)),
    Math.max(...parts.map((p) => p.rangeEnd)),
  );
  for (const p of parts) {
    merged.sleep.push(...p.sleep);
    merged.heartRate.push(...p.heartRate);
    merged.hrv.push(...p.hrv);
    merged.restingHeartRate.push(...p.restingHeartRate);
    merged.respiratoryRate.push(...p.respiratoryRate);
    merged.oxygenSaturation.push(...p.oxygenSaturation);
    merged.temperatureDeviation.push(...p.temperatureDeviation);
    merged.vo2Max.push(...p.vo2Max);
    merged.workouts.push(...p.workouts);
    merged.steps.push(...p.steps);
    merged.activeEnergyKcal.push(...p.activeEnergyKcal);
  }
  return merged;
}
