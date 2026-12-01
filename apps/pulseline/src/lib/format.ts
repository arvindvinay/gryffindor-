import type { DayReport } from '@/engine/daily';
import { recoveryZone, type Recovery } from '@/engine/recovery';
import type { LoadStatus } from '@/engine/strain';
import type { Theme } from '@/constants/theme';

export function hoursMinutes(minutes: number | undefined): string {
  if (minutes === undefined) return '—';
  const m = Math.round(minutes);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export function round(value: number | undefined, digits = 0): string {
  return value === undefined ? '—' : value.toFixed(digits);
}

/** "+0.4", "−0.2" or "0.0" — never "-0.0". */
export function signed(value: number | undefined, digits = 1): string {
  if (value === undefined) return '—';
  const fixed = Math.abs(value).toFixed(digits);
  if (Number(fixed) === 0) return fixed;
  return `${value > 0 ? '+' : '−'}${fixed}`;
}

export function dayTitle(report: DayReport, daysBack: number): string {
  if (daysBack === 0) return 'Today';
  if (daysBack === 1) return 'Yesterday';
  return new Date(report.dayStart).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

export function shortDay(dayStart: number): string {
  return new Date(dayStart).toLocaleDateString([], { weekday: 'narrow' });
}

export function recoveryColor(theme: Theme, score: number | undefined): string {
  return score === undefined ? theme.track : theme.recovery[recoveryZone(score)];
}

/** One sentence that explains today's recovery in plain words. */
export function recoveryInsight(recovery: Recovery | undefined): string {
  if (!recovery) return 'Wear your watch or ring to bed to get a recovery score in the morning.';
  if (recovery.calibrating) {
    return 'Still learning your normal. Recovery gets more accurate after about two weeks of nights.';
  }
  // Sleep is scored against a fixed scale, not your normal, so leave it out of "than usual".
  const personal = recovery.factors.filter((f) => f.key !== 'sleep');
  const ranked = [...(personal.length ? personal : recovery.factors)].sort((a, b) => a.z - b.z);
  const worst = ranked[0];
  const best = ranked[ranked.length - 1];
  const zone = recoveryZone(recovery.score);
  if (zone === 'high') {
    return `Primed. ${best.label} is better than usual — a good day to push.`;
  }
  if (zone === 'moderate') {
    return worst.z < -0.7
      ? `Steady, but ${worst.label.toLowerCase()} is off your normal. Train, but don't max out.`
      : 'Steady. Your body is close to its normal — a normal training day.';
  }
  if (recovery.factors.some((f) => f.key === 'temperature' && f.z < -1)) {
    return 'Low, and your temperature is up. That can be an early sign of illness — rest if you can.';
  }
  return `Low. ${worst.label} is well off your normal. Favour rest, easy movement and an early night.`;
}

export const LOAD_TEXT: Record<LoadStatus, { label: string; detail: string }> = {
  building: { label: 'Building history', detail: 'Training load needs three weeks of data.' },
  detraining: { label: 'Easing off', detail: 'This week is lighter than your usual. Fine for recovery; fitness drifts if it lasts.' },
  optimal: { label: 'Optimal', detail: 'This week matches what your body is used to. The range where fitness builds.' },
  high: { label: 'High', detail: 'This week is noticeably harder than usual. Watch recovery closely.' },
  'very-high': { label: 'Spike', detail: 'A sudden jump in load. Sharp spikes are when injuries are most likely.' },
};

/** "+6% vs normal" style note against a baseline, coloured by whether higher is better. */
export function vsNormal(
  value: number | undefined,
  normal: number | undefined,
  higherIsBetter: boolean,
): { note?: string; tone?: 'good' | 'bad' | 'neutral' } {
  if (value === undefined || normal === undefined || normal === 0) return {};
  const pct = ((value - normal) / normal) * 100;
  if (Math.abs(pct) < 3) return { note: 'Normal', tone: 'neutral' };
  const better = higherIsBetter ? pct > 0 : pct < 0;
  return { note: `${pct > 0 ? '+' : ''}${pct.toFixed(0)}% vs normal`, tone: better ? 'good' : 'bad' };
}
