import { describe, expect, it } from 'vitest';

import { computeHistory } from '../src/engine/daily';
import { generateDemoSnapshot } from '../src/health/demo';
import {
  GOOGLE_HEALTH_SCOPES,
  buildFilter,
  createGoogleHealthClient,
  mapSleep,
  workoutKind,
  type GDataPoint,
} from '../src/health/google-health';
import { mergeSnapshots } from '../src/health/merge';
import { DEFAULT_PROFILE } from '../src/health/types';

const START = Date.UTC(2026, 10, 30); // 30 Nov 2026 00:00 UTC (tests run in UTC)
const END = Date.UTC(2026, 11, 1, 12);

const pixel = { platform: 'FITBIT', device: { displayName: 'Pixel Watch 3', formFactor: 'WATCH' } };

/** Canned API responses, shaped like the v4 discovery document's schemas. */
const LIST: Record<string, GDataPoint[]> = {
  sleep: [
    {
      dataSource: pixel,
      sleep: {
        interval: { startTime: '2026-11-30T22:30:00Z', endTime: '2026-12-01T06:30:00Z' },
        type: 'STAGES',
        stages: [
          { startTime: '2026-11-30T22:30:00Z', endTime: '2026-11-30T22:40:00Z', type: 'AWAKE' },
          { startTime: '2026-11-30T22:40:00Z', endTime: '2026-12-01T00:10:00Z', type: 'LIGHT' },
          { startTime: '2026-12-01T00:10:00Z', endTime: '2026-12-01T01:40:00Z', type: 'DEEP' },
          { startTime: '2026-12-01T01:40:00Z', endTime: '2026-12-01T04:30:00Z', type: 'LIGHT' },
          { startTime: '2026-12-01T04:30:00Z', endTime: '2026-12-01T06:30:00Z', type: 'REM' },
        ],
      },
    },
  ],
  exercise: [
    {
      name: 'users/me/dataTypes/exercise/dataPoints/abc',
      dataSource: pixel,
      exercise: {
        interval: { startTime: '2026-11-30T17:00:00Z', endTime: '2026-11-30T17:45:00Z' },
        exerciseType: 'TRAIL_RUN',
        metricsSummary: { caloriesKcal: 512 },
      },
    },
  ],
  'heart-rate-variability': [
    {
      dataSource: pixel,
      heartRateVariability: { sampleTime: { physicalTime: '2026-12-01T03:00:00Z' }, rootMeanSquareOfSuccessiveDifferencesMilliseconds: 48.5 },
    },
  ],
  'daily-resting-heart-rate': [{ dataSource: pixel, dailyRestingHeartRate: { date: { year: 2026, month: 12, day: 1 }, beatsPerMinute: '56' } }],
  'respiratory-rate-sleep-summary': [
    { dataSource: pixel, respiratoryRateSleepSummary: { sampleTime: { physicalTime: '2026-12-01T06:30:00Z' }, fullSleepStats: { breathsPerMinute: 14.6 } } },
  ],
  'oxygen-saturation': [{ dataSource: pixel, oxygenSaturation: { sampleTime: { physicalTime: '2026-12-01T03:00:00Z' }, percentage: 96.5 } }],
  'daily-sleep-temperature-derivations': [
    {
      dataSource: pixel,
      dailySleepTemperatureDerivations: { date: { year: 2026, month: 12, day: 1 }, nightlyTemperatureCelsius: 34.9, baselineTemperatureCelsius: 34.6 },
    },
  ],
  'daily-vo2-max': [{ dataSource: pixel, dailyVo2Max: { date: { year: 2026, month: 12, day: 1 }, vo2Max: 46.2 } }],
};

interface Call {
  url: string;
  method: string;
  body?: unknown;
  auth?: string;
}

