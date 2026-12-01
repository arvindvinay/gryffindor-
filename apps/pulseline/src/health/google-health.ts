/**
 * Google Health API (health.googleapis.com, v4) client.
 *
 * Google's cloud store for Fitbit, Pixel Watch and Google Health app data.
 * Unlike Apple Health and Health Connect it is read over the network with an
 * OAuth access token, so it works on iPhone and Android alike.
 *
 * This file is plain TypeScript (fetch + JSON) so it can be unit tested; the
 * sign-in that supplies the token lives in google-source.ts.
 *
 * API reference: https://developers.google.com/health
 */
import { DAY } from '../engine/math';
import {
  emptySnapshot,
  type HealthSnapshot,
  type IntervalSample,
  type PointSample,
  type SleepSegment,
  type SleepStage,
  type WorkoutKind,
} from './types';

export const GOOGLE_HEALTH_SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
] as const;

const BASE = 'https://health.googleapis.com/v4/users/me/dataTypes';
export const GOOGLE_HEALTH_LABEL = 'Google Health';

// --- Response shapes (the subset Pulseline reads). Int64 values arrive as strings.

interface GDate {
  year: number;
  month: number;
  day: number;
}
interface SampleTime {
  physicalTime: string;
}
interface TimeInterval {
  startTime: string;
  endTime: string;
}
interface DataSource {
  platform?: string;
  device?: { displayName?: string; manufacturer?: string };
  application?: { packageName?: string };
}
export interface GDataPoint {
  name?: string;
  dataSource?: DataSource;
  heartRateVariability?: {
    sampleTime: SampleTime;
    rootMeanSquareOfSuccessiveDifferencesMilliseconds?: number;
    standardDeviationMilliseconds?: number;
  };
  dailyRestingHeartRate?: { date: GDate; beatsPerMinute: string };
  respiratoryRateSleepSummary?: { sampleTime: SampleTime; fullSleepStats?: { breathsPerMinute?: number } };
  oxygenSaturation?: { sampleTime: SampleTime; percentage: number };
  dailySleepTemperatureDerivations?: {
    date: GDate;
    nightlyTemperatureCelsius?: number;
    baselineTemperatureCelsius?: number;
  };
  dailyVo2Max?: { date: GDate; vo2Max: number };
  sleep?: {
    interval: TimeInterval;
    type?: 'CLASSIC' | 'STAGES' | 'SLEEP_TYPE_UNSPECIFIED';
    stages?: { startTime: string; endTime: string; type: string }[];
    metadata?: { nap?: boolean; mainSleep?: boolean };
  };
  exercise?: {
    interval: TimeInterval;
    exerciseType: string;
    displayName?: string;
    metricsSummary?: { caloriesKcal?: number };
  };
}
interface ListResponse {
  dataPoints?: GDataPoint[];
  nextPageToken?: string;
}
export interface GRollupPoint {
  startTime: string;
  endTime: string;
  heartRate?: { beatsPerMinuteAvg?: number };
  steps?: { countSum?: string };
  activeEnergyBurned?: { kcalSum?: number };
}
interface RollupResponse {
  rollupDataPoints?: GRollupPoint[];
  nextPageToken?: string;
}

// --- Mapping from Google's shapes to Pulseline's shared model.

const ms = (iso: string) => Date.parse(iso);
const isoZ = (t: number) => new Date(t).toISOString();
/** Local calendar date, e.g. "2026-12-01", for civil-time and daily filters. */
const civilDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** A daily value is placed early on its morning, where the engine looks for overnight values. */
const morningOf = (d: GDate) => new Date(d.year, d.month - 1, d.day, 5).getTime();

/** Device name if Google knows it ("Pixel Watch 3"), otherwise the platform. */
export function sourceName(ds: DataSource | undefined): string {
  return ds?.device?.displayName || ds?.application?.packageName || (ds?.platform ? titleCase(ds.platform) : GOOGLE_HEALTH_LABEL);
}
function titleCase(s: string) {
  return s
    .toLowerCase()
    .split('_')
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(' ');
}

const SLEEP_STAGE: Record<string, SleepStage> = {
  AWAKE: 'awake',
  RESTLESS: 'awake',
  LIGHT: 'light',
  DEEP: 'deep',
  REM: 'rem',
  ASLEEP: 'asleep',
};

