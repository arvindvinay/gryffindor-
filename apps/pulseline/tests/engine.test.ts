import { describe, expect, it } from 'vitest';

import { computeHistory } from '../src/engine/daily';
import { HOUR, MINUTE, addDays, normalCdf } from '../src/engine/math';
import { baseline, scoreRecovery } from '../src/engine/recovery';
import { buildNights, mainNightFor, napsFor, scoreSleep, sleepNeed } from '../src/engine/sleep';
import { dedupeWorkouts, resolveSleepSources } from '../src/engine/sources';
import { strainFromHeartRate, strainScore, strainTarget, trainingLoad } from '../src/engine/strain';
import { stressForDay } from '../src/engine/stress';
import { rmssd } from '../src/engine/vitals';
import { generateDemoSnapshot } from '../src/health/demo';
import { DEFAULT_PROFILE, type SleepSegment } from '../src/health/types';

const T0 = Date.UTC(2026, 10, 1); // 1 Nov 2026, midnight UTC

describe('rmssd', () => {
  it('matches a hand calculation', () => {
    const rr = [800, 810, 790, 805, 795, 800, 815, 790, 800, 810, 805];
    const diffs = rr.slice(1).map((v, i) => v - rr[i]);
    const expected = Math.sqrt(diffs.reduce((t, d) => t + d * d, 0) / diffs.length);
    expect(rmssd(rr)).toBeCloseTo(expected, 6);
  });

  it('ignores missed and extra beats', () => {
    const clean = [800, 810, 790, 805, 795, 800, 815, 790, 800, 810, 805];
    const withArtifacts = [800, 810, 1600, 790, 805, 400, 795, 800, 815, 790, 800, 810, 805];
    expect(rmssd(withArtifacts)).toBeCloseTo(rmssd(clean)!, 6);
  });

  it('needs enough beats', () => {
    expect(rmssd([800, 810, 790])).toBeUndefined();
  });
});

describe('source resolution', () => {
  const seg = (start: number, mins: number, stage: SleepSegment['stage'], source: string): SleepSegment => ({
    start,
    end: start + mins * MINUTE,
    stage,
    source,
  });

  it('keeps one source per night so sleep is not double counted', () => {
    const watch = [seg(T0, 200, 'light', 'Apple Watch'), seg(T0 + 200 * MINUTE, 200, 'deep', 'Apple Watch')];
    const ring = [seg(T0 + 5 * MINUTE, 400, 'light', 'Oura')];
    const both = [...watch, ...ring];
    expect(resolveSleepSources(both, ['Oura']).every((s) => s.source === 'Oura')).toBe(true);
    expect(resolveSleepSources(both, ['Apple Watch']).every((s) => s.source === 'Apple Watch')).toBe(true);
    // No priority set: prefer the source with stage detail.
    const unstaged = [seg(T0, 400, 'asleep', 'Phone')];
    expect(resolveSleepSources([...watch, ...unstaged], []).every((s) => s.source === 'Apple Watch')).toBe(true);
  });

  it('never lets an "in bed only" source replace measured sleep', () => {
    const watch = [seg(T0, 420, 'light', 'Apple Watch')];
    const phone = [seg(T0 - 20 * MINUTE, 480, 'inBed', 'iPhone')];
    const kept = resolveSleepSources([...watch, ...phone], ['iPhone', 'Apple Watch']);
    expect(kept.every((s) => s.source === 'Apple Watch')).toBe(true);
    // With nothing else recorded, in-bed time is still kept.
    expect(resolveSleepSources(phone, [])).toHaveLength(1);
  });

  it('merges the same workout recorded by two apps', () => {
    const run = { id: 'a', start: T0, end: T0 + 60 * MINUTE, kind: 'run' as const, source: 'Apple Watch' };
    const copy = { ...run, id: 'b', start: T0 + 2 * MINUTE, source: 'Strava' };
    const ride = { ...run, id: 'c', kind: 'cycle' as const };
    const result = dedupeWorkouts([copy, run, ride], ['Apple Watch']);
    expect(result.map((w) => w.id).sort()).toEqual(['a', 'c']);
  });
});

