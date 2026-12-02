import { addDays, dow } from '../dates';
import type { Habit, State } from '../types';
import { dayProgress, isScheduled } from './streaks';
import { taskWeight } from './projects';
import { dayCommitments } from './window';
import { today as realToday } from '../dates';

/** 0..1 score for a day across planned tasks (effort-weighted) and scheduled habits (15 min each); null if nothing was planned. */
export function dayScore(s: State, date: string, today = realToday()): number | null {
  let tot = 0, got = 0;
  for (const c of dayCommitments(s, date, today)) { const w = taskWeight(c.task); tot += w; if (c.done) got += w; }
  for (const g of s.goals) {
    if (g.type !== 'habit' || g.archived || date < g.created) continue;
    if (g.schedule.kind === 'weekly') { if (dayProgress(s, g, date) > 0) { tot += 15; got += 15 * dayProgress(s, g, date); } continue; }
    if (isScheduled(g as Habit, date)) { tot += 15; got += 15 * dayProgress(s, g as Habit, date); }
  }
  return tot ? got / tot : null;
}

const keyOfMs = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const sessionDate = keyOfMs;

/** Hours of day when you finish the most work and report the most energy. */
export function bestHours(s: State): { hour: number; done: number[]; energy: (number | null)[] } {
  const done = Array(24).fill(0); const eSum = Array(24).fill(0), eN = Array(24).fill(0);
  for (const t of s.tasks) if (t.done && t.doneHour != null) done[t.doneHour] += taskWeight(t);
  for (const e of s.energy) { eSum[e.hour] += e.level; eN[e.hour]++; }
  const energy = eSum.map((v, i) => (eN[i] >= 2 ? v / eN[i] : null));
  const score = done.map((d, i) => d / Math.max(1, Math.max(...done)) + (energy[i] != null ? (energy[i]! - 3) / 4 : 0));
  const total = done.reduce((a, b) => a + b, 0) + eN.reduce((a, b) => a + b, 0);
  const max = Math.max(...score);
  return { hour: total >= 6 && max > 0 ? score.indexOf(max) : -1, done, energy };
}
export function bestWeekdayTasks(s: State, today: string): number | null {
  const n = Array(7).fill(0); let tot = 0;
  for (const t of s.tasks) if (t.done && t.doneDate && t.doneDate >= addDays(today, -56)) { n[dow(t.doneDate)] += taskWeight(t); tot += taskWeight(t); }
  return tot >= 240 ? n.indexOf(Math.max(...n)) : null;
}
/** Minutes of finished work per life area over the last N days (tasks via their project, habits at 15 min per check-in). */
export function balanceByArea(s: State, today: string, days = 30): Record<string, number> {
  const from = addDays(today, -(days - 1)); const out: Record<string, number> = {};
  const area = (id?: string) => s.projects.find(p => p.id === id)?.area ?? 'Personal';
  for (const t of s.tasks) if (t.done && t.doneDate && t.doneDate >= from && t.doneDate <= today) out[area(t.projectId)] = (out[area(t.projectId)] || 0) + (t.actual || t.estimate || 30);
  for (const k of Object.keys(s.checkins)) {
    const [id, d] = k.split('|'); if (d < from || d > today) continue;
    const g = s.goals.find(x => x.id === id); if (g) out[g.area || 'Personal'] = (out[g.area || 'Personal'] || 0) + 15;
  }
  return out;
}
export function focusByProject(s: State, today: string, days = 30): { id: string; title: string; min: number }[] {
  const from = addDays(today, -(days - 1)); const m: Record<string, number> = {};
  for (const x of s.sessions) { const d = keyOfMs(x.start); if (d < from || d > today) continue; const t = s.tasks.find(y => y.id === x.taskId); const id = t?.projectId ?? ''; m[id] = (m[id] || 0) + x.minutes; }
  return Object.entries(m).map(([id, min]) => ({ id, title: s.projects.find(p => p.id === id)?.title ?? 'No project', min })).sort((a, b) => b.min - a.min);
}
