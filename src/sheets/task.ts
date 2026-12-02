import { addDays, dow, fmtDay, weekStart } from '../dates';
import { addTask, dropTask, findTask, startSession, stopSession, toggleTask, updateTask } from '../actions';
import { PRIORITY_LABEL } from '../engine/parse';
import { rangeChip, rangePicker } from '../ui/work';
import { activeOn, taskEnd, taskStart } from '../engine/window';
import { bestHours } from '../engine/analytics';
import { estimateRatio } from '../engine/planning';
import { conflicts, dayItems, fmtClock, fmtDur, freeSlots, fromMin, taskDur, toMin } from '../engine/schedule';
import { get, mutate } from '../store';
import { monthEnd } from '../dates';
import type { Priority, Task } from '../types';
import { activeProjects, chip, closeSheet, collect, esc, icon, input, now, num, popSheet, projColor, pushSheet, reg, render, sheetFrame, textarea, toast, ui, proj } from '../ui/core';
import { taskRow } from '../ui/tasks';

const ESTIMATES = [15, 30, 45, 60, 90, 120, 180, 240];
interface TD { title: string; projectId: string; priority: Priority; estimate: string; from: string; due: string; dueMonth: string; date: string; start: string; duration: string; notes: string; more: boolean; pick: boolean }

export const taskDraft = (o: Partial<TD> = {}): TD => ({ title: '', projectId: '', priority: 'should', estimate: '60', from: '', due: '', dueMonth: '', date: '', start: '', duration: '', notes: '', more: false, pick: false, ...o });
export const openTaskNew = (o: Partial<TD> = {}) => pushOrOpen({ kind: 'task', d: taskDraft(o) });
const pushOrOpen = (sh: any) => { if (ui.sheet && ui.sheet.kind !== 'quick') pushSheet(sh); else { ui.sheet = sh; ui.sheetStack = []; render(); } };
const draftOf = (t: Task): TD => taskDraft({ title: t.title, projectId: t.projectId ?? '', priority: t.priority, estimate: String(t.estimate || 60), from: t.from ?? '', due: t.due ?? '', dueMonth: t.dueMonth ?? '', date: t.date ?? '', start: t.start ?? '', duration: t.duration ? String(t.duration) : '', notes: t.notes ?? '', more: !!t.start });

function taskSheet(sh: { id?: string; d: TD }): string {
  const d = sh.d, t = sh.id ? findTask(sh.id) : undefined, s = get(), p = s.projects.find(x => x.id === d.projectId);
  const ratio = estimateRatio(s); const est = Number(d.estimate) || 0;
  const hint = ratio && est ? (ratio.ratio > 1.15 ? `You usually take ${ratio.ratio}× your estimates. Try ${fmtDur(Math.round((est * ratio.ratio) / 5) * 5)}.` : ratio.ratio < 0.85 ? `You usually finish faster (${ratio.ratio}×).` : `Your estimates are accurate (${ratio.ratio}×).`) : 'Estimates are usually too optimistic. Add a buffer.';
  const conf = d.date && d.start ? conflictsWith(sh.id, d) : '';
  const pinDay = d.date || now(), slot = d.more ? nextFree(pinDay, Number(d.duration) || Number(d.estimate) || 30, sh.id) : null;
  const bad = d.from && (d.due || d.dueMonth) && d.from > (d.due || monthEnd(d.dueMonth + '-01'));
  const body = `
  <label class="field">Task${input('title', d.title, 'What needs to get done?', 'maxlength="120" enterkeyhint="done"')}</label>
  <p class="field">Project</p><div class="chips">${chip('None', !d.projectId, 'data-a="t-proj" data-v=""')}${activeProjects().map(x => chip(x.title, d.projectId === x.id, `data-a="t-proj" data-v="${x.id}"`, projColor(x.color))).join('')}</div>
  <p class="field">Priority</p><div class="seg prio">${(['must', 'should', 'could'] as Priority[]).map(x => `<button type="button" class="${d.priority === x ? 'on ' + x : ''}" data-a="t-prio" data-v="${x}">${PRIORITY_LABEL[x]}</button>`).join('')}</div>
  <p class="field">When <span class="muted" style="font-weight:500">· ${esc(rangeChip(d, p))}</span></p>${rangePicker(d, p)}
  ${bad ? `<div class="note bad">${icon('warn', 14)} The start date is after the finish date.</div>` : ''}
  <p class="field">Time needed</p><div class="chips">${ESTIMATES.map(m => chip(fmtDur(m), Number(d.estimate) === m, `data-a="t-est" data-v="${m}"`)).join('')}</div><p class="hint">${hint}</p>
  <button type="button" class="link" data-a="t-more">${d.more ? 'Remove time block' : 'Pin to a day and time (Time blocks view)'}</button>
  ${d.more ? `<div class="two"><label class="field">Day<input type="date" data-field="date" value="${esc(d.date || pinDay)}"/></label><label class="field">Start time<input type="time" data-field="start" value="${esc(d.start)}" step="300"/></label></div>
  <label class="field">Duration (min)${input('duration', d.duration, `${d.estimate || 30}`, 'inputmode="numeric"')}</label>
  <div class="row wrap" style="margin-top:8px">${slot ? `<button type="button" class="btn small soft" data-a="t-slot" data-v="${slot}">${icon('clock', 16)} Next free slot: ${fmtClock(slot)}</button>` : ''}</div>` : ''}
  ${conf ? `<div class="note warn">${icon('warn', 14)} Overlaps with ${esc(conf)}. You can still save it.</div>` : ''}
  <label class="field">Notes${textarea('notes', d.notes, 'Links, details, definition of done')}</label>
  ${t ? `<button class="btn ghost block" data-a="t-drop" data-id="${t.id}">${icon('trash', 16)} Delete task</button>` : ''}`;
  const foot = t ? `<button class="btn soft" data-a="timer-pick" data-id="${t.id}">${icon('play', 16)} Focus</button><button class="btn" data-a="t-save">Save</button>` : `<button class="btn" data-a="t-save">Add task</button>`;
  return sheetFrame(t ? 'Edit task' : 'New task', body, foot, { right: '<button class="link" data-a="close">Cancel</button>' });
}
function conflictsWith(id: string | undefined, d: TD): string {
  const s = get(); const probe: Task = { id: id || '__new', title: d.title || 'This task', priority: 'should', estimate: Number(d.estimate) || 30, date: d.date, start: d.start, duration: Number(d.duration) || undefined, done: false, actual: 0, created: now() };
  const copy = { ...s, tasks: [...s.tasks.filter(x => x.id !== id), probe] };
  const items = dayItems(copy, d.date); const bad = conflicts(items);
  if (!bad.has('t|' + probe.id)) return '';
  const me = items.find(i => i.key === 't|' + probe.id)!;
  return items.filter(i => i.key !== me.key && i.start < me.end && me.start < i.end).map(i => i.title).join(', ') || 'another block';
}
function nextFree(date: string, dur: number, ignoreId?: string): string | null {
  const s = get(); const copy = { ...s, tasks: s.tasks.filter(t => t.id !== ignoreId) };
  const wake = toMin(s.settings.dayStart), end = toMin(s.settings.dayEnd);
  let from = wake; if (date === now()) { const d = new Date(); from = Math.max(wake, Math.ceil((d.getHours() * 60 + d.getMinutes()) / 15) * 15); }
  const g = freeSlots(dayItems(copy, date), from, end, dur).find(x => x.end - x.start >= dur);
  return g ? fromMin(Math.ceil(g.start / 15) * 15) : null;
}