function fakeFetch(options: { forbid?: string[]; expireFirstToken?: boolean } = {}) {
  const calls: Call[] = [];
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const impl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = (init?.headers as Record<string, string>)?.Authorization;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method: init?.method ?? 'GET', body, auth });
    if (options.expireFirstToken && auth === 'Bearer old') return json(401, { error: { message: 'expired' } });
    const type = url.match(/dataTypes\/([a-z0-9-]+)\/dataPoints/)![1];
    if (options.forbid?.includes(type)) {
      return json(403, { error: { message: 'Missing scope', details: [{ reason: 'MISSING_OAUTH_SCOPE' }] } });
    }
    if (url.includes(':rollUp')) {
      const page = body.pageToken ? 2 : 1;
      const from = Date.parse(body.range.startTime);
      const point = (offsetMin: number) => {
        const s = new Date(from + offsetMin * 60_000).toISOString();
        const e = new Date(from + (offsetMin + 1) * 60_000).toISOString();
        if (type === 'heart-rate') return { startTime: s, endTime: e, heartRate: { beatsPerMinuteAvg: 60 + page } };
        if (type === 'steps') return { startTime: s, endTime: e, steps: { countSum: '120' } };
        return { startTime: s, endTime: e, activeEnergyBurned: { kcalSum: 4.5 } };
      };
      // Heart rate answers in two pages to exercise pagination.
      if (type === 'heart-rate' && page === 1) return json(200, { rollupDataPoints: [point(0)], nextPageToken: 'p2' });
      return json(200, { rollupDataPoints: [point(page === 2 ? 1 : 0)] });
    }
    return json(200, { dataPoints: LIST[type] ?? [] });
  };
  return { calls, impl: impl as typeof fetch };
}

