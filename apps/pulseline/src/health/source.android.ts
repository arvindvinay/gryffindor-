import {
  ExerciseType,
  SdkAvailabilityStatus,
  SleepStageType,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  type RecordResult,
  type RecordType,
} from 'react-native-health-connect';

import type { HealthSource } from './source.types';
import { emptySnapshot, type SleepStage, type WorkoutKind } from './types';

const RECORD_TYPES = [
  'SleepSession',
  'HeartRate',
  'HeartRateVariabilityRmssd',
  'RestingHeartRate',
  'RespiratoryRate',
  'OxygenSaturation',
  'SkinTemperature',
  'ExerciseSession',
  'Steps',
  'ActiveCaloriesBurned',
  'Vo2Max',
] as const satisfies readonly RecordType[];

const SLEEP_STAGE: Record<number, SleepStage> = {
  [SleepStageType.AWAKE]: 'awake',
  [SleepStageType.OUT_OF_BED]: 'awake',
  [SleepStageType.SLEEPING]: 'asleep',
  [SleepStageType.LIGHT]: 'light',
  [SleepStageType.DEEP]: 'deep',
  [SleepStageType.REM]: 'rem',
};

const WORKOUT_KIND: Record<number, WorkoutKind> = {
  [ExerciseType.RUNNING]: 'run',
  [ExerciseType.RUNNING_TREADMILL]: 'run',
  [ExerciseType.WALKING]: 'walk',
  [ExerciseType.HIKING]: 'walk',
  [ExerciseType.BIKING]: 'cycle',
  [ExerciseType.BIKING_STATIONARY]: 'cycle',
  [ExerciseType.SWIMMING_POOL]: 'swim',
  [ExerciseType.SWIMMING_OPEN_WATER]: 'swim',
  [ExerciseType.STRENGTH_TRAINING]: 'strength',
  [ExerciseType.WEIGHTLIFTING]: 'strength',
  [ExerciseType.CALISTHENICS]: 'strength',
  [ExerciseType.HIGH_INTENSITY_INTERVAL_TRAINING]: 'hiit',
  [ExerciseType.YOGA]: 'yoga',
  [ExerciseType.PILATES]: 'yoga',
  [ExerciseType.SOCCER]: 'sport',
  [ExerciseType.BASKETBALL]: 'sport',
  [ExerciseType.TENNIS]: 'sport',
};

/** Reads every page of a record type; Health Connect returns at most 5000 per page. */
async function readAll<T extends RecordType>(type: T, start: number, end: number): Promise<RecordResult<T>[]> {
  const out: RecordResult<T>[] = [];
  let pageToken: string | undefined;
  do {
    const page = await readRecords(type, {
      timeRangeFilter: { operator: 'between', startTime: new Date(start).toISOString(), endTime: new Date(end).toISOString() },
      pageSize: 5000,
      pageToken,
    });
    out.push(...page.records);
    pageToken = page.pageToken || undefined;
  } while (pageToken);
  return out;
}

const ms = (iso: string) => new Date(iso).getTime();
const origin = (r: { metadata?: { dataOrigin?: string } }) => r.metadata?.dataOrigin ?? 'unknown';

let initialized = false;
async function ensureInitialized(): Promise<boolean> {
  if (!initialized) initialized = await initialize();
  return initialized;
}

/**
 * Android Health Connect, Google's on-device health store. Fitbit, Pixel
 * Watch, Samsung Health, Oura, Garmin and others write into it. Records stay
 * on the device. Reading more than 30 days back needs the separate
 * "read health data history" permission.
 */
export const healthConnectSource: HealthSource = {
  platform: 'health-connect',
  label: 'Health Connect',
  isAvailable: async () => (await getSdkStatus()) === SdkAvailabilityStatus.SDK_AVAILABLE,
  openSettings: () => openHealthConnectSettings(),

  async requestAccess() {
    if (!(await ensureInitialized())) return false;
    const granted = await requestPermission(RECORD_TYPES.map((recordType) => ({ accessType: 'read' as const, recordType })));
    if (granted.length === 0) return false;
    // Reading past 30 days is a separate permission that older Health Connect
    // versions don't know; ask on its own so a failure here can't block the rest.
    await requestPermission([{ accessType: 'read', recordType: 'ReadHealthDataHistory' }]).catch(() => []);
    return true;
  },

  async read(start, end) {
    await ensureInitialized();
    const snapshot = emptySnapshot('health-connect', start, end);
    // A missing permission rejects that one read; keep going with what we can read.
    const safe = <T extends RecordType>(type: T) => readAll(type, start, end).catch(() => [] as RecordResult<T>[]);

    const [sleep, hr, hrv, rhr, resp, spo2, skin, exercise, steps, energy, vo2] = await Promise.all([
      safe('SleepSession'),
      safe('HeartRate'),
      safe('HeartRateVariabilityRmssd'),
      safe('RestingHeartRate'),
      safe('RespiratoryRate'),
      safe('OxygenSaturation'),
      safe('SkinTemperature'),
      safe('ExerciseSession'),
      safe('Steps'),
      safe('ActiveCaloriesBurned'),
      safe('Vo2Max'),
    ]);

    for (const session of sleep) {
      const source = origin(session);
      if (session.stages?.length) {
        for (const st of session.stages) {
          snapshot.sleep.push({ start: ms(st.startTime), end: ms(st.endTime), stage: SLEEP_STAGE[st.stage] ?? 'asleep', source });
        }
      } else {
        // Sessions without stages (older phones, manual entry) count as plain sleep.
        snapshot.sleep.push({ start: ms(session.startTime), end: ms(session.endTime), stage: 'asleep', source });
      }
    }
    snapshot.heartRate = hr.flatMap((r) =>
      r.samples.map((s) => ({ time: ms(s.time), value: s.beatsPerMinute, source: origin(r) })),
    );
    snapshot.hrv = hrv.map((r) => ({
      time: ms(r.time),
      value: r.heartRateVariabilityMillis,
      method: 'rmssd' as const,
      source: origin(r),
    }));
    snapshot.restingHeartRate = rhr.map((r) => ({ time: ms(r.time), value: r.beatsPerMinute, source: origin(r) }));
    snapshot.respiratoryRate = resp.map((r) => ({ time: ms(r.time), value: r.rate, source: origin(r) }));
    snapshot.oxygenSaturation = spo2.map((r) => ({ time: ms(r.time), value: r.percentage, source: origin(r) }));
    // Skin temperature already comes as deltas from the wearer's baseline.
    snapshot.temperatureDeviation = skin.flatMap((r) =>
      r.deltas.map((d) => ({ time: ms(d.time), value: d.delta.inCelsius, source: origin(r) })),
    );
    snapshot.workouts = exercise.map((r) => ({
      id: r.metadata?.id ?? `${r.startTime}-${origin(r)}`,
      start: ms(r.startTime),
      end: ms(r.endTime),
      kind: WORKOUT_KIND[r.exerciseType] ?? 'other',
      source: origin(r),
    }));
    snapshot.steps = steps.map((r) => ({ start: ms(r.startTime), end: ms(r.endTime), value: r.count, source: origin(r) }));
    snapshot.activeEnergyKcal = energy.map((r) => ({
      start: ms(r.startTime),
      end: ms(r.endTime),
      value: r.energy.inKilocalories,
      source: origin(r),
    }));
    snapshot.vo2Max = vo2.map((r) => ({ time: ms(r.time), value: r.vo2MillilitersPerMinuteKilogram, source: origin(r) }));
    return snapshot;
  },
};

export function getHealthSource(): HealthSource {
  return healthConnectSource;
}

