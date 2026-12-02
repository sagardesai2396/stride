import { addDays, dow, weekStart } from '../dates';
import type { State, Task } from '../types';
import { dayItems, taskDur, toMin } from './schedule';

export const live = (s: State) => s.tasks.filter(t => !t.dropped);
export const tasksOn = (s: State, date: string) => live(s).filter(t => t.date === date);
export const taskWeek = (t: Task): string | null => (t.date ? weekStart(t.date) : t.weekOf ?? null);
export const tasksInWeek = (s: State, week: string) => live(s).filter(t => taskWeek(t) === week);
export const backlog = (s: State) => live(s).filter(t => !t.date && !t.done);
export const rollovers = (s: State, today: string) => live(s).filter(t => !t.done && t.date && t.date < today).sort((a, b) => (a.date! < b.date! ? -1 : 1));

/** Minutes of focus-capable time in a day: waking hours minus sleep, meals, commute etc. */
export function freeMinutes(s: State, date: string): number {
  const from = toMin(s.settings.dayStart), to = toMin(s.settings.dayEnd);
  const busy = dayItems(s, date).filter(i => i.kind === 'routine' && i.block?.kind !== 'focus')
    .map(i => ({ a: Math.max(from, i.start), b: Math.min(to, i.end) })).filter(x => x.b > x.a).sort((x, y) => x.a - y.a);
  let total = 0, cur = from;
  for (const b of busy) { if (b.a > cur) total += b.a - cur; cur = Math.max(cur, b.b); }
  if (to > cur) total += to - cur;
  return total;
}
/** Minutes of planned work a day can hold: 0 on days off, otherwise the smaller of your daily budget and free focus time. */
export function dayCapacity(s: State, date: string): number {
  if (!s.settings.workDays.includes(dow(date))) return 0;
  return Math.min(s.settings.dailyBudget, Math.round(freeMinutes(s, date) * s.settings.focusFactor));
}
export interface WeekLoad { available: number; planned: number; remaining: number; ratio: number; overloaded: boolean; days: { date: string; planned: number; available: number }[] }
export function weekCapacity(s: State, week: string): WeekLoad {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(week, i);
    return { date, planned: tasksOn(s, date).reduce((n, t) => n + (t.estimate || 30), 0), available: dayCapacity(s, date) };
  });
  const loose = live(s).filter(t => !t.date && t.weekOf === week).reduce((n, t) => n + (t.estimate || 30), 0);
  const available = days.reduce((n, d) => n + d.available, 0), planned = days.reduce((n, d) => n + d.planned, 0) + loose;
  const remaining = tasksInWeek(s, week).filter(t => !t.done).reduce((n, t) => n + (t.estimate || 30), 0);
  return { available, planned, remaining, ratio: available ? planned / available : 0, overloaded: planned > available, days };
}

/** How long tasks really take compared with the estimate, from finished, time-tracked tasks. */
export function estimateRatio(s: State): { ratio: number; n: number } | null {
  const xs = s.tasks.filter(t => t.done && t.estimate > 0 && t.actual > 0);
  if (xs.length < 3) return null;
  const est = xs.reduce((n, t) => n + t.estimate, 0), act = xs.reduce((n, t) => n + t.actual, 0);
  return { ratio: Math.round((act / est) * 100) / 100, n: xs.length };
}

export interface WeekSummary { planned: number; done: number; plannedMin: number; doneMin: number; focusMin: number; byProject: { id: string; planned: number; done: number }[] }
export function weekSummary(s: State, week: string): WeekSummary {
  const ts = tasksInWeek(s, week), done = ts.filter(t => t.done);
  const ids = new Set(ts.map(t => t.projectId ?? ''));
  const end = addDays(week, 6);
  const focusMin = s.sessions.filter(x => { const d = new Date(x.start); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return k >= week && k <= end; }).reduce((n, x) => n + x.minutes, 0);
  return {
    planned: ts.length, done: done.length, plannedMin: ts.reduce((n, t) => n + (t.estimate || 30), 0), doneMin: done.reduce((n, t) => n + (t.actual || t.estimate || 30), 0), focusMin,
    byProject: [...ids].map(id => ({ id, planned: ts.filter(t => (t.projectId ?? '') === id).length, done: done.filter(t => (t.projectId ?? '') === id).length })),
  };
}
export { taskDur };
