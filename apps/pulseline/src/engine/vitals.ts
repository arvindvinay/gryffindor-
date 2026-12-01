import type { HealthSnapshot, HrvMethod, PointSample } from '../health/types';
import { HOUR, inRange, mean } from './math';
import type { Night } from './sleep';

/**
 * RMSSD from beat-to-beat (RR) intervals in ms: the root mean square of
 * successive differences. Implausible beats (outside 300–2000 ms, or more than
 * 20% away from the previous beat) are dropped first, since a single missed or
 * extra beat would dominate the result.
 */
export function rmssd(rrMs: readonly number[]): number | undefined {
  const clean: number[] = [];
  for (const rr of rrMs) {
    if (rr < 300 || rr > 2000) continue;
    const prev = clean[clean.length - 1];
    if (prev !== undefined && Math.abs(rr - prev) / prev > 0.2) continue;
    clean.push(rr);
  }
  if (clean.length < 10) return undefined;
  let sum = 0;
  for (let i = 1; i < clean.length; i++) sum += (clean[i] - clean[i - 1]) ** 2;
  return Math.sqrt(sum / (clean.length - 1));
}

function duringSleep<T extends { time: number }>(samples: readonly T[], night: Night): T[] {
  return samples.filter((s) => night.asleepIntervals.some(([a, b]) => s.time >= a && s.time < b));
}

export interface OvernightVitals {
  hrvMs?: number;
  hrvMethod?: HrvMethod;
  restingHr?: number;
  respiratoryRate?: number;
  oxygenSaturation?: number;
  temperatureDeviation?: number;
}

/**
 * Vitals measured during the main sleep, when the body is at rest and
 * readings are least affected by activity, posture or caffeine.
 */
export function overnightVitals(snapshot: HealthSnapshot, night: Night, preferred: HrvMethod): OvernightVitals {
  const hrvAll = duringSleep(snapshot.hrv, night);
  // Use one HRV method consistently: RMSSD and SDNN are not comparable.
  const method: HrvMethod = hrvAll.some((h) => h.method === preferred)
    ? preferred
    : (hrvAll[0]?.method ?? preferred);
  const hrv = mean(hrvAll.filter((h) => h.method === method).map((h) => h.value));

  // Resting heart rate = average heart rate while asleep. Falls back to the
  // store's own resting-HR value for that morning when no sleep HR exists.
  const sleepHr = mean(duringSleep(snapshot.heartRate, night).map((h) => h.value));
  const fallbackRhr = mean(inRange(snapshot.restingHeartRate, night.start, night.end + 12 * HOUR).map((s) => s.value));

  const nightly = (samples: readonly PointSample[]) =>
    mean(inRange(samples, night.start - HOUR, night.end + HOUR).map((s) => s.value));

  return {
    hrvMs: hrv,
    hrvMethod: hrv === undefined ? undefined : method,
    restingHr: sleepHr ?? fallbackRhr,
    respiratoryRate: nightly(snapshot.respiratoryRate),
    oxygenSaturation: nightly(snapshot.oxygenSaturation),
    temperatureDeviation: nightly(snapshot.temperatureDeviation),
  };
}
