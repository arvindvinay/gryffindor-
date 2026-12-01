import {
  CategoryValueSleepAnalysis,
  WorkoutActivityType,
  isHealthDataAvailable,
  queryCategorySamples,
  queryHeartbeatSeriesSamples,
  queryQuantitySamples,
  queryWorkoutSamples,
  requestAuthorization,
  type QuantityTypeIdentifier,
} from '@kingstinct/react-native-healthkit';
import { Linking } from 'react-native';

import { DAY, median } from '../engine/math';
import { rmssd } from '../engine/vitals';
import { demoSource } from './demo-source';
import type { HealthSource } from './source.types';
import { emptySnapshot, type PointSample, type SleepStage, type WorkoutKind } from './types';

const READ_TYPES = [
  'HKCategoryTypeIdentifierSleepAnalysis',
  'HKQuantityTypeIdentifierHeartRate',
  'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
  'HKDataTypeIdentifierHeartbeatSeries',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierRespiratoryRate',
  'HKQuantityTypeIdentifierOxygenSaturation',
  'HKQuantityTypeIdentifierAppleSleepingWristTemperature',
  'HKQuantityTypeIdentifierVO2Max',
  'HKQuantityTypeIdentifierStepCount',
  'HKQuantityTypeIdentifierActiveEnergyBurned',
  'HKWorkoutTypeIdentifier',
] as const;

const SLEEP_STAGE: Record<number, SleepStage> = {
  [CategoryValueSleepAnalysis.inBed]: 'inBed',
  [CategoryValueSleepAnalysis.asleepUnspecified]: 'asleep',
  [CategoryValueSleepAnalysis.awake]: 'awake',
  [CategoryValueSleepAnalysis.asleepCore]: 'light',
  [CategoryValueSleepAnalysis.asleepDeep]: 'deep',
  [CategoryValueSleepAnalysis.asleepREM]: 'rem',
};

function workoutKind(type: WorkoutActivityType): WorkoutKind {
  switch (type) {
    case WorkoutActivityType.running:
      return 'run';
    case WorkoutActivityType.walking:
    case WorkoutActivityType.hiking:
      return 'walk';
    case WorkoutActivityType.cycling:
      return 'cycle';
    case WorkoutActivityType.swimming:
      return 'swim';
    case WorkoutActivityType.traditionalStrengthTraining:
    case WorkoutActivityType.functionalStrengthTraining:
      return 'strength';
    case WorkoutActivityType.highIntensityIntervalTraining:
    case WorkoutActivityType.crossTraining:
      return 'hiit';
    case WorkoutActivityType.yoga:
      return 'yoga';
    case WorkoutActivityType.soccer:
    case WorkoutActivityType.basketball:
    case WorkoutActivityType.tennis:
      return 'sport';
    default:
      return 'other';
  }
}

/** Two-week windows: an Apple Watch writes thousands of heart-rate samples a day. */
const CHUNK = 14 * DAY;

/** Runs a query over [start, end) in consecutive windows, one at a time, and joins the results. */
async function inChunks<T>(start: Date, end: Date, query: (from: Date, to: Date) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let t = start.getTime(); t < end.getTime(); t += CHUNK) {
    const to = new Date(Math.min(t + CHUNK, end.getTime()));
    // strictStartDate stops a sample that straddles a boundary being returned twice.
    out.push(...(await query(new Date(t), to)));
  }
  return out;
}

function quantities<T extends QuantityTypeIdentifier>(identifier: T, unit: string, start: Date, end: Date) {
  return inChunks(start, end, async (from, to) => [
    // limit 0 = every sample in the range (the library defaults to 20).
    ...(await queryQuantitySamples(identifier, {
      limit: 0,
      unit: unit as never,
      filter: { date: { startDate: from, endDate: to, strictStartDate: true } },
    })),
  ]);
}

async function points<T extends QuantityTypeIdentifier>(identifier: T, unit: string, start: Date, end: Date): Promise<PointSample[]> {
  return (await quantities(identifier, unit, start, end)).map((s) => ({
    time: s.startDate.getTime(),
    value: s.quantity,
    source: s.sourceRevision.source.name,
  }));
}

async function intervals<T extends QuantityTypeIdentifier>(identifier: T, unit: string, start: Date, end: Date) {
  return (await quantities(identifier, unit, start, end)).map((s) => ({
    start: s.startDate.getTime(),
    end: s.endDate.getTime(),
    value: s.quantity,
    source: s.sourceRevision.source.name,
  }));
}

