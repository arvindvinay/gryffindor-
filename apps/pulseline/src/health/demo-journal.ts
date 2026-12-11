import type { DayReport } from '../engine/daily';
import type { Journal, JournalTag } from '../engine/insights';

/**
 * A check-in history to go with the demo data: drinks on Saturdays (which
 * the demo's Sunday mornings reflect), the illness three weeks ago, and
 * some caffeine and meditation that make no real difference. "Feel" loosely
 * follows recovery, the way it does for most people.
 */
export function generateDemoJournal(reports: readonly DayReport[]): Journal {
  const journal: Journal = {};
  let seed = 11;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (const r of reports) {
    const weekday = new Date(r.dayStart).getDay();
    const tags: JournalTag[] = [];
    if (weekday === 6) tags.push('alcohol');
    if (weekday >= 1 && weekday <= 5 && rand() < 0.35) tags.push('late-caffeine');
    if (rand() < 0.25) tags.push('meditation');
    if (weekday >= 1 && weekday <= 5 && rand() < 0.2) tags.push('stress');
    if ((r.vitals.temperatureDeviation ?? 0) > 0.5) tags.push('sick');
    const score = r.recovery?.score;
    const feel = score === undefined ? undefined : Math.min(5, Math.max(1, Math.round(score / 22 + (rand() - 0.5) * 1.6)));
    journal[r.date] = { tags, feel: feel as 1 | 2 | 3 | 4 | 5 | undefined };
  }
  return journal;
}
