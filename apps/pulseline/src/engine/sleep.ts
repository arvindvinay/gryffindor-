import type { Profile, SleepSegment } from '../health/types';
import { HOUR, MINUTE, clamp } from './math';

export interface Night {
  start: number;
  end: number;
  source: string;
  asleepMin: number;
  awakeMin: number;
  lightMin: number;
  deepMin: number;
  remMin: number;
  /** Asleep time divided by time from first to last segment. */
  efficiency: number;
  /** Awakenings of 3 minutes or more after first falling asleep. */
  wakeUps: number;
  hasStages: boolean;
  /** Time intervals actually asleep, used to read overnight heart data. */
  asleepIntervals: [number, number][];
  segments: SleepSegment[];
}

const ASLEEP: ReadonlySet<SleepSegment['stage']> = new Set(['light', 'deep', 'rem', 'asleep']);

/** Merge overlapping intervals and return their total length in ms. */
function union(intervals: [number, number][]): { merged: [number, number][]; total: number } {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [s, e] of sorted) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return { merged, total: merged.reduce((t, [s, e]) => t + (e - s), 0) };
}

function minutesOf(segments: readonly SleepSegment[], stage: SleepSegment['stage']): number {
  return union(segments.filter((s) => s.stage === stage).map((s) => [s.start, s.end])).total / MINUTE;
}

/** Group sleep segments (already resolved to one source per episode) into nights. */
export function buildNights(segments: readonly SleepSegment[]): Night[] {
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const groups: SleepSegment[][] = [];
  let group: SleepSegment[] = [];
  let groupEnd = -Infinity;
  for (const seg of sorted) {
    if (group.length && seg.start - groupEnd > 2 * HOUR) {
      groups.push(group);
      group = [];
    }
    group.push(seg);
    groupEnd = Math.max(groupEnd, seg.end);
  }
  if (group.length) groups.push(group);

  return groups
    .map((g): Night => {
      const asleep = union(g.filter((s) => ASLEEP.has(s.stage)).map((s) => [s.start, s.end]));
      const start = Math.min(...g.map((s) => s.start));
      const end = Math.max(...g.map((s) => s.end));
      // Gaps between asleep intervals of 3+ minutes count as awakenings.
      let wakeUps = 0;
      for (let i = 1; i < asleep.merged.length; i++) {
        if (asleep.merged[i][0] - asleep.merged[i - 1][1] >= 3 * MINUTE) wakeUps++;
      }
      const asleepMin = asleep.total / MINUTE;
      return {
        start,
        end,
        source: g[0].source,
        asleepMin,
        awakeMin: Math.max(0, (end - start) / MINUTE - asleepMin),
        lightMin: minutesOf(g, 'light'),
        deepMin: minutesOf(g, 'deep'),
        remMin: minutesOf(g, 'rem'),
        efficiency: end > start ? asleep.total / (end - start) : 0,
        wakeUps,
        hasStages: g.some((s) => s.stage === 'deep' || s.stage === 'rem' || s.stage === 'light'),
        asleepIntervals: asleep.merged,
        segments: g,
      };
    })
    .filter((n) => n.asleepMin >= 20);
}

/**
 * The main sleep for a day is the longest sleep that ended between 6 pm the
 * evening before and 6 pm that day. `dayStart` is local midnight.
 */
export function mainNightFor(nights: readonly Night[], dayStart: number): Night | undefined {
  const from = dayStart - 6 * HOUR;
  const to = dayStart + 18 * HOUR;
  return nights
    .filter((n) => n.end >= from && n.end < to)
    .sort((a, b) => b.asleepMin - a.asleepMin)[0];
}

/**
 * Naps: other sleeps after the main sleep that ended by 6 pm. Sleep ending
 * after 6 pm belongs to the next day's window, so nothing is counted twice.
 */
export function napsFor(nights: readonly Night[], dayStart: number, main: Night | undefined): Night[] {
  return nights.filter(
    (n) => n !== main && n.end >= dayStart && n.end < dayStart + 18 * HOUR && (!main || n.start > main.end),
  );
}