export function mapSleep(points: readonly GDataPoint[]): SleepSegment[] {
  const out: SleepSegment[] = [];
  for (const p of points) {
    if (!p.sleep) continue;
    const source = sourceName(p.dataSource);
    const stages = (p.sleep.stages ?? []).filter((s) => SLEEP_STAGE[s.type]);
    if (stages.length) {
      for (const s of stages) out.push({ start: ms(s.startTime), end: ms(s.endTime), stage: SLEEP_STAGE[s.type], source });
    } else {
      // Classic (unstaged) sleep: the whole session counts as asleep.
      out.push({ start: ms(p.sleep.interval.startTime), end: ms(p.sleep.interval.endTime), stage: 'asleep', source });
    }
  }
  return out;
}

const EXERCISE_KIND: [RegExp, WorkoutKind][] = [
  [/RUN|TREADMILL$|JOGGING/, 'run'],
  [/WALK|HIKING|BACKPACKING|RUCKING/, 'walk'],
  [/BIKE|BIKING|SPINNING|CYCLING/, 'cycle'],
  [/SWIM/, 'swim'],
  [/STRENGTH|WEIGHT|POWERLIFTING|CALISTHENICS|BODY_WEIGHT|CORE_TRAINING|RESISTANCE|TRX|FREE_WEIGHTS/, 'strength'],
  [/HIIT|INTERVAL|TABATA|CROSSFIT|CIRCUIT|BOOTCAMP|CROSS_TRAINING/, 'hiit'],
  [/YOGA|PILATES|STRETCHING|TAI_CHI|BARRE/, 'yoga'],
  [/BALL|TENNIS|SOCCER|RUGBY|HOCKEY|CRICKET|SQUASH|PADEL|BADMINTON|PICKELBALL|LACROSSE|SPORT|GOLF/, 'sport'],
];

export function workoutKind(exerciseType: string): WorkoutKind {
  for (const [pattern, kind] of EXERCISE_KIND) if (pattern.test(exerciseType)) return kind;
  return 'other';
}

/** Maps list responses for every non-rolled-up data type onto a snapshot. */
export function applyDataPoints(snapshot: HealthSnapshot, type: GoogleDataType, points: readonly GDataPoint[]): void {
  const at = (sampleTime: SampleTime) => ms(sampleTime.physicalTime);
  for (const p of points) {
    const source = sourceName(p.dataSource);
    const point = (time: number, value: number): PointSample => ({ time, value, source });
    switch (type) {
      case 'heart-rate-variability': {
        const h = p.heartRateVariability;
        if (!h) break;
        // Fitbit and Pixel report RMSSD; keep SDNN too when that's all there is.
        if (h.rootMeanSquareOfSuccessiveDifferencesMilliseconds !== undefined) {
          snapshot.hrv.push({ ...point(at(h.sampleTime), h.rootMeanSquareOfSuccessiveDifferencesMilliseconds), method: 'rmssd' });
        } else if (h.standardDeviationMilliseconds !== undefined) {
          snapshot.hrv.push({ ...point(at(h.sampleTime), h.standardDeviationMilliseconds), method: 'sdnn' });
        }
        break;
      }
      case 'daily-resting-heart-rate':
        if (p.dailyRestingHeartRate) {
          snapshot.restingHeartRate.push(point(morningOf(p.dailyRestingHeartRate.date), Number(p.dailyRestingHeartRate.beatsPerMinute)));
        }
        break;
      case 'respiratory-rate-sleep-summary': {
        const r = p.respiratoryRateSleepSummary;
        if (r?.fullSleepStats?.breathsPerMinute !== undefined) {
          snapshot.respiratoryRate.push(point(at(r.sampleTime), r.fullSleepStats.breathsPerMinute));
        }
        break;
      }
      case 'oxygen-saturation':
        if (p.oxygenSaturation) snapshot.oxygenSaturation.push(point(at(p.oxygenSaturation.sampleTime), p.oxygenSaturation.percentage));
        break;
      case 'daily-sleep-temperature-derivations': {
        const t = p.dailySleepTemperatureDerivations;
        if (t?.nightlyTemperatureCelsius !== undefined && t.baselineTemperatureCelsius !== undefined) {
          snapshot.temperatureDeviation.push(point(morningOf(t.date), t.nightlyTemperatureCelsius - t.baselineTemperatureCelsius));
        }
        break;
      }
      case 'daily-vo2-max':
        if (p.dailyVo2Max) snapshot.vo2Max.push(point(morningOf(p.dailyVo2Max.date) + 7 * 3_600_000, p.dailyVo2Max.vo2Max));
        break;
      case 'sleep':
        snapshot.sleep.push(...mapSleep([p]));
        break;
      case 'exercise':
        if (p.exercise) {
          snapshot.workouts.push({
            id: p.name ?? `${p.exercise.interval.startTime}-${source}`,
            start: ms(p.exercise.interval.startTime),
            end: ms(p.exercise.interval.endTime),
            kind: workoutKind(p.exercise.exerciseType),
            energyKcal: p.exercise.metricsSummary?.caloriesKcal,
            source,
          });
        }
        break;
    }
  }
}

