import { today } from './dates';
import { autoFit, taskDur } from './engine/schedule';
import { bestHours } from './engine/analytics';
import { projectProgress } from './engine/projects';
import { get, mutate, uid } from './store';
import type { Priority, Task } from './types';
import { pct, toast } from './ui/core';

export const findTask = (id: string) => get().tasks.find(t => t.id === id);

export function newTask(p: Partial<Task> & { title: string }): Task {
  return { id: uid(), priority: 'should', estimate: 30, done: false, actual: 0, created: today(), ...p };
}
export function addTask(p: Partial<Task> & { title: string }): Task {
  const t = newTask(p); mutate(s => { s.tasks.push(t); }); return t;
}
export function updateTask(id: string, patch: Partial<Task>) {
  mutate(s => { const t = s.tasks.find(x => x.id === id); if (t) Object.assign(t, patch); });
}
export function toggleTask(id: string) {
  const t = findTask(id); if (!t) return;
  const before = t.projectId ? projectProgress(get(), get().projects.find(p => p.id === t.projectId)!) : null;
  if (t.done) { mutate(() => { t.done = false; delete t.doneDate; delete t.doneHour; }); return; }
  mutate(() => { t.done = true; t.doneDate = today(); t.doneHour = new Date().getHours(); });
  try { navigator.vibrate?.(12); } catch { /* unsupported on iOS */ }
  const p = get().projects.find(x => x.id === t.projectId);
  if (p) { const after = projectProgress(get(), p); toast(`Done ✓ ${p.title}: ${pct(before ?? 0)} → ${pct(after ?? 0)}`); } else toast('Done ✓ Nice work.');
}
export function dropTask(id: string) { updateTask(id, { dropped: true }); toast('Task removed'); }
export function setTop(date: string, ids: string[]) { mutate(s => { s.dayPlans[date] = { top: ids.slice(0, 3) }; }); }
export function logEnergy(level: number) {
  const d = today(), h = new Date().getHours();
  mutate(s => { s.energy = s.energy.filter(e => !(e.date === d && e.hour === h)); s.energy.push({ date: d, hour: h, level }); });
}
export function runAutoFit(date: string): { placed: number; unplaced: number } {
  const best = bestHours(get()).hour;
  const r = autoFit(get(), date, { bestHour: best >= 0 ? best : null });
  mutate(s => { for (const p of r.placed) { const t = s.tasks.find(x => x.id === p.id); if (t) { t.start = p.start; t.duration = p.duration; } } });
  return { placed: r.placed.length, unplaced: r.unplaced.length };
}
export function startSession(taskId: string, minutes: number) {
  mutate(s => { s.active = { taskId, start: Date.now(), target: minutes }; });
}
/** Ends the focus session, logs the minutes against the task and returns them. */
export function stopSession(discard = false): { taskId: string; minutes: number } | null {
  const a = get().active; if (!a) return null;
  const minutes = Math.max(1, Math.round((Date.now() - a.start) / 60000));
  mutate(s => {
    s.active = null;
    if (discard) return;
    s.sessions.push({ id: uid(), taskId: a.taskId, start: a.start, end: Date.now(), minutes });
    const t = s.tasks.find(x => x.id === a.taskId); if (t) t.actual += minutes;
  });
  return discard ? null : { taskId: a.taskId, minutes };
}
export const duration = (t: Task) => taskDur(t);
export const PRIORITIES: { v: Priority; l: string }[] = [{ v: 'must', l: 'Must' }, { v: 'should', l: 'Should' }, { v: 'could', l: 'Could' }];
