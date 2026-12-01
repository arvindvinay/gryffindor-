import type { SleepSegment, Workout } from '../health/types';
import { HOUR, overlap } from './math';

/** Lower rank = preferred. Unlisted sources come after listed ones, alphabetically. */
export function sourceRank(source: string, priority: readonly string[]): number {
  const i = priority.findIndex((p) => source.toLowerCase().includes(p.toLowerCase()));
  return i === -1 ? priority.length : i;
}

/**
 * Several devices often record the same night (say a watch and a ring).
 * Adding them up would double the sleep, so for each night we keep the
 * segments of the single highest-priority source that recorded it.
 */
export function resolveSleepSources(
  segments: readonly SleepSegment[],
  priority: readonly string[],
): SleepSegment[] {
  const sorted = [...segments].sort((a, b) => a.start - b.start);
  // Group into episodes: segments separated by less than 2 hours belong together.
  const episodes: SleepSegment[][] = [];
  let current: SleepSegment[] = [];
  let currentEnd = -Infinity;
  for (const seg of sorted) {
    if (current.length && seg.start - currentEnd > 2 * HOUR) {
      episodes.push(current);
      current = [];
    }
    current.push(seg);
    currentEnd = Math.max(currentEnd, seg.end);
  }
  if (current.length) episodes.push(current);

  const kept: SleepSegment[] = [];
  for (const episode of episodes) {
    // A source that only logged "in bed" (e.g. a phone's sleep schedule) can't
    // stand in for one that measured sleep, whatever its priority.
    const all = [...new Set(episode.map((s) => s.source))];
    const measured = all.filter((src) => episode.some((s) => s.source === src && s.stage !== 'inBed'));
    const sources = measured.length ? measured : all;
    sources.sort((a, b) => {
      const byRank = sourceRank(a, priority) - sourceRank(b, priority);
      if (byRank) return byRank;
      // Same rank: prefer the source with stage detail, then the most recorded time.
      return detailScore(episode, b) - detailScore(episode, a);
    });
    kept.push(...episode.filter((s) => s.source === sources[0]));
  }
  return kept;
}

function detailScore(episode: readonly SleepSegment[], source: string): number {
  let score = 0;
  for (const s of episode) {
    if (s.source !== source) continue;
    const staged = s.stage === 'deep' || s.stage === 'rem' || s.stage === 'light';
    score += (s.end - s.start) * (staged ? 2 : 1);
  }
  return score;
}

/**
 * Two workouts are the same session when they are the same kind and overlap
 * by at least 80% of the shorter one. The higher-priority source wins.
 */
export function dedupeWorkouts(workouts: readonly Workout[], priority: readonly string[]): Workout[] {
  const ranked = [...workouts].sort(
    (a, b) => sourceRank(a.source, priority) - sourceRank(b.source, priority) || a.start - b.start,
  );
  const kept: Workout[] = [];
  for (const w of ranked) {
    const duplicate = kept.some((k) => {
      if (k.kind !== w.kind) return false;
      const shorter = Math.min(k.end - k.start, w.end - w.start);
      return shorter > 0 && overlap(k.start, k.end, w.start, w.end) / shorter >= 0.8;
    });
    if (!duplicate) kept.push(w);
  }
  return kept.sort((a, b) => a.start - b.start);
}

export function listSources(items: readonly { source: string }[]): string[] {
  return [...new Set(items.map((i) => i.source))].sort();
}