describe('sleep', () => {
  const night = (asleepMin: number, deepShare: number, remShare: number, wakeGaps = 0): SleepSegment[] => {
    const segs: SleepSegment[] = [];
    let t = T0 - 2 * HOUR;
    const add = (stage: SleepSegment['stage'], min: number) => {
      segs.push({ start: t, end: t + min * MINUTE, stage, source: 'Watch' });
      t += min * MINUTE;
    };
    const part = asleepMin / (wakeGaps + 1);
    for (let i = 0; i <= wakeGaps; i++) {
      add('deep', part * deepShare);
      add('rem', part * remShare);
      add('light', part * (1 - deepShare - remShare));
      if (i < wakeGaps) add('awake', 10);
    }
    return segs;
  };

  it('builds a night and assigns it to the day it ends', () => {
    const nights = buildNights(night(480, 0.2, 0.22, 2));
    expect(nights).toHaveLength(1);
    expect(nights[0].asleepMin).toBeCloseTo(480, 5);
    expect(nights[0].wakeUps).toBe(2);
    expect(mainNightFor(nights, addDays(T0, 0))).toBe(nights[0]);
  });

  it('gives an evening sleep to one day only', () => {
    const day = addDays(T0, 0);
    const evening: SleepSegment[] = [
      { start: day + 19 * HOUR, end: day + 23.5 * HOUR, stage: 'light', source: 'Watch' },
    ];
    const nights = buildNights(evening);
    expect(napsFor(nights, day, mainNightFor(nights, day))).toHaveLength(0);
    expect(mainNightFor(nights, addDays(day, 1))).toBe(nights[0]);
  });

  it('scores a full, deep night above a short, broken one', () => {
    const good = buildNights(night(480, 0.2, 0.22))[0];
    const poor = buildNights(night(300, 0.08, 0.1, 5))[0];
    const goodScore = scoreSleep(good, 480, 30, 50, 70).score;
    const poorScore = scoreSleep(poor, 480, 30, 60, 66).score;
    expect(goodScore).toBeGreaterThan(90);
    expect(poorScore).toBeLessThan(55);
  });

  it('asks for more sleep after a hard day and when in debt', () => {
    const base = sleepNeed(DEFAULT_PROFILE, 20, 0, 0).totalMin;
    expect(base).toBe(480);
    expect(sleepNeed(DEFAULT_PROFILE, 80, 0, 0).totalMin).toBeGreaterThan(base);
    expect(sleepNeed(DEFAULT_PROFILE, 20, 180, 0).totalMin).toBeGreaterThan(base);
    expect(sleepNeed(DEFAULT_PROFILE, 20, 0, 40).totalMin).toBeLessThan(base);
  });
});

describe('recovery', () => {
  const history = (center: number, spread: number) =>
    Array.from({ length: 30 }, (_, i) => center + (i % 2 ? spread : -spread));

  it('waits for a week of history before trusting a baseline', () => {
    expect(baseline([50, 52, 51], 3)).toBeUndefined();
    expect(baseline(history(50, 4), 3)?.mean).toBeCloseTo(50);
  });

  it('rewards higher HRV and lower resting HR than normal', () => {
    const b = { hrv: baseline(history(60, 6), 3), restingHr: baseline(history(55, 2), 1.5) };
    const normal = scoreRecovery({ hrvMs: 60, restingHr: 55, sleepScore: 75 }, b)!;
    const great = scoreRecovery({ hrvMs: 75, restingHr: 51, sleepScore: 90 }, b)!;
    const poor = scoreRecovery({ hrvMs: 42, restingHr: 61, sleepScore: 55 }, b)!;
    expect(normal.score).toBeCloseTo(100 * normalCdf(0.3), -1);
    expect(great.score).toBeGreaterThan(85);
    expect(poor.score).toBeLessThan(20);
    expect(normal.calibrating).toBe(false);
  });

  it('flags early illness from temperature and breathing rate', () => {
    const b = {
      hrv: baseline(history(60, 6), 3),
      restingHr: baseline(history(55, 2), 1.5),
      respiratoryRate: baseline(history(14, 0.4), 0.4),
    };
    const fine = scoreRecovery({ hrvMs: 60, restingHr: 55, respiratoryRate: 14, temperatureDeviation: 0 }, b)!;
    const fever = scoreRecovery({ hrvMs: 60, restingHr: 55, respiratoryRate: 16, temperatureDeviation: 1 }, b)!;
    expect(fever.score).toBeLessThan(fine.score - 10);
  });

  it('says it is calibrating without baselines', () => {
    expect(scoreRecovery({ sleepScore: 80 }, {})?.calibrating).toBe(true);
    expect(scoreRecovery({}, {})).toBeUndefined();
  });
});