export interface SleepNeed {
  totalMin: number;
  baseMin: number;
  strainMin: number;
  debtMin: number;
  napCreditMin: number;
}

/**
 * Sleep need = base need + extra for yesterday's strain + part of the recent
 * sleep debt − naps already taken.
 */
export function sleepNeed(
  profile: Profile,
  previousDayStrain: number | undefined,
  last7DaysDeficitMin: number,
  napMin: number,
): SleepNeed {
  const baseMin = profile.baseSleepNeedHours * 60;
  const strainMin = previousDayStrain === undefined ? 0 : clamp((previousDayStrain - 40) * 0.75, 0, 45);
  const debtMin = clamp(last7DaysDeficitMin * 0.25, 0, 60);
  const napCreditMin = Math.min(napMin, 60);
  return {
    baseMin,
    strainMin,
    debtMin,
    napCreditMin,
    totalMin: Math.max(baseMin * 0.75, baseMin + strainMin + debtMin - napCreditMin),
  };
}

export interface SleepContributor {
  key: 'duration' | 'stages' | 'efficiency' | 'continuity' | 'heartRateDip';
  label: string;
  score: number;
  weight: number;
  detail: string;
}

export interface SleepScore {
  score: number;
  contributors: SleepContributor[];
}

/** Share of sleep that should be deep, falling with age (≈20% at 20, 13% at 80+). */
export function deepTargetShare(age: number): number {
  return clamp(0.2 - Math.max(0, age - 20) * 0.0012, 0.13, 0.2);
}

const REM_TARGET_SHARE = 0.22;

export function scoreSleep(
  night: Night,
  needMin: number,
  age: number,
  sleepingHr: number | undefined,
  daytimeHr: number | undefined,
): SleepScore {
  const contributors: SleepContributor[] = [];
  const hours = (m: number) => `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;

  const ratio = night.asleepMin / needMin;
  contributors.push({
    key: 'duration',
    label: 'Time asleep',
    score: 100 * clamp((ratio - 0.5) / 0.5, 0, 1) ** 0.8,
    weight: 0.4,
    detail: `${hours(night.asleepMin)} of ${hours(needMin)} needed`,
  });

  if (night.hasStages && night.asleepMin > 0) {
    const deepTarget = night.asleepMin * deepTargetShare(age);
    const remTarget = night.asleepMin * REM_TARGET_SHARE;
    const s = (Math.min(1, night.deepMin / deepTarget) + Math.min(1, night.remMin / remTarget)) / 2;
    contributors.push({
      key: 'stages',
      label: 'Deep & REM',
      score: 100 * s,
      weight: 0.2,
      detail: `${Math.round(night.deepMin)}m deep · ${Math.round(night.remMin)}m REM`,
    });
  }

  contributors.push({
    key: 'efficiency',
    label: 'Efficiency',
    score: 100 * clamp((night.efficiency - 0.7) / 0.25, 0, 1),
    weight: 0.15,
    detail: `${Math.round(night.efficiency * 100)}% of time in bed asleep`,
  });

  contributors.push({
    key: 'continuity',
    label: 'Continuity',
    score: clamp(100 - night.wakeUps * 12, 0, 100),
    weight: 0.15,
    detail: night.wakeUps === 1 ? '1 awakening' : `${night.wakeUps} awakenings`,
  });

  if (sleepingHr !== undefined && daytimeHr !== undefined && daytimeHr > 0) {
    const dip = 1 - sleepingHr / daytimeHr;
    contributors.push({
      key: 'heartRateDip',
      label: 'Heart-rate dip',
      score: 100 * clamp(dip / 0.12, 0, 1),
      weight: 0.1,
      detail: `${Math.round(dip * 100)}% lower than your daytime average`,
    });
  }

  const totalWeight = contributors.reduce((t, c) => t + c.weight, 0);
  const score = contributors.reduce((t, c) => t + c.score * c.weight, 0) / totalWeight;
  return { score: Math.round(score), contributors };
}
