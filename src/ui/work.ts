import { addDays, addMonths, dow, fmtDay, fmtMonth, fmtShort, monthEnd, monthOf, monthStart } from '../dates';
import { effectiveDue, taskMonth } from '../engine/autoplan';
import { progressOf } from '../engine/projects';
import { fmtDur } from '../engine/schedule';
import { get } from '../store';
import type { Project, State, Task } from '../types';
import { CH, chip, collect, esc, H, icon, now, pct, prioFlag, proj, projColor, reg, regChange, render, ui } from './core';

const RANK = { must: 0, should: 1, could: 2 } as const;

/** "Due Dec 15", "By Jan 2027", or the project deadline when the item has no date of its own. */
export function dueText(s: State, t: Task): string {
  if (t.due) return `Due ${fmtShort(t.due)}`;
  if (t.dueMonth) return `By ${fmtMonth(t.dueMonth + '-01')}`;
  const d = effectiveDue(s, t); return d ? `Due ${fmtShort(d)}` : '';
}
export const planText = (t: Task) => (t.date ? `Planned ${fmtDay(t.date)}` : '');

/** A work item inside a project: checkbox, title, priority, deadline and the day the planner chose. */
export function workRow(t: Task): string {
  const s = get(), plan = planText(t);
  return `<div class="task work ${t.done ? 'done' : ''}">
    <button class="tbtn" data-a="task-toggle" data-id="${t.id}" aria-label="${t.done ? 'Undo' : 'Mark done'}: ${esc(t.title)}"><span class="check ${t.done ? 'on' : ''}">${t.done ? icon('check', 15) : ''}</span></button>
    <button class="tmain" data-a="task-edit" data-id="${t.id}"><div class="ttl">${esc(t.title)}</div>
      <div class="meta">${prioFlag(t.priority)}<span>${esc(dueText(s, t))}</span>${t.done ? '' : plan ? `<span class="plan">${icon('calendar', 12)}${esc(plan)}${t.locked || (t.date && !t.auto) ? ' · set by you' : ''}</span>` : '<span class="plan">Not planned yet</span>'}${t.overflow && !t.done ? '<span class="tag bad">Won\'t fit</span>' : ''}</div></button>
    ${t.done ? '' : `<button class="iconbtn" data-a="timer-pick" data-id="${t.id}" aria-label="Start focus session: ${esc(t.title)}">${icon('play', 20)}</button>`}
  </div>`;
}

export interface MonthGroup { month: string; tasks: Task[]; done: number; progress: number }
/** Group a project's work by the month it must be finished in, oldest month first. */
export function monthGroups(s: State, ts: Task[]): MonthGroup[] {
  const by = new Map<string, Task[]>();
  for (const t of ts) { const m = taskMonth(s, t) ?? monthOf(now()); if (!by.has(m)) by.set(m, []); by.get(m)!.push(t); }
  return [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, tasks]) => {
    tasks.sort((a, b) => Number(a.done) - Number(b.done) || ((effectiveDue(s, a) ?? '9') < (effectiveDue(s, b) ?? '9') ? -1 : (effectiveDue(s, a) ?? '9') > (effectiveDue(s, b) ?? '9') ? 1 : RANK[a.priority] - RANK[b.priority]));
    return { month, tasks, done: tasks.filter(t => t.done).length, progress: progressOf(tasks) ?? 0 };
  });
}
export const monthHeader = (g: MonthGroup) => `<div class="mhead"><b>${esc(fmtMonth(g.month + '-01'))}</b><span class="muted small">${g.done} of ${g.tasks.length} done · ${pct(g.progress)}</span></div><div class="bar" style="margin:4px 0 6px"><i style="width:${Math.round(g.progress * 100)}%"></i></div>`;

// ---------- "complete by" picker, shared by the add bar and the task sheet ----------
export const dateKey = (k: string, today = now()): string => k === 'today' ? today : k === 'tomorrow' ? addDays(today, 1) : k === 'week' ? addDays(today, 6 - ((dow(today) + 6) % 7)) : k === 'eom' ? monthEnd(today) : '';
/** Text for the date chip: what the item is due. */
export function dueChip(d: { due?: string; dueMonth?: string }, p?: Project): string {
  if (d.due) return `Due ${fmtShort(d.due)}`;
  if (d.dueMonth) return `By ${fmtMonth(d.dueMonth + '-01')}`;
  return p ? `Due ${fmtShort(p.deadline)} (project end)` : 'No date';
}
export function duePicker(d: { due?: string; dueMonth?: string }, p?: Project): string {
  const t = now(), none = !d.due && !d.dueMonth, last = p ? monthOf(p.deadline) : '';
  const months: string[] = []; for (let i = 0; i < 12; i++) { const m = monthOf(addMonths(monthStart(t), i)); months.push(m); if (last && m >= last) break; }
  const q: [string, string][] = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['eom', 'End of month']];
  return `<div class="chips">${chip(p ? 'Project end' : 'No date', none, 'data-a="due-set" data-v="none"')}${q.map(([k, l]) => chip(l, !!d.due && d.due === dateKey(k), `data-a="due-set" data-v="${k}"`)).join('')}</div>
    <p class="hint" style="margin:6px 2px 2px">Or finish it by the end of a month:</p>
    <div class="chips">${months.slice(0, 8).map(m => chip(fmtMonth(m + '-01').replace(/ \d{4}$/, '') + (m.slice(0, 4) !== t.slice(0, 4) ? ' ' + m.slice(2, 4) : ''), d.dueMonth === m && !d.due, `data-a="due-month" data-v="${m}"`)).join('')}</div>
    <label class="field">Or pick an exact date<input type="date" data-field="due" data-change="due-input" value="${esc(d.due ?? '')}" min="${t}"/></label>`;
}
reg({
  'due-set': el => { const d = ui.sheet!.d; d.due = dateKey(el.dataset.v!); d.dueMonth = ''; if (d.pick !== undefined && el.dataset.v) d.pick = false; render(); },
  'due-month': el => { const d = ui.sheet!.d; d.dueMonth = el.dataset.v!; d.due = ''; if (d.pick !== undefined) d.pick = false; render(); },
});
regChange({ 'due-input': () => { collect(); const d = ui.sheet!.d; if (d.due) { d.dueMonth = ''; if (d.pick !== undefined) d.pick = false; } render(); } });
export { H, CH, proj, projColor, fmtDur };