export function mapRollups(type: RollupType, points: readonly GRollupPoint[]): (PointSample | IntervalSample)[] {
  const out: (PointSample | IntervalSample)[] = [];
  for (const p of points) {
    const start = ms(p.startTime);
    const end = ms(p.endTime);
    if (type === 'heart-rate' && p.heartRate?.beatsPerMinuteAvg !== undefined) {
      // One average per minute, timed at the middle of its window.
      out.push({ time: (start + end) / 2, value: p.heartRate.beatsPerMinuteAvg, source: GOOGLE_HEALTH_LABEL });
    } else if (type === 'steps' && p.steps?.countSum !== undefined) {
      out.push({ start, end, value: Number(p.steps.countSum), source: GOOGLE_HEALTH_LABEL });
    } else if (type === 'active-energy-burned' && p.activeEnergyBurned?.kcalSum !== undefined) {
      out.push({ start, end, value: p.activeEnergyBurned.kcalSum, source: GOOGLE_HEALTH_LABEL });
    }
  }
  return out;
}

// --- HTTP.

export type GoogleDataType =
  | 'sleep'
  | 'exercise'
  | 'heart-rate-variability'
  | 'daily-resting-heart-rate'
  | 'respiratory-rate-sleep-summary'
  | 'oxygen-saturation'
  | 'daily-sleep-temperature-derivations'
  | 'daily-vo2-max';
export type RollupType = 'heart-rate' | 'steps' | 'active-energy-burned';

type FilterKind = 'sample' | 'daily' | 'sleep' | 'session';
const LIST_TYPES: { type: GoogleDataType; kind: FilterKind; pageSize: number }[] = [
  // Sleep and exercise pages are capped at 25 sessions.
  { type: 'sleep', kind: 'sleep', pageSize: 25 },
  { type: 'exercise', kind: 'session', pageSize: 25 },
  { type: 'heart-rate-variability', kind: 'sample', pageSize: 10000 },
  { type: 'daily-resting-heart-rate', kind: 'daily', pageSize: 10000 },
  { type: 'respiratory-rate-sleep-summary', kind: 'sample', pageSize: 10000 },
  { type: 'oxygen-saturation', kind: 'sample', pageSize: 10000 },
  { type: 'daily-sleep-temperature-derivations', kind: 'daily', pageSize: 10000 },
  { type: 'daily-vo2-max', kind: 'daily', pageSize: 10000 },
];

/**
 * Heart rate is stored per second, so it is rolled up to one average per
 * minute rather than listed. Rollups allow at most 14 days per heart-rate
 * request and 90 days otherwise.
 */
const ROLLUPS: { type: RollupType; window: string; maxRangeDays: number }[] = [
  { type: 'heart-rate', window: '60s', maxRangeDays: 14 },
  { type: 'steps', window: '900s', maxRangeDays: 90 },
  { type: 'active-energy-burned', window: '900s', maxRangeDays: 90 },
];

/** AIP-160 filter for a time range; the field name is the type in snake_case. */
export function buildFilter(type: GoogleDataType, kind: FilterKind, start: number, end: number): string {
  const field = type.replace(/-/g, '_');
  switch (kind) {
    case 'sample':
      return `${field}.sample_time.physical_time >= "${isoZ(start)}" AND ${field}.sample_time.physical_time < "${isoZ(end)}"`;
    case 'daily':
      return `${field}.date >= "${civilDate(start)}" AND ${field}.date < "${civilDate(end + DAY)}"`;
    case 'sleep':
      // Sleep is filtered by when it ended, so last night is included.
      return `sleep.interval.end_time >= "${isoZ(start)}" AND sleep.interval.end_time < "${isoZ(end)}"`;
    case 'session':
      // Exercise only supports civil (local) start times.
      return `${field}.interval.civil_start_time >= "${civilDate(start)}" AND ${field}.interval.civil_start_time < "${civilDate(end + DAY)}"`;
  }
}

