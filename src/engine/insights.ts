import { addDays, DOW_LONG, dow } from '../dates';
import type { Habit, State } from '../types';
import { dayProgress, isDone, isScheduled, weekCount } from './streaks';

const habits = (s: State) => s.goals.filter((g): g is Habit => g.type === 'habit' && !g.archived);

/** Fraction (0..1) of what was due that day that got done, or null if nothing was due. */
export function dayRate(s: State, d: string): number | null {
  let due = 0, done = 0;
  for (const h of habits(s)) {
    if (d < h.created) continue;
    if (h.schedule.kind === 'weekly') { if (isDone(s, h, d)) { due++; done++; } continue; }
    if (isScheduled(h, d)) { due++; done += dayProgress(s, h, d); }
    else if (isDone(s, h, d)) { due++; done++; }
  }
  return due ? done / due : null;
}

export function weekRate(s: State, today: string): { pct: number; done: number; due: number } {
  let due = 0, done = 0;
  for (const h of habits(s)) {
    if (h.schedule.kind === 'weekly') {
      due += h.schedule.times; done += Math.min(h.schedule.times, weekCount(s, h, today)); continue;
    }
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, -i);
      if (d < h.created) continue;
      if (isScheduled(h, d)) { due++; done += dayProgress(s, h, d); }
    }
  }
  return { pct: due ? done / due : 0, done, due };
}

export function bestWeekday(s: State, today: string): { best: number; worst: number } | null {
  const due = Array(7).fill(0), done = Array(7).fill(0);
  for (const h of habits(s)) {
    if (h.schedule.kind === 'weekly') continue;
    for (let i = 1; i <= 56; i++) {
      const d = addDays(today, -i);
      if (d < h.created || !isScheduled(h, d)) continue;
      due[dow(d)]++; if (isDone(s, h, d)) done[dow(d)]++;
    }
  }
  if (due.reduce((a, b) => a + b, 0) < 14) return null;
  const rates = due.map((n, i) => (n >= 3 ? done[i] / n : -1));
  const valid = rates.map((r, i) => [r, i] as const).filter(([r]) => r >= 0);
  if (valid.length < 2) return null;
  valid.sort((a, b) => b[0] - a[0]);
  const best = valid[0][1], worst = valid[valid.length - 1][1];
  return valid[0][0] - valid[valid.length - 1][0] < 0.15 ? null : { best, worst };
}

export function topBlocker(s: State): string | null {
  const c: Record<string, number> = {};
  for (const r of Object.values(s.lapses)) if (r) c[r] = (c[r] || 0) + 1;
  const e = Object.entries(c).sort((a, b) => b[1] - a[1]);
  return e.length && e[0][1] >= 2 ? e[0][0] : null;
}

export function insightLine(s: State, today: string): string {
  const w = bestWeekday(s, today);
  if (w) return `You're strongest on ${DOW_LONG[w.best]} and shakiest on ${DOW_LONG[w.worst]}. Make ${DOW_LONG[w.worst]} easier: use the tiny version.`;
  const b = topBlocker(s);
  if (b) return `"${b}" is your most common reason for a miss. Plan for it in your if-then.`;
  const r = weekRate(s, today);
  if (!r.due) return 'Add a habit and your patterns will show up here after about two weeks.';
  return r.pct >= 0.8 ? 'Strong week. Consistency beats intensity, so keep it boring.' : 'Progress, not perfection. Showing up small still counts.';
}
