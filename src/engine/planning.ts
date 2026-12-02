import { addDays, dow, today as realToday } from '../dates';
import type { State } from '../types';
import { dayItems, taskDur, toMin } from './schedule';
import { activeOn, loadOn, taskEnd } from './window';

export const live = (s: State) => s.tasks.filter(t => !t.dropped);
/** Tasks pinned to a day (time blocks). For what to *do* on a day use activeOn() from window.ts. */
export const tasksOn = (s: State, date: string) => live(s).filter(t => t.date === date);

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
/** Week effort (each task's time spread over the work days in its window) against what the days can hold. */
export function weekCapacity(s: State, week: string, today = realToday()): WeekLoad {
  const days = Array.from({ length: 7 }, (_, i) => { const date = addDays(week, i); return { date, planned: loadOn(s, date, today), available: dayCapacity(s, date) }; });
  const available = days.reduce((n, d) => n + d.available, 0), planned = days.reduce((n, d) => n + d.planned, 0);
  const remaining = new Set(days.flatMap(d => activeOn(s, d.date, today)).filter(t => !t.done)).size;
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
/** Work that fell in the week: finished that week, or due that week. */
export function weekSummary(s: State, week: string): WeekSummary {
  const end = addDays(week, 6), inWeek = (d?: string) => !!d && d >= week && d <= end;
  const ts = live(s).filter(t => inWeek(t.doneDate) || (!t.done && inWeek(taskEnd(s, t))) || (t.done && !inWeek(t.doneDate) && inWeek(taskEnd(s, t)) && (t.doneDate ?? '') > end));
  const done = ts.filter(t => t.done && inWeek(t.doneDate));
  const ids = new Set(ts.map(t => t.projectId ?? ''));
  const focusMin = s.sessions.filter(x => { const d = new Date(x.start); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return k >= week && k <= end; }).reduce((n, x) => n + x.minutes, 0);
  return {
    planned: ts.length, done: done.length, plannedMin: ts.reduce((n, t) => n + (t.estimate || 30), 0), doneMin: done.reduce((n, t) => n + (t.actual || t.estimate || 30), 0), focusMin,
    byProject: [...ids].map(id => ({ id, planned: ts.filter(t => (t.projectId ?? '') === id).length, done: done.filter(t => (t.projectId ?? '') === id).length })),
  };
}
export { taskDur };