export class GoogleHealthError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason?: string,
  ) {
    super(message);
  }
}

export interface GoogleHealthClientOptions {
  /** Returns a valid OAuth access token. `refresh` asks for a new one after a 401. */
  getAccessToken(refresh?: boolean): Promise<string>;
  fetch?: typeof fetch;
}

export function createGoogleHealthClient({ getAccessToken, fetch: fetchImpl = fetch }: GoogleHealthClientOptions) {
  async function request<T>(url: string, init: RequestInit = {}, retried = false): Promise<T> {
    const token = await getAccessToken(retried);
    const res = await fetchImpl(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (res.status === 401 && !retried) return request<T>(url, init, true);
    if (!res.ok) {
      let message = `Google Health API ${res.status}`;
      let reason: string | undefined;
      try {
        const body = (await res.json()) as { error?: { message?: string; details?: { reason?: string }[] } };
        message = body.error?.message ?? message;
        reason = body.error?.details?.find((d) => d.reason)?.reason;
      } catch {
        // Not JSON; keep the status message.
      }
      throw new GoogleHealthError(message, res.status, reason);
    }
    return (await res.json()) as T;
  }

  async function list(type: GoogleDataType, kind: FilterKind, pageSize: number, start: number, end: number) {
    const points: GDataPoint[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({ filter: buildFilter(type, kind, start, end), pageSize: String(pageSize) });
      if (pageToken) params.set('pageToken', pageToken);
      const page = await request<ListResponse>(`${BASE}/${type}/dataPoints?${params}`);
      points.push(...(page.dataPoints ?? []));
      pageToken = page.nextPageToken || undefined;
    } while (pageToken);
    return points;
  }

  async function rollUp(type: RollupType, window: string, maxRangeDays: number, start: number, end: number) {
    const points: GRollupPoint[] = [];
    for (let from = start; from < end; from += maxRangeDays * DAY) {
      const to = Math.min(end, from + maxRangeDays * DAY);
      let pageToken: string | undefined;
      do {
        const page = await request<RollupResponse>(`${BASE}/${type}/dataPoints:rollUp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ range: { startTime: isoZ(from), endTime: isoZ(to) }, windowSize: window, pageSize: 10000, pageToken }),
        });
        points.push(...(page.rollupDataPoints ?? []));
        pageToken = page.nextPageToken || undefined;
      } while (pageToken);
    }
    return points;
  }

  /**
   * Reads everything the engine needs. A type the person didn't grant (403)
   * or that their devices don't record is skipped, so one missing permission
   * doesn't hide the rest. Requests run one at a time to stay under rate limits.
   */
  async function read(start: number, end: number): Promise<{ snapshot: HealthSnapshot; skipped: string[] }> {
    const snapshot = emptySnapshot('google-health', start, end);
    const skipped: string[] = [];
    const tolerate = async (label: string, work: () => Promise<void>) => {
      try {
        await work();
      } catch (e) {
        if (e instanceof GoogleHealthError && (e.status === 403 || e.status === 404 || e.status === 400)) skipped.push(label);
        else throw e;
      }
    };

    for (const t of LIST_TYPES) {
      await tolerate(t.type, async () => applyDataPoints(snapshot, t.type, await list(t.type, t.kind, t.pageSize, start, end)));
    }
    for (const r of ROLLUPS) {
      await tolerate(r.type, async () => {
        const values = mapRollups(r.type, await rollUp(r.type, r.window, r.maxRangeDays, start, end));
        if (r.type === 'heart-rate') snapshot.heartRate.push(...(values as PointSample[]));
        else if (r.type === 'steps') snapshot.steps.push(...(values as IntervalSample[]));
        else snapshot.activeEnergyKcal.push(...(values as IntervalSample[]));
      });
    }
    return { snapshot, skipped };
  }

  return { read, list, rollUp };
}

