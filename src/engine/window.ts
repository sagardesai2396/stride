import { diffDays, dow, fmtDay, fmtShort, monthEnd, monthOf } from '../dates';
import type { Project, State, Task } from '../types';

export const DEFAULT_ESTIMATE = 60;
const RANK = { must: 0, should: 1, could: 2 } as const;
// project lookup by id, rebuilt only when the data changes (store.ts bumps a hidden revision on every change)
const projCache = new WeakMap<object, { rev: number; arr: Project[]; len: number; map: Map<string, Project> }>();
function projectMap(s: State): Map<string, Project> {
  const rev = (s as any)._rev ?? 0, c = projCache.get(s);
  if (c && c.rev === rev && c.arr === s.projects && c.len === s.projects.length) return c.map;
  const map = new Map<string, Project>(); for (const p of s.projects) map.set(p.id, p);
  projCache.set(s, { rev, arr: s.projects, len: s.projects.length, map }); return map;
}
export const projectOf = (s: State, t: Task): Project | undefined => (t.projectId ? projectMap(s).get(t.projectId) : undefined);
const projectLive = (s: State, t: Task) => { const p = projectOf(s, t); return !p || (!p.archived && p.status !== 'paused'); };

/** First day the task shows on Today. */
export const taskStart = (t: Task): string => t.from ?? t.created;
/** Last day to finish it: the end date, the end of its month, the project deadline, or (for a loose task) its start day. */
export function taskEnd(s: State, t: Task): string {
  const st = taskStart(t);
  const e = t.due ?? (t.dueMonth ? monthEnd(t.dueMonth + '-01') : projectOf(s, t)?.deadline) ?? st;
  return e < st ? st : e;
}
/** The month a task must be finished in (for grouping). */
export const taskMonth = (s: State, t: Task): string => monthOf(taskEnd(s, t));
export const isOverdue = (s: State, t: Task, today: string) => !t.done && !t.dropped && taskEnd(s, t) < today;
export const daysLeft = (s: State, t: Task, today: string) => diffDays(taskEnd(s, t), today);

export type Tone = 'bad' | 'warn' | 'ok' | 'muted';
export interface Label { by: string; left: string; tone: Tone; days: number }
/** "Finish by Fri, 18 Dec" + "3 days left" (or "Due today" / "2 days overdue"). */
export function deadlineLabel(s: State, t: Task, today: string): Label {
  const e = taskEnd(s, t), n = diffDays(e, today), by = `Finish by ${fmtDay(e)}`;
  if (n < 0) return { by, left: `${-n} day${-n > 1 ? 's' : ''} overdue`, tone: 'bad', days: n };
  if (n === 0) return { by: 'Finish today', left: 'Due today', tone: 'warn', days: 0 };
  if (n === 1) return { by, left: '1 day left', tone: 'warn', days: 1 };
  return { by, left: `${n} days left`, tone: n <= 3 ? 'warn' : 'muted', days: n };
}
/** "10 Dec → 15 Dec" */
export const rangeText = (s: State, t: Task) => { const a = taskStart(t), b = taskEnd(s, t); return a === b ? fmtShort(a) : `${fmtShort(a)} → ${fmtShort(b)}`; };

/**
 * Tasks to show on a day. From today onward: everything whose start..end window contains the day, anything pinned to the day,
 * and (on today) everything overdue. Finished tasks only appear on the day they were finished. Past days show history only.
 */
export function activeOn(s: State, date: string, today: string): Task[] {
  const out: Task[] = [];
  for (const t of s.tasks) {
    if (t.dropped || !projectLive(s, t)) continue;
    if (t.done) { if (t.doneDate === date) out.push(t); continue; }
    const pinned = t.date === date;
    const inWindow = date >= today && taskStart(t) <= date && date <= taskEnd(s, t);
    const overdue = date === today && taskEnd(s, t) < date;
    if (pinned || inWindow || overdue) out.push(t);
  }
  return out;
}
export const overdueTasks = (s: State, today: string) => s.tasks.filter(t => !t.dropped && projectLive(s, t) && isOverdue(s, t, today))
  .sort((a, b) => (taskEnd(s, a) < taskEnd(s, b) ? -1 : taskEnd(s, a) > taskEnd(s, b) ? 1 : RANK[a.priority] - RANK[b.priority]));