/**
 * Apple Health (HealthKit). Data is read on the device and never leaves it.
 * Apple Watch saves HRV as SDNN; where beat-to-beat series exist we compute
 * RMSSD from them too, so the person can choose either method.
 */
export const appleHealthSource: HealthSource = {
  platform: 'apple-health',
  label: 'Apple Health',
  isAvailable: async () => isHealthDataAvailable(),
  requestAccess: async () => requestAuthorization({ toRead: READ_TYPES }),
  openSettings: () => void Linking.openURL('x-apple-health://'),

  async read(startMs, endMs) {
    const start = new Date(startMs);
    const end = new Date(endMs);
    const snapshot = emptySnapshot('apple-health', startMs, endMs);
    const filter = { date: { startDate: start, endDate: end } };

    const [sleep, hr, sdnn, beats, rhr, resp, spo2, wristTemp, vo2, steps, energy, workouts] = await Promise.all([
      queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', { limit: 0, filter }),
      points('HKQuantityTypeIdentifierHeartRate', 'count/min', start, end),
      points('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', 'ms', start, end),
      queryHeartbeatSeriesSamples({ limit: 0, filter }),
      points('HKQuantityTypeIdentifierRestingHeartRate', 'count/min', start, end),
      points('HKQuantityTypeIdentifierRespiratoryRate', 'count/min', start, end),
      points('HKQuantityTypeIdentifierOxygenSaturation', '%', start, end),
      points('HKQuantityTypeIdentifierAppleSleepingWristTemperature', 'degC', start, end),
      points('HKQuantityTypeIdentifierVO2Max', 'ml/(kg*min)', start, end),
      intervals('HKQuantityTypeIdentifierStepCount', 'count', start, end),
      intervals('HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal', start, end),
      queryWorkoutSamples({ limit: 0, filter }),
    ]);

    snapshot.sleep = sleep.map((s) => ({
      start: s.startDate.getTime(),
      end: s.endDate.getTime(),
      stage: SLEEP_STAGE[s.value as number] ?? 'asleep',
      source: s.sourceRevision.source.name,
    }));
    snapshot.heartRate = hr;
    snapshot.hrv = sdnn.map((s) => ({ ...s, method: 'sdnn' as const }));
    for (const series of beats) {
      // Heartbeats are given as seconds since the series started; turn them into RR intervals.
      const rr: number[] = [];
      for (let i = 1; i < series.heartbeats.length; i++) {
        const beat = series.heartbeats[i];
        if (beat.precededByGap) continue;
        rr.push((beat.timeSinceSeriesStart - series.heartbeats[i - 1].timeSinceSeriesStart) * 1000);
      }
      const value = rmssd(rr);
      if (value !== undefined) {
        snapshot.hrv.push({
          time: series.startDate.getTime(),
          value,
          method: 'rmssd',
          source: series.sourceRevision.source.name,
        });
      }
    }
    snapshot.restingHeartRate = rhr;
    snapshot.respiratoryRate = resp;
    // HealthKit's percent unit returns a fraction (0.97); store 0–100.
    snapshot.oxygenSaturation = spo2.map((s) => ({ ...s, value: s.value <= 1 ? s.value * 100 : s.value }));
    // Apple gives absolute wrist temperature; the engine wants deviation from normal.
    const normalTemp = median(wristTemp.map((t) => t.value));
    snapshot.temperatureDeviation =
      normalTemp === undefined ? [] : wristTemp.map((t) => ({ ...t, value: t.value - normalTemp }));
    snapshot.vo2Max = vo2;
    snapshot.steps = steps;
    snapshot.activeEnergyKcal = energy;
    snapshot.workouts = workouts.map((w) => {
      const json = w.toJSON();
      w.dispose();
      return {
        id: json.uuid,
        start: json.startDate.getTime(),
        end: json.endDate.getTime(),
        kind: workoutKind(json.workoutActivityType),
        energyKcal: json.totalEnergyBurned?.quantity,
        source: json.sourceRevision.source.name,
      };
    });
    return snapshot;
  },
};

export function getHealthSource(): HealthSource {
  return isHealthDataAvailable() ? appleHealthSource : demoSource;
}
