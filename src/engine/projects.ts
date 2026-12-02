import { addDays, diffDays, monthEnd, weekStart } from '../dates';
import type { MonthGoal, Project, State, Task } from '../types';

export const taskWeight = (t: Task) => Math.max(5, t.estimate || 30);
const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
export const projectTasks = (s: State, id: string) => s.tasks.filter(t => t.projectId === id && !t.dropped);

/** Effort-weighted completion (0..1) or null when there is nothing planned yet. */
export function progressOf(ts: Task[]): number | null {
  const tot = ts.reduce((n, t) => n + taskWeight(t), 0);
  return tot ? ts.filter(t => t.done).reduce((n, t) => n + taskWeight(t), 0) / tot : null;
}
export const projectProgress = (s: State, p: Project) => progressOf(projectTasks(s, p.id));
export const goalProgress = (s: State, g: MonthGoal) => progressOf(s.tasks.filter(t => t.goalId === g.id && !t.dropped));
export const goalsOf = (s: State, pid: string, month?: string) => s.monthGoals.filter(g => g.projectId === pid && (!month || g.month === month));

export function expectedProgress(p: Project, today: string): number {
  const total = Math.max(1, diffDays(p.deadline, p.start));
  return clamp(diffDays(today, p.start) / total);
}

export type Status = 'complete' | 'on_track' | 'at_risk' | 'behind' | 'not_started' | 'paused';
export interface Health {
  score: number; status: Status; label: string; progress: number; expected: number; daysLeft: number;
  tasksTotal: number; tasksDone: number;
  parts: { pace: number; consistency: number; accuracy: number; momentum: number };
  neutral: { consistency: boolean; accuracy: boolean; momentum: boolean };
}
export const STATUS_LABEL: Record<Status, string> = { complete: 'Complete', on_track: 'On track', at_risk: 'At risk', behind: 'Behind', not_started: 'Not started', paused: 'Paused' };

/** 0-100 success score: 40% pace, 25% consistency, 20% plan accuracy, 15% momentum. Missing data counts as neutral (70). */
export function health(s: State, p: Project, today: string): Health {
  const ts = projectTasks(s, p.id), progress = progressOf(ts) ?? 0, expected = expectedProgress(p, today);
  const age = diffDays(today, p.start), daysLeft = diffDays(p.deadline, today);
  const doneTs = ts.filter(t => t.done && t.doneDate);
  const expAdj = Math.max(0, expected - 0.05);
  const pace = (expAdj <= 0 ? 1 : clamp(progress / expAdj)) * 100;

  let consistency = 70, cNeutral = true;
  if (age >= 7) {
    cNeutral = false; let weeks = 0, hit = 0;
    for (let w = weekStart(addDays(today, -27)); w <= weekStart(today); w = addDays(w, 7)) {
      if (addDays(w, 6) < p.start) continue;
      const did = doneTs.some(t => t.doneDate! >= w && t.doneDate! <= addDays(w, 6));
      if (w === weekStart(today) && !did) continue;     // this week is still open
      weeks++; if (did) hit++;
    }
    consistency = weeks ? (hit / weeks) * 100 : 70;
  }
  // plan accuracy = deadlines kept (falls back to the planned day for tasks without a deadline)
  const keyDate = (t: Task) => t.due ?? (t.dueMonth ? monthEnd(t.dueMonth + '-01') : t.date);
  const past = ts.filter(t => { const k = keyDate(t); return k && k < today; });
  let accuracy = 70, aNeutral = true;
  if (past.length) { aNeutral = false; accuracy = (past.filter(t => t.done && (t.doneDate ?? '9999') <= keyDate(t)!).length / past.length) * 100; }

  const sum = (from: string, to: string) => doneTs.filter(t => t.doneDate! >= from && t.doneDate! <= to).reduce((n, t) => n + taskWeight(t), 0);
  const last = sum(addDays(today, -6), today), prev = sum(addDays(today, -13), addDays(today, -7));
  let momentum: number, mNeutral = false;
  if (prev === 0) { if (last > 0) momentum = 100; else { momentum = age < 14 ? 70 : 40; mNeutral = age < 14; } } else momentum = clamp(last / prev) * 100;

  const score = Math.round(0.4 * pace + 0.25 * consistency + 0.2 * accuracy + 0.15 * momentum);
  let status: Status;
  if (p.status === 'done' || (ts.length && progress >= 1)) status = 'complete';
  else if (p.status === 'paused') status = 'paused';
  else if (!ts.length) status = 'not_started';
  else if (daysLeft < 0) status = 'behind';
  else status = score >= 75 ? 'on_track' : score >= 50 ? 'at_risk' : 'behind';
  return {
    score, status, label: STATUS_LABEL[status], progress, expected, daysLeft, tasksTotal: ts.length, tasksDone: ts.filter(t => t.done).length,
    parts: { pace: Math.round(pace), consistency: Math.round(consistency), accuracy: Math.round(accuracy), momentum: Math.round(momentum) },
    neutral: { consistency: cNeutral, accuracy: aNeutral, momentum: mNeutral },
  };
}
