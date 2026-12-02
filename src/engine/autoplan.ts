import { addDays, diffDays, dow, monthEnd, monthOf } from '../dates';
import type { Priority, Project, State, Task } from '../types';
import { dayCapacity } from './planning';

/** Earliest a task may be placed before its deadline, so far-off work does not flood today. */
export const LEAD: Record<Priority, number> = { must: 14, should: 10, could: 7 };
export const DEFAULT_ESTIMATE = 60;
const RANK: Record<Priority, number> = { must: 0, should: 1, could: 2 };

export const projectOf = (s: State, t: Task): Project | undefined => (t.projectId ? s.projects.find(p => p.id === t.projectId) : undefined);

/** Deadline of a task: its date, the end of its month, or (for project work with no date) the project deadline. */
export function effectiveDue(s: State, t: Task): string | null {
  if (t.due) return t.due;
  if (t.dueMonth) return monthEnd(t.dueMonth + '-01');
  return projectOf(s, t)?.deadline ?? null;
}
/** The month a task must be finished in (for grouping): deadline month, else its goal's month, else its planned day. */
export function taskMonth(s: State, t: Task): string | null {
  const d = effectiveDue(s, t); if (d) return monthOf(d);
  return t.date ? monthOf(t.date) : null;
}
/** Work days (per Preferences) in [from, to], inclusive. */
export function workDaysBetween(s: State, from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from, i = 0; d <= to && i < 800; d = addDays(d, 1), i++) if (s.settings.workDays.includes(dow(d))) out.push(d);
  return out;
}
/** A task the planner may move: not finished, has a deadline, was not placed by hand, and has no time block. */
export function isPlannable(s: State, t: Task): boolean {
  if (t.done || t.dropped || t.locked || t.start) return false;
  const p = projectOf(s, t); if (p && (p.archived || p.status !== 'active')) return false;
  if (!effectiveDue(s, t)) return false;
  return !!t.auto || !t.date;
}
export interface PlanResult { assign: Record<string, string>; overflow: string[] }

/**
 * Spread plannable tasks over the work days before their deadlines.
 * Order: earliest deadline, then High > Medium > Low, then bigger first. Each goes on the least-loaded day in its window
 * (ties: earlier day); the deadline day itself is used only when earlier days are full. `only` restricts which tasks move.
 */
export function autoPlan(s: State, today: string, opts: { only?: string[] } = {}): PlanResult {
  const only = opts.only ? new Set(opts.only) : null;
  const cand = s.tasks.filter(t => isPlannable(s, t) && (!only || only.has(t.id)));
  const moving = new Set(cand.map(t => t.id));
  const load: Record<string, number> = {};
  for (const t of s.tasks) if (!t.dropped && t.date && !moving.has(t.id)) load[t.date] = (load[t.date] ?? 0) + (t.estimate || DEFAULT_ESTIMATE);
  const cap = new Map<string, number>(); const capOf = (d: string) => { if (!cap.has(d)) cap.set(d, dayCapacity(s, d)); return cap.get(d)!; };

  cand.sort((a, b) => { const da = effectiveDue(s, a)!, db = effectiveDue(s, b)!; return da < db ? -1 : da > db ? 1 : RANK[a.priority] - RANK[b.priority] || (b.estimate || 0) - (a.estimate || 0) || (a.created < b.created ? -1 : a.created > b.created ? 1 : a.id < b.id ? -1 : 1); });
  const assign: Record<string, string> = {}, overflow: string[] = [];
  for (const t of cand) {
    const due = effectiveDue(s, t)!, est = t.estimate || DEFAULT_ESTIMATE, p = projectOf(s, t);
    if (due < today) {                                    // already past its deadline: do it as soon as possible
      const next = workDaysBetween(s, today, addDays(today, 14))[0] ?? today;
      assign[t.id] = next; load[next] = (load[next] ?? 0) + est; overflow.push(t.id); continue;
    }
    const startMin = [today, p?.start ?? today, addDays(due, -LEAD[t.priority])].reduce((a, b) => (a > b ? a : b));
    let days = workDaysBetween(s, startMin <= due ? startMin : due, due);
    if (!days.length) { const back = workDaysBetween(s, today, due).slice(-1)[0]; days = [back ?? today]; }  // no allowed work day before the deadline: start today
    const before = days.length > 1 ? days.slice(0, -1) : days, last = days[days.length - 1];
    const fits = (d: string) => capOf(d) > 0 && (load[d] ?? 0) + est <= capOf(d);
    const ratio = (d: string) => (capOf(d) ? (load[d] ?? 0) / capOf(d) : Infinity);
    const best = (pool: string[]) => pool.reduce((a, b) => (ratio(b) < ratio(a) ? b : a), pool[0]);
    let pick: string | null = null;
    const okBefore = before.filter(fits); if (okBefore.length) pick = best(okBefore);
    else if (fits(last)) pick = last;
    else { pick = best(days); overflow.push(t.id); }
    assign[t.id] = pick; load[pick] = (load[pick] ?? 0) + est;
  }
  return { assign, overflow };
}
/** Items whose planned day is after their deadline, or that could not be fitted at all. */
export const lateBy = (s: State, t: Task): number => { const d = effectiveDue(s, t); return d && t.date ? Math.max(0, diffDays(t.date, d)) : 0; };