/** Next task that has not started yet, soonest first. */
export const nextUp = (s: State, today: string): Task | undefined => s.tasks.filter(t => !t.done && !t.dropped && projectLive(s, t) && taskStart(t) > today)
  .sort((a, b) => (taskStart(a) < taskStart(b) ? -1 : taskStart(a) > taskStart(b) ? 1 : RANK[a.priority] - RANK[b.priority]))[0];

/** Order for lists: nearest end date first, then High > Medium > Low, then bigger first. */
export const byUrgency = (s: State) => (a: Task, b: Task) => {
  const ea = taskEnd(s, a), eb = taskEnd(s, b);
  return ea < eb ? -1 : ea > eb ? 1 : RANK[a.priority] - RANK[b.priority] || (b.estimate || 0) - (a.estimate || 0) || (a.created < b.created ? -1 : a.created > b.created ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
};

/** Order on Today: tasks you arranged by hand first (by rank), then the rest by urgency. Consistent for any mix of ranked and unranked tasks. */
export const byToday = (s: State) => {
  const u = byUrgency(s);
  return (a: Task, b: Task) => (a.rank ?? Infinity) === (b.rank ?? Infinity) ? u(a, b) : (a.rank ?? Infinity) < (b.rank ?? Infinity) ? -1 : 1;
};
/** Rank updates for a group the user just ordered: position 1..n. */
export const applyRanks = (ids: string[]): Record<string, number> => Object.fromEntries(ids.map((id, i) => [id, i + 1]));
/** Does any task in the group carry a hand-made order? */
export const hasManualOrder = (ts: Task[]) => ts.some(t => t.rank != null);

/** Work days in [from, to] without looping over every day. */
function workDaysIn(s: State, from: string, to: string): number {
  if (to < from) return 0; const total = diffDays(to, from) + 1, wd = s.settings.workDays, start = dow(from);
  let n = Math.floor(total / 7) * wd.length; for (let i = 0; i < total % 7; i++) if (wd.includes((start + i) % 7)) n++; return n;
}
/** Minutes of effort a task asks of one day: its time spread evenly over the work days left in its window. */
export function effortOn(s: State, t: Task, date: string, today: string): number {
  if (t.done || t.dropped || !projectLive(s, t)) return 0;
  const est = t.estimate || DEFAULT_ESTIMATE, end = taskEnd(s, t);
  if (date === today && end < today) return est;                                     // overdue: all of it is on you today
  if (date < today || date < taskStart(t) || date > end) return t.date === date ? est : 0;
  if (!s.settings.workDays.includes(dow(date))) return t.date === date ? est : 0;
  const days = Math.max(1, workDaysIn(s, taskStart(t) > today ? taskStart(t) : today, end));
  return t.date === date ? Math.max(est / days, 0) : est / days;
}
export const loadOn = (s: State, date: string, today: string) => Math.round(s.tasks.reduce((n, t) => n + effortOn(s, t, date, today), 0));

/** Tasks that count towards a day's score: finished that day, due that day (and not finished earlier), pinned to it, or overdue today. */
export function dayCommitments(s: State, date: string, today: string): { task: Task; done: boolean }[] {
  const out: { task: Task; done: boolean }[] = [];
  for (const t of s.tasks) {
    if (t.dropped || !projectLive(s, t)) continue;
    const end = taskEnd(s, t);
    if (t.done) {
      if (t.doneDate === date) out.push({ task: t, done: true });
      else if (end === date && (t.doneDate ?? '') > date) out.push({ task: t, done: false });         // finished late: missed that day
    } else if (end === date || t.date === date || (date === today && end < date)) out.push({ task: t, done: false });
  }
  return out;
}
export const byDate = { fmtShort };