function quickSheet(sh: { date: string; start: string }): string {
  const s = get(); const pool = activeOn(s, sh.date, now()).filter(t => !t.start && !t.done).slice(0, 6);
  return sheetFrame(`Add at ${fmtClock(sh.start)}`, `
    <p class="muted center">${fmtDay(sh.date)}</p>
    <button class="btn block" data-a="q-new">${icon('plus', 18)} New task here</button>
    <button class="btn soft block" data-a="q-routine">${icon('moon', 18)} Routine or focus block here</button>
    ${pool.length ? `<p class="sect">Or place an existing task</p><div class="card">${pool.map(t => `<button class="task" style="width:100%" data-a="q-place" data-id="${t.id}"><div class="tmain"><div class="ttl ell">${esc(t.title)}</div><div class="meta">${fmtDur(t.estimate || 30)}${proj(t.projectId) ? ' · ' + esc(proj(t.projectId)!.title) : ''}</div></div><span class="link">Place</span></button>`).join('')}</div>` : ''}`, '', { short: true });
}

// ---------- focus timer ----------
function timerPickSheet(id: string): string {
  const t = findTask(id); if (!t) return '';
  const rec = Math.min(90, Math.max(15, Math.round(taskDur(t) / 5) * 5));
  return sheetFrame('Start focus', `<h2>${esc(t.title)}</h2><p class="muted">One task, no switching. Pick a length. Planned: ${fmtDur(t.estimate || 30)}.</p>
    <div class="chips">${[25, 50, 90].map(m => chip(`${m} min`, false, `data-a="timer-go" data-id="${id}" data-v="${m}"`)).join('')}${chip(`Match estimate · ${rec} min`, false, `data-a="timer-go" data-id="${id}" data-v="${rec}"`)}</div>
    <label class="field">Custom minutes<input id="tcustom" type="number" inputmode="numeric" placeholder="e.g. 40"/></label><button class="btn block" data-a="timer-custom" data-id="${id}">Start</button>`, '', { short: true });
}
function finishSheet(sh: { taskId: string; minutes: number }): string {
  const t = findTask(sh.taskId); if (!t) return '';
  return sheetFrame('Session logged', `<div class="empty"><div class="big">${icon('clock', 30)}</div><h2>${sh.minutes} minutes on this task</h2><p>${esc(t.title)}<br>Planned ${fmtDur(t.estimate || 30)} · total ${fmtDur(t.actual)} spent so far.</p></div>
    <button class="btn block" data-a="fin-done" data-id="${t.id}">${icon('check', 18)} Mark task done</button><button class="btn ghost block" data-a="close">Not finished yet</button>`, '', { short: true });
}

