import type { DayReport } from './daily';
import { addDays, dayKey, mean } from './math';

export const JOURNAL_TAGS = [
  { key: 'alcohol', label: 'Alcohol' },
  { key: 'late-caffeine', label: 'Caffeine after 2pm' },
  { key: 'late-meal', label: 'Late meal' },
  { key: 'screens', label: 'Screens in bed' },
  { key: 'stress', label: 'Stressful day' },
  { key: 'travel', label: 'Travel' },
  { key: 'sick', label: 'Feeling ill' },
  { key: 'meditation', label: 'Meditated' },
] as const;

export type JournalTag = (typeof JOURNAL_TAGS)[number]['key'];

export interface JournalEntry {
  /** How the person felt that day, 1 (drained) to 5 (great). */
  feel?: 1 | 2 | 3 | 4 | 5;
  /** Things they did that day; their effect shows the next morning. */
  tags: JournalTag[];
}

/** Keyed by local date, e.g. "2026-12-08". */
export type Journal = Record<string, JournalEntry>;

export interface TagImpact {
  tag: JournalTag;
  label: string;
  /** Average next-morning recovery after days with the tag. */
  withAvg: number;
  withoutAvg: number;
  /** withAvg − withoutAvg, in recovery points. */
  delta: number;
  nWith: number;
  nWithout: number;
}

/**
 * What a tag does to the *next* morning's recovery: alcohol on Saturday
 * shows up in Sunday's score. Compares mornings after tagged days with
 * mornings after untagged days. Needs at least `minEach` of each before
 * saying anything, so one bad night doesn't become a "finding".
 */
export function tagImpacts(reports: readonly DayReport[], journal: Journal, minEach = 3): TagImpact[] {
  const recoveryOn = new Map(reports.map((r) => [r.date, r.recovery?.calibrating ? undefined : r.recovery?.score]));
  const pairs: { tags: JournalTag[]; next: number }[] = [];
  for (const r of reports) {
    const entry = journal[r.date];
    const next = recoveryOn.get(dayKey(addDays(r.dayStart, 1)));
    if (!entry || next === undefined) continue;
    pairs.push({ tags: entry.tags, next });
  }
  const out: TagImpact[] = [];
  for (const { key, label } of JOURNAL_TAGS) {
    const withTag = pairs.filter((p) => p.tags.includes(key)).map((p) => p.next);
    const without = pairs.filter((p) => !p.tags.includes(key)).map((p) => p.next);
    if (withTag.length < minEach || without.length < minEach) continue;
    const withAvg = mean(withTag)!;
    const withoutAvg = mean(without)!;
    out.push({ tag: key, label, withAvg, withoutAvg, delta: withAvg - withoutAvg, nWith: withTag.length, nWithout: without.length });
  }
  return out.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

/**
 * How closely "how I felt" tracks the recovery score (Pearson r, −1…1).
 * Undefined until there are 7 days with both.
 */
export function feelAgreement(reports: readonly DayReport[], journal: Journal): number | undefined {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of reports) {
    const feel = journal[r.date]?.feel;
    if (feel === undefined || r.recovery === undefined || r.recovery.calibrating) continue;
    xs.push(feel);
    ys.push(r.recovery.score);
  }
  if (xs.length < 7) return undefined;
  const mx = mean(xs)!;
  const my = mean(ys)!;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : undefined;
}