describe('strain and load', () => {
  const steady = (minutes: number, bpm: number) =>
    Array.from({ length: minutes }, (_, i) => ({ time: T0 + i * MINUTE, value: bpm, source: 'W' }));

  it('grows with intensity and duration but never passes 100', () => {
    const easy = strainFromHeartRate(steady(60, 110), 55, 185, 'male').score;
    const hard = strainFromHeartRate(steady(60, 160), 55, 185, 'male').score;
    const long = strainFromHeartRate(steady(240, 160), 55, 185, 'male').score;
    expect(hard).toBeGreaterThan(easy);
    expect(long).toBeGreaterThan(hard);
    expect(long).toBeLessThanOrEqual(100);
    expect(strainFromHeartRate(steady(600, 70), 55, 185, 'male').score).toBe(0);
  });

  it('puts minutes in the right heart-rate zone', () => {
    // 55 + 0.75 × 130 ≈ 152 bpm → zone 3 (70–80% of reserve)
    const { zoneMinutes } = strainFromHeartRate(steady(30, 152), 55, 185, 'female');
    expect(zoneMinutes[2]).toBeCloseTo(30, 0);
  });

  it('suggests more strain on well-recovered days', () => {
    const usual = Array(28).fill(50);
    expect(strainTarget(usual, 90).low).toBeGreaterThan(strainTarget(usual, 20).high);
    expect(strainScore(100)).toBeGreaterThan(50);
  });

  it('classifies the acute:chronic load ratio', () => {
    expect(trainingLoad(Array(10).fill(80)).status).toBe('building');
    expect(trainingLoad(Array(42).fill(80)).status).toBe('optimal');
    expect(trainingLoad([...Array(35).fill(40), ...Array(7).fill(120)]).status).toBe('very-high');
    expect(trainingLoad([...Array(35).fill(100), ...Array(7).fill(20)]).status).toBe('detraining');
  });
});

describe('stress', () => {
  it('separates raised heart rate at rest from exercise', () => {
    const day = T0;
    const hr = [
      ...Array.from({ length: 4 }, (_, i) => ({ time: day + 9 * HOUR + i * 5 * MINUTE, value: 60, source: 'W' })),
      ...Array.from({ length: 3 }, (_, i) => ({ time: day + 14 * HOUR + i * 5 * MINUTE, value: 105, source: 'W' })),
      ...Array.from({ length: 4 }, (_, i) => ({ time: day + 18 * HOUR + i * 5 * MINUTE, value: 150, source: 'W' })),
    ];
    const workouts = [{ id: 'w', start: day + 18 * HOUR, end: day + 19 * HOUR, kind: 'run' as const, source: 'W' }];
    const result = stressForDay(day, day + 24 * HOUR, hr, [], workouts, 55, 185, []);
    const at = (h: number) => result.blocks.find((b) => b.start === day + h * HOUR)?.level;
    expect(at(9)).toBe('rest');
    expect(at(14)).toBe('high');
    expect(at(18)).toBe('active');
    expect(result.highMinutes).toBe(15);
  });
});

describe('full pipeline on demo data', () => {
  const now = Date.UTC(2026, 11, 1, 12);
  const snapshot = generateDemoSnapshot(now, 90);
  const reports = computeHistory(snapshot, DEFAULT_PROFILE, { hrvMethod: 'rmssd', now });
  const today = reports[reports.length - 1];

  it('produces a report for every day up to today', () => {
    expect(reports.length).toBe(91);
    expect(today.date).toBe('2026-12-01');
  });

  it('keeps every score in range once calibrated', () => {
    const calibrated = reports.slice(14);
    for (const r of calibrated) {
      expect(r.recovery?.calibrating).toBe(false);
      expect(r.recovery!.score).toBeGreaterThanOrEqual(1);
      expect(r.recovery!.score).toBeLessThanOrEqual(100);
      expect(r.sleep!.score).toBeGreaterThanOrEqual(0);
      expect(r.sleep!.score).toBeLessThanOrEqual(100);
      expect(r.strain.score).toBeGreaterThanOrEqual(0);
      expect(r.strain.score).toBeLessThanOrEqual(100);
    }
  });

  it('does not double count the ring nights or the Strava copies', () => {
    for (const r of reports) {
      if (r.night) expect(r.night.asleepMin).toBeLessThan(10 * 60);
      expect(r.workouts.filter((w) => w.kind === 'run').length).toBeLessThanOrEqual(1);
    }
  });

  it('shows the illness three weeks ago as a recovery dip', () => {
    const sickDay = reports[reports.length - 1 - 21];
    const around = reports.slice(-50, -30).map((r) => r.recovery!.score);
    const typical = around.reduce((a, b) => a + b, 0) / around.length;
    expect(sickDay.recovery!.score).toBeLessThan(typical - 25);
    expect(sickDay.recovery!.factors.find((f) => f.key === 'temperature')!.z).toBeLessThan(0);
  });

  it('gives workout days more strain than rest days', () => {
    const recent = reports.slice(-28, -1);
    const training = recent.filter((r) => r.workouts.length > 0).map((r) => r.strain.score);
    const rest = recent.filter((r) => r.workouts.length === 0).map((r) => r.strain.score);
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(avg(training)).toBeGreaterThan(avg(rest) + 15);
  });
});