export const taskSheets = { task: taskSheet, quick: quickSheet, timer: (sh: any) => timerPickSheet(sh.id), finish: finishSheet };

function saveDraft(id?: string): boolean {
  collect(); const sh = ui.sheet!, d: TD = sh.d;
  if (!d.title.trim()) { toast('Give the task a title'); return false; }
  const est = Number(d.estimate) || 60, dur = Number(d.duration) || undefined;
  const due = d.due || undefined, dueMonth = d.due ? undefined : d.dueMonth || undefined, from = d.from || now();
  const endKey = due ?? (dueMonth ? monthEnd(dueMonth + '-01') : null);
  if (endKey && from > endKey) { toast('The start date is after the finish date'); return false; }
  const pinned = d.more && d.start ? (d.date || now()) : undefined;
  const old = id ? findTask(id) : undefined, endChanged = !!old && (old.due !== due || old.dueMonth !== dueMonth);
  const patch: Partial<Task> = { title: d.title.trim(), projectId: d.projectId || undefined, priority: d.priority, estimate: est, from, due, dueMonth, date: pinned, start: d.more && d.start ? d.start : undefined, duration: d.more && d.start ? dur ?? est : undefined, notes: d.notes || undefined, ...(endChanged ? { rank: undefined } : {}) };
  if (id) updateTask(id, patch); else addTask({ title: patch.title!, ...patch });
  const warn = pinned && d.start ? conflictsWith(id, d) : '';
  toast(warn ? `Saved. Heads up: overlaps with ${warn}` : id ? 'Task updated' : 'Task added');
  return true;
}

reg({
  'task-toggle': el => toggleTask(el.dataset.id!),
  'task-edit': el => { const t = findTask(el.dataset.id!); if (!t) return; pushOrOpen({ kind: 'task', id: t.id, d: draftOf(t) }); },
  'task-new': el => openTaskNew({ date: el.dataset.date ?? '', projectId: el.dataset.project ?? '' }),
  't-proj': el => { collect(); const d = ui.sheet!.d; d.projectId = el.dataset.v!; render(); },
  't-prio': el => { collect(); ui.sheet!.d.priority = el.dataset.v; render(); },
  't-est': el => { collect(); ui.sheet!.d.estimate = el.dataset.v; render(); },
  't-more': () => { collect(); const d = ui.sheet!.d; d.more = !d.more; if (!d.more) { d.date = ''; d.start = ''; d.duration = ''; } render(); },
  't-slot': el => { collect(); ui.sheet!.d.start = el.dataset.v!; render(); },
  't-unsched': () => { collect(); ui.sheet!.d.start = ''; ui.sheet!.d.duration = ''; render(); },
  't-save': () => { const id = ui.sheet!.id; if (saveDraft(id)) { if (ui.sheetStack.length) popSheet(); else closeSheet(); } },
  't-drop': el => { dropTask(el.dataset.id!); if (ui.sheetStack.length) popSheet(); else closeSheet(); },
  'q-new': () => { const q = ui.sheet!; ui.sheet = { kind: 'task', d: taskDraft({ date: q.date, start: q.start, more: true, from: q.date, due: q.date }) }; render(); },
  'q-routine': () => { const q = ui.sheet!; ui.sheet = { kind: 'routine-edit', d: { label: '', kind: 'focus', start: q.start, duration: '60', days: [dow(q.date)], date: '' } }; render(); },
  'q-place': el => { const q = ui.sheet!; updateTask(el.dataset.id!, { date: q.date, start: q.start, duration: findTask(el.dataset.id!)!.estimate || 30 }); closeSheet(); toast(`Placed at ${fmtClock(q.start)}`); },
  'timer-pick': el => { pushSheet({ kind: 'timer', id: el.dataset.id! }); },
  'timer-go': el => { startSession(el.dataset.id!, Number(el.dataset.v)); closeSheet(); toast('Focus started. One task only.'); },
  'timer-custom': el => { const v = Number((document.getElementById('tcustom') as HTMLInputElement).value); if (!(v > 0)) return toast('Enter minutes'); startSession(el.dataset.id!, Math.min(480, v)); closeSheet(); toast('Focus started. One task only.'); },
  'timer-stop': () => { const r = stopSession(); if (r) { ui.sheet = { kind: 'finish', taskId: r.taskId, minutes: r.minutes }; ui.sheetStack = []; render(); } },
  'timer-cancel': () => { if (confirm('Discard this session without logging the time?')) { stopSession(true); render(); } },
  'fin-done': el => { toggleTask(el.dataset.id!); closeSheet(); },
});
export { bestHours, num, taskRow };
