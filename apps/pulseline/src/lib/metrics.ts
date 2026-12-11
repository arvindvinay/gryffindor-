import type { Theme } from '@/constants/theme';
import type { DayReport } from '@/engine/daily';
import { mean, stdDev } from '@/engine/math';
import { recoveryColor, signed } from '@/lib/format';

export type MetricKey =
  | 'recovery'
  | 'sleep'
  | 'strain'
  | 'hrv'
  | 'restingHr'
  | 'respiratoryRate'
  | 'oxygen'
  | 'temperature'
  | 'steps'
  | 'stress';

export interface Metric {
  key: MetricKey;
  title: string;
  unit: string;
  color(theme: Theme, value?: number): string;
  pick(r: DayReport): number | undefined;
  format(v: number): string;
  /** Whether a higher value is a good sign; undefined when neither is. */
  higherIsBetter?: boolean;
  /** Draw a "your normal" band from the previous 60 days. */
  band?: boolean;
  range?: [number, number];
  /** Plain-language: what it is. */
  what: string;
  /** Plain-language: how Pulseline works it out. */
  how: string;
}

const int = (v: number) => String(Math.round(v));

export const METRICS: Record<MetricKey, Metric> = {
  recovery: {
    key: 'recovery',
    title: 'Recovery',
    unit: '%',
    color: (t, v) => recoveryColor(t, v),
    pick: (r) => r.recovery?.score,
    format: (v) => `${Math.round(v)}%`,
    higherIsBetter: true,
    range: [0, 100],
    what: 'How ready your body is to take on strain today.',
    how: 'Last night’s HRV, resting heart rate, sleep, breathing rate, temperature and blood oxygen are each compared with your own last 60 days. Better than your normal raises the score; worse lowers it. A typical night for you lands around 60%.',
  },
  sleep: {
    key: 'sleep',
    title: 'Sleep',
    unit: '',
    color: (t) => t.sleep,
    pick: (r) => r.sleep?.score,
    format: int,
    higherIsBetter: true,
    range: [0, 100],
    what: 'How well you slept against how much you needed.',
    how: 'Time asleep versus your sleep need (40%), deep and REM sleep (20%), efficiency (15%), how few times you woke (15%) and how far your heart rate dropped (10%). Your need grows after hard days and when you owe sleep.',
  },
  strain: {
    key: 'strain',
    title: 'Strain',
    unit: '',
    color: (t) => t.strain,
    pick: (r) => r.strain.score,
    format: (v) => v.toFixed(1),
    range: [0, 100],
    what: 'How hard your heart worked today, from 0 to 100.',
    how: 'Every minute your heart is above 30% of its range counts, and hard minutes count far more than easy ones. The scale is logarithmic, so each extra point takes more effort than the last.',
  },
  hrv: {
    key: 'hrv',
    title: 'Heart-rate variability',
    unit: 'ms',
    color: (t) => t.accent,
    pick: (r) => r.vitals.hrvMs,
    format: int,
    higherIsBetter: true,
    band: true,
    what: 'The tiny variation between heartbeats while you sleep. Higher than your normal usually means you’re well recovered.',
    how: 'Measured across your main sleep, using RMSSD by default (Settings lets you switch to SDNN). Only compare it with your own normal: healthy values differ hugely between people.',
  },
  restingHr: {
    key: 'restingHr',
    title: 'Resting heart rate',
    unit: 'bpm',
    color: (t) => t.recovery.low,
    pick: (r) => r.vitals.restingHr,
    format: int,
    higherIsBetter: false,
    band: true,
    what: 'Your average heart rate while asleep.',
    how: 'A few beats above your normal often follows alcohol, a late meal, hard training or the start of an illness.',
  },
  respiratoryRate: {
    key: 'respiratoryRate',
    title: 'Breathing rate',
    unit: '/min',
    color: (t) => t.stress,
    pick: (r) => r.vitals.respiratoryRate,
    format: (v) => v.toFixed(1),
    higherIsBetter: false,
    band: true,
    what: 'Breaths per minute while asleep.',
    how: 'It barely moves from night to night, so a clear rise above your normal is worth noticing; it can come before you feel ill.',
  },
  oxygen: {
    key: 'oxygen',
    title: 'Blood oxygen',
    unit: '%',
    color: (t) => t.recovery.high,
    pick: (r) => r.vitals.oxygenSaturation,
    format: int,
    higherIsBetter: true,
    band: true,
    what: 'How saturated your blood is with oxygen overnight.',
    how: 'Usually 95–100%. Small dips are normal; repeated low nights are something to mention to a doctor.',
  },
  temperature: {
    key: 'temperature',
    title: 'Temperature',
    unit: '°C',
    color: (t) => t.strain,
    pick: (r) => r.vitals.temperatureDeviation,
    format: (v) => signed(v),
    what: 'How far your skin temperature overnight was from your normal.',
    how: 'Shifts of more than about half a degree can come with illness, alcohol, a warm room or the menstrual cycle.',
  },
  steps: {
    key: 'steps',
    title: 'Steps',
    unit: '',
    color: (t) => t.recovery.high,
    pick: (r) => r.steps,
    format: (v) => Math.round(v).toLocaleString(),
    higherIsBetter: true,
    what: 'Steps for the day.',
    how: 'When your phone and watch both count steps, Pulseline uses whichever counted more instead of adding them up.',
  },
  stress: {
    key: 'stress',
    title: 'Stress',
    unit: '',
    color: (t) => t.stress,
    pick: (r) => r.stress.score,
    format: int,
    higherIsBetter: false,
    range: [0, 100],
    what: 'How much of your still time your heart rate was raised.',
    how: 'Each 15 minutes awake is checked: a raised heart rate while you were not moving counts as stress; during or just after exercise it counts as activity instead.',
  },
};

export function isMetricKey(key: string): key is MetricKey {
  return key in METRICS;
}

/** Rolling ±1 standard deviation over the 60 days before each point. */
export function normalBand(all: readonly DayReport[], pick: (r: DayReport) => number | undefined, from: number) {
  return all.slice(from).map((_, i) => {
    const window = all
      .slice(Math.max(0, from + i - 60), from + i)
      .map(pick)
      .filter((v): v is number => v !== undefined);
    const m = mean(window);
    const sd = stdDev(window);
    return m === undefined || sd === undefined || window.length < 7 ? undefined : ([m - sd, m + sd] as const);
  });
}

export const dateLabel = (dayStart: number) =>
  new Date(dayStart).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