describe('Google Health API client', () => {
  it('asks only for read-only scopes', () => {
    expect(GOOGLE_HEALTH_SCOPES.every((s) => s.endsWith('.readonly'))).toBe(true);
  });

  it('builds the filters the API documents for each kind of data', () => {
    expect(buildFilter('heart-rate-variability', 'sample', START, END)).toBe(
      'heart_rate_variability.sample_time.physical_time >= "2026-11-30T00:00:00.000Z" AND heart_rate_variability.sample_time.physical_time < "2026-12-01T12:00:00.000Z"',
    );
    expect(buildFilter('daily-resting-heart-rate', 'daily', START, END)).toBe(
      'daily_resting_heart_rate.date >= "2026-11-30" AND daily_resting_heart_rate.date < "2026-12-02"',
    );
    expect(buildFilter('sleep', 'sleep', START, END)).toContain('sleep.interval.end_time >= "2026-11-30T00:00:00.000Z"');
    expect(buildFilter('exercise', 'session', START, END)).toBe(
      'exercise.interval.civil_start_time >= "2026-11-30" AND exercise.interval.civil_start_time < "2026-12-02"',
    );
  });

  it('reads every data type into the shared model', async () => {
    const fetch = fakeFetch();
    const client = createGoogleHealthClient({ getAccessToken: async () => 'token', fetch: fetch.impl });
    const { snapshot, skipped } = await client.read(START, END);

    expect(skipped).toEqual([]);
    expect(snapshot.platform).toBe('google-health');
    expect(snapshot.sleep.map((s) => s.stage)).toEqual(['awake', 'light', 'deep', 'light', 'rem']);
    expect(snapshot.sleep[0].source).toBe('Pixel Watch 3');
    expect(snapshot.workouts).toEqual([
      expect.objectContaining({ kind: 'run', energyKcal: 512, id: 'users/me/dataTypes/exercise/dataPoints/abc' }),
    ]);
    expect(snapshot.hrv).toEqual([expect.objectContaining({ value: 48.5, method: 'rmssd' })]);
    expect(snapshot.restingHeartRate[0].value).toBe(56);
    expect(snapshot.respiratoryRate[0].value).toBe(14.6);
    expect(snapshot.oxygenSaturation[0].value).toBe(96.5);
    expect(snapshot.temperatureDeviation[0].value).toBeCloseTo(0.3);
    expect(snapshot.vo2Max[0].value).toBe(46.2);
    // Heart rate came back over two pages, as per-minute averages.
    expect(snapshot.heartRate.map((h) => h.value)).toEqual([61, 62]);
    expect(snapshot.steps[0].value).toBe(120);
    expect(snapshot.activeEnergyKcal[0].value).toBe(4.5);
    expect(fetch.calls.every((c) => c.auth === 'Bearer token')).toBe(true);
  });

  it('splits heart-rate roll-ups into 14-day requests and sends one-minute windows', async () => {
    const fetch = fakeFetch();
    const client = createGoogleHealthClient({ getAccessToken: async () => 'token', fetch: fetch.impl });
    const ninetyDays = END - 90 * 86_400_000;
    await client.rollUp('heart-rate', '60s', 14, ninetyDays, END);
    const firstPages = fetch.calls.filter((c) => !(c.body as { pageToken?: string }).pageToken);
    expect(firstPages).toHaveLength(7); // ceil(90 / 14)
    for (const c of firstPages) {
      const { range, windowSize } = c.body as { range: { startTime: string; endTime: string }; windowSize: string };
      expect(windowSize).toBe('60s');
      expect(Date.parse(range.endTime) - Date.parse(range.startTime)).toBeLessThanOrEqual(14 * 86_400_000);
    }
  });

  it('skips a data type the person did not grant instead of failing', async () => {
    const fetch = fakeFetch({ forbid: ['oxygen-saturation', 'heart-rate'] });
    const client = createGoogleHealthClient({ getAccessToken: async () => 'token', fetch: fetch.impl });
    const { snapshot, skipped } = await client.read(START, END);
    expect(skipped.sort()).toEqual(['heart-rate', 'oxygen-saturation']);
    expect(snapshot.oxygenSaturation).toHaveLength(0);
    expect(snapshot.sleep.length).toBeGreaterThan(0);
  });

  it('gets a fresh token once after a 401', async () => {
    const fetch = fakeFetch({ expireFirstToken: true });
    const refreshes: boolean[] = [];
    let token = 'old';
    const client = createGoogleHealthClient({
      getAccessToken: async (refresh) => {
        refreshes.push(Boolean(refresh));
        if (refresh) token = 'new';
        return token;
      },
      fetch: fetch.impl,
    });
    const points = await client.list('sleep', 'sleep', 25, START, END);
    expect(points).toHaveLength(1);
    expect(refreshes).toEqual([false, true]);
  });

  it('maps unstaged (classic) sleep and exercise types', () => {
    const classic = mapSleep([
      { sleep: { interval: { startTime: '2026-11-30T23:00:00Z', endTime: '2026-12-01T06:00:00Z' }, type: 'CLASSIC' } },
    ]);
    expect(classic).toEqual([expect.objectContaining({ stage: 'asleep', source: 'Google Health' })]);
    expect(workoutKind('OUTDOOR_BIKE')).toBe('cycle');
    expect(workoutKind('WEIGHTLIFTING')).toBe('strength');
    expect(workoutKind('YOGA_VINYASA')).toBe('yoga');
    expect(workoutKind('TABLE_TENNIS')).toBe('sport');
    expect(workoutKind('CARPENTRY')).toBe('other');
  });
});

describe('combining Google Health with the phone store', () => {
  it('does not double count a night that reached both stores', () => {
    const now = Date.UTC(2026, 11, 1, 12);
    const phone = generateDemoSnapshot(now, 30);
    // The same nights, re-labelled as if Google Health also had them.
    const google = { ...generateDemoSnapshot(now, 30), platform: 'google-health' as const };
    // Real Google data never shares source names with the phone store (roll-ups are labelled "Google Health").
    const relabel = <T extends { source: string }>(items: T[]) => items.map((i) => ({ ...i, source: `${i.source} via Google` }));
    google.sleep = relabel(google.sleep);
    google.steps = relabel(google.steps);
    google.activeEnergyKcal = relabel(google.activeEnergyKcal);
    google.workouts = relabel(google.workouts);
    const alone = computeHistory(phone, DEFAULT_PROFILE, { hrvMethod: 'rmssd', now });
    const both = computeHistory(mergeSnapshots([phone, google]), DEFAULT_PROFILE, { hrvMethod: 'rmssd', now });
    for (let i = 0; i < alone.length; i++) {
      expect(both[i].night?.asleepMin).toBeCloseTo(alone[i].night?.asleepMin ?? 0, 6);
      expect(both[i].steps).toBe(alone[i].steps);
    }
  });
});
