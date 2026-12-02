import { addDays, addMonths, dow, fmtMonth, fmtShort, monthEnd, monthOf, monthStart } from '../dates';
import { byUrgency, deadlineLabel, rangeText, taskMonth } from '../engine/window';
import { progressOf } from '../engine/projects';
import { get } from '../store';
import type { Project, State, Task } from '../types';
import { chip, collect, esc, icon, now, pct, prioFlag, reg, regChange, render, ui } from './core';

/** "Finish by Fri, Dec 18 · 3 days left", coloured by urgency. */
export const labelHtml = (s: State, t: Task, today = now()) => { const l = deadlineLabel(s, t, today); return `<span class="dl ${l.tone}">${esc(l.by)} · ${esc(l.left)}</span>`; };

/** A work item inside a project: checkbox, title, priority, start → end and days left. */
export function workRow(t: Task): string {
  const s = get();
  return `<div class="task work ${t.done ? 'done' : ''}">
    <button class="tbtn" data-a="task-toggle" data-id="${t.id}" aria-label="${t.done ? 'Undo' : 'Mark done'}: ${esc(t.title)}"><span class="check ${t.done ? 'on' : ''}">${t.done ? icon('check', 15) : ''}</span></button>
    <button class="tmain" data-a="task-edit" data-id="${t.id}"><div class="ttl">${esc(t.title)}</div>
      <div class="meta">${prioFlag(t.priority)}<span class="range">${icon('calendar', 12)}${esc(rangeText(s, t))}</span>${t.done ? `<span>Done ${t.doneDate ? fmtShort(t.doneDate) : ''}</span>` : labelHtml(s, t).replace(/Finish by [^·]*· /, '').replace('Finish today · ', '')}</div></button>
    ${t.done ? '' : `<button class="iconbtn" data-a="timer-pick" data-id="${t.id}" aria-label="Start focus session: ${esc(t.title)}">${icon('play', 20)}</button>`}
  </div>`;
}

export interface MonthGroup { month: string; tasks: Task[]; done: number; progress: number }
/** Group a project's work by the month it must be finished in, oldest month first. */
export function monthGroups(s: State, ts: Task[]): MonthGroup[] {
  const by = new Map<string, Task[]>();
  for (const t of ts) { const m = taskMonth(s, t); if (!by.has(m)) by.set(m, []); by.get(m)!.push(t); }
  return [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, tasks]) => {
    tasks.sort((a, b) => Number(a.done) - Number(b.done) || byUrgency(s)(a, b));
    return { month, tasks, done: tasks.filter(t => t.done).length, progress: progressOf(tasks) ?? 0 };
  });
}
export const monthHeader = (g: MonthGroup) => `<div class="mhead"><b>${esc(fmtMonth(g.month + '-01'))}</b><span class="muted small">${g.done} of ${g.tasks.length} done · ${pct(g.progress)}</span></div><div class="bar" style="margin:4px 0 6px"><i style="width:${Math.round(g.progress * 100)}%"></i></div>`;

// ---------- Start and Finish-by pickers, shared by the add bar and the task sheet ----------
export interface RangeDraft { from?: string; due?: string; dueMonth?: string; pick?: boolean }
const endKey = (k: string, today = now()): string => k === 'today' ? today : k === 'tomorrow' ? addDays(today, 1) : k === 'week' ? addDays(today, 6 - ((dow(today) + 6) % 7)) : k === 'eom' ? monthEnd(today) : '';
const startKey = (k: string, today = now()): string => k === 'today' ? today : k === 'tomorrow' ? addDays(today, 1) : k === 'monday' ? addDays(today, 7 - ((dow(today) + 6) % 7)) : '';
/** Text on the add bar chip: "Today → Dec 15". */
export function rangeChip(d: RangeDraft, p?: Project, today = now()): string {
  const a = !d.from || d.from === today ? 'Today' : d.from === addDays(today, 1) ? 'Tomorrow' : fmtShort(d.from);
  const b = d.due ? fmtShort(d.due) : d.dueMonth ? 'end of ' + fmtMonth(d.dueMonth + '-01').split(' ')[0] : p ? `${fmtShort(p.deadline)} (project end)` : 'no end date';
  return `${a} → ${b}`;
}
export function rangePicker(d: RangeDraft, p?: Project): string {
  const t = now(), cur = d.from || t, last = p ? monthOf(p.deadline) : '';
  const months: string[] = []; for (let i = 0; i < 12; i++) { const m = monthOf(addMonths(monthStart(t), i)); months.push(m); if (last && m >= last) break; }
  const sq: [string, string][] = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['monday', 'Next Monday']];
  const eq: [string, string][] = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['eom', 'End of month']];
  const noEnd = !d.due && !d.dueMonth;
  return `<p class="field" style="margin-top:4px">Start</p>
    <div class="chips">${sq.map(([k, l]) => chip(l, cur === startKey(k), `data-a="from-set" data-v="${k}"`)).join('')}</div>
    <label class="field" style="margin-top:2px">Or pick a start date<input type="date" data-field="from" data-change="from-input" value="${esc(d.from ?? '')}"/></label>
    <p class="field">Finish by</p>
    <div class="chips">${chip(p ? 'Project end' : 'Same day', noEnd, 'data-a="due-set" data-v="none"')}${eq.map(([k, l]) => chip(l, !!d.due && d.due === endKey(k), `data-a="due-set" data-v="${k}"`)).join('')}</div>
    <p class="hint" style="margin:6px 2px 2px">Or by the end of a month:</p>
    <div class="chips">${months.slice(0, 8).map(m => chip(fmtMonth(m + '-01').replace(/ \d{4}$/, '') + (m.slice(0, 4) !== t.slice(0, 4) ? ' ' + m.slice(2, 4) : ''), d.dueMonth === m && !d.due, `data-a="due-month" data-v="${m}"`)).join('')}</div>
    <label class="field">Or pick an exact finish date<input type="date" data-field="due" data-change="due-input" value="${esc(d.due ?? '')}" min="${cur}"/></label>`;
}
reg({
  'from-set': el => { const d = ui.sheet!.d; d.from = startKey(el.dataset.v!); render(); },
  'due-set': el => { const d = ui.sheet!.d; d.due = endKey(el.dataset.v!); d.dueMonth = ''; render(); },
  'due-month': el => { const d = ui.sheet!.d; d.dueMonth = el.dataset.v!; d.due = ''; render(); },
});
regChange({
  'from-input': () => { collect(); render(); },
  'due-input': () => { collect(); const d = ui.sheet!.d; if (d.due) d.dueMonth = ''; render(); },
});
export { get };
