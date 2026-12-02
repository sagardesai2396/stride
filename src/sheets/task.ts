import { addDays, dow, fmtDay, weekStart } from '../dates';
import { addTask, dropTask, findTask, planTasks, setTop, startSession, stopSession, toggleTask, updateTask } from '../actions';
import { effectiveDue } from '../engine/autoplan';
import { PRIORITY_LABEL } from '../engine/parse';
import { duePicker, dueChip } from '../ui/work';
import { bestHours } from '../engine/analytics';
import { backlog, estimateRatio, rollovers, tasksOn } from '../engine/planning';
import { conflicts, dayItems, fmtClock, fmtDur, freeSlots, fromMin, taskDur, toMin } from '../engine/schedule';
import { get, mutate } from '../store';
import type { Priority, Task } from '../types';
import { activeProjects, chip, closeSheet, collect, esc, icon, input, now, num, popSheet, projColor, pushSheet, reg, render, sheetFrame, textarea, toast, ui, proj } from '../ui/core';
import { taskRow } from '../ui/tasks';

const ESTIMATES = [15, 30, 45, 60, 90, 120, 180, 240];
interface TD { title: string; projectId: string; priority: Priority; estimate: string; due: string; dueMonth: string; date: string; start: string; duration: string; notes: string; more: boolean; origDate: string }

export const taskDraft = (o: Partial<TD> = {}): TD => ({ title: '', projectId: '', priority: 'should', estimate: '60', due: '', dueMonth: '', date: '', start: '', duration: '', notes: '', more: false, origDate: '', ...o });
export const openTaskNew = (o: Partial<TD> = {}) => pushOrOpen({ kind: 'task', d: taskDraft(o) });
const pushOrOpen = (sh: any) => { if (ui.sheet && ui.sheet.kind !== 'quick') pushSheet(sh); else { ui.sheet = sh; ui.sheetStack = []; render(); } };
const draftOf = (t: Task): TD => taskDraft({ title: t.title, projectId: t.projectId ?? '', priority: t.priority, estimate: String(t.estimate || 60), due: t.due ?? '', dueMonth: t.dueMonth ?? '', date: t.date ?? '', start: t.start ?? '', duration: t.duration ? String(t.duration) : '', notes: t.notes ?? '', more: !!t.start, origDate: t.date ?? '' });

function taskSheet(sh: { id?: string; d: TD }): string {
  const d = sh.d, t = sh.id ? findTask(sh.id) : undefined, s = get(), p = s.projects.find(x => x.id === d.projectId);
  const ratio = estimateRatio(s); const est = Number(d.estimate) || 0;
  const hint = ratio && est ? (ratio.ratio > 1.15 ? `You usually take ${ratio.ratio}× your estimates. Try ${fmtDur(Math.round((est * ratio.ratio) / 5) * 5)}.` : ratio.ratio < 0.85 ? `You usually finish faster (${ratio.ratio}×).` : `Your estimates are accurate (${ratio.ratio}×).`) : 'Estimates are usually too optimistic. Add a buffer.';
  const conf = d.date && d.start ? conflictsWith(sh.id, d) : '';
  const slot = d.date ? nextFree(d.date, Number(d.duration) || Number(d.estimate) || 30, sh.id) : null;
  const hasDeadline = !!(d.due || d.dueMonth || p);
  const planned = d.date ? `${fmtDay(d.date)}${t?.auto && d.date === d.origDate ? ' · chosen by Stride' : ' · set by you'}` : hasDeadline ? 'Stride will choose the day' : 'No day yet';
  const body = `
  <label class="field">Task${input('title', d.title, 'What needs to get done?', 'maxlength="120" enterkeyhint="done"')}</label>
  <p class="field">Project</p><div class="chips">${chip('None', !d.projectId, 'data-a="t-proj" data-v=""')}${activeProjects().map(x => chip(x.title, d.projectId === x.id, `data-a="t-proj" data-v="${x.id}"`, projColor(x.color))).join('')}</div>
  <p class="field">Priority</p><div class="seg prio">${(['must', 'should', 'could'] as Priority[]).map(x => `<button type="button" class="${d.priority === x ? 'on ' + x : ''}" data-a="t-prio" data-v="${x}">${PRIORITY_LABEL[x]}</button>`).join('')}</div>
  <p class="field">Complete by <span class="muted" style="font-weight:500">· ${esc(dueChip(d, p))}</span></p>${duePicker(d, p)}
  <p class="field">Time needed</p><div class="chips">${ESTIMATES.map(m => chip(fmtDur(m), Number(d.estimate) === m, `data-a="t-est" data-v="${m}"`)).join('')}</div><p class="hint">${hint}</p>
  <div class="group" style="margin-top:14px"><div class="grow-row"><span><b style="font-weight:650">Planned day</b><br><small class="muted">${esc(planned)}</small></span></div>
    <div class="grow-row"><label class="grow" style="display:block">Pick a day yourself<input type="date" data-field="date" value="${esc(d.date)}"/></label></div>
    ${d.date ? `<div class="grow-row"><button type="button" class="link" data-a="t-autoday">${icon('wand', 14)} Let Stride choose the day</button></div>` : ''}</div>
  <button type="button" class="link" data-a="t-more">${d.more ? 'Hide time block' : 'Add a time block (start time)'}</button>
  ${d.more ? `<div class="two"><label class="field">Start time<input type="time" data-field="start" value="${esc(d.start)}" step="300"/></label><label class="field">Duration (min)${input('duration', d.duration, `${d.estimate || 30}`, 'inputmode="numeric"')}</label></div>
  <div class="row wrap" style="margin-top:8px">${slot ? `<button type="button" class="btn small soft" data-a="t-slot" data-v="${slot}">${icon('clock', 16)} Next free slot: ${fmtClock(slot)}</button>` : ''}${d.start ? '<button type="button" class="btn small ghost" data-a="t-unsched">Remove time</button>' : ''}</div>` : ''}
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
  const s = get(); const pool = [...tasksOn(s, sh.date).filter(t => !t.start && !t.done), ...backlog(s).filter(t => !t.date)].slice(0, 6);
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

// ---------- top 3 + rollover ----------
function topSheet(sh: { date: string; pick: string[] }): string {
  const s = get(); const ids = new Set<string>(); const list: Task[] = [];
  for (const t of [...tasksOn(s, sh.date), ...rollovers(s, now()), ...backlog(s)]) if (!t.done && !ids.has(t.id)) { ids.add(t.id); list.push(t); }
  return sheetFrame('Your top 3', `<p class="muted">Pick up to three things that would make today a win. Do these first.</p>
    ${list.length ? `<div class="card">${list.slice(0, 30).map(t => `<button class="task" style="width:100%" data-a="top-pick" data-id="${t.id}"><span class="check sq ${sh.pick.includes(t.id) ? 'on' : ''}">${sh.pick.includes(t.id) ? icon('check', 15) : ''}</span><div class="tmain"><div class="ttl ell">${esc(t.title)}</div><div class="meta">${t.date ? fmtDay(t.date) : 'No date'} · ${fmtDur(t.estimate || 30)}${proj(t.projectId) ? ' · ' + esc(proj(t.projectId)!.title) : ''}</div></div></button>`).join('')}</div>` : '<p class="muted center">No open tasks. Add a task first.</p>'}`,
    `<button class="btn" data-a="top-save">Save (${sh.pick.length}/3)</button>`);
}
function rolloverSheet(): string {
  const rs = rollovers(get(), now());
  return sheetFrame('Unfinished tasks', `<p class="muted">These were planned for earlier days. Decide for each: do it today, pick a new day, or let it go. Unfinished tasks nag at the mind, so close the loop.</p>
    ${rs.length ? rs.map(t => `<div class="card"><div class="ttl">${esc(t.title)}</div><div class="meta"><span>Planned ${fmtDay(t.date!)}</span><span>${fmtDur(t.estimate || 30)}</span>${proj(t.projectId) ? `<span>${esc(proj(t.projectId)!.title)}</span>` : ''}</div>
      <div class="row wrap" style="margin-top:10px"><button class="btn small" data-a="ro-today" data-id="${t.id}">Move to today</button><button class="btn small soft" data-a="ro-tomorrow" data-id="${t.id}">Tomorrow</button><button class="btn small ghost" data-a="ro-edit" data-id="${t.id}">Pick day</button><button class="btn small danger" data-a="ro-drop" data-id="${t.id}">Drop</button></div></div>`).join('') : '<div class="empty"><div class="big">' + icon('check', 30) + '</div><h2>All clear</h2><p>Nothing left over.</p></div>'}
    ${rs.length > 1 ? '<button class="btn block" data-a="ro-all">Move everything to today</button>' : ''}`);
}

export const taskSheets = { task: taskSheet, quick: quickSheet, timer: (sh: any) => timerPickSheet(sh.id), finish: finishSheet, top: topSheet, rollover: rolloverSheet };

function saveDraft(id?: string): boolean {
  collect(); const sh = ui.sheet!, d: TD = sh.d;
  if (!d.title.trim()) { toast('Give the task a title'); return false; }
  const est = Number(d.estimate) || 60, dur = Number(d.duration) || undefined, old = id ? findTask(id) : undefined;
  const due = d.due || undefined, dueMonth = d.due ? undefined : d.dueMonth || undefined;
  let date = d.date || undefined; if (d.start && !date) date = now();
  const patch: Partial<Task> = { title: d.title.trim(), projectId: d.projectId || undefined, priority: d.priority, estimate: est, due, dueMonth, date, start: d.start || undefined, duration: d.start ? dur ?? est : undefined, notes: d.notes || undefined, weekOf: undefined };
  const hasDeadline = !!(due || dueMonth || (d.projectId && get().projects.find(x => x.id === d.projectId)));
  const keepAuto = !!old?.auto && date === old.date && !d.start && !old.locked;
  const changed = !!old && (old.due !== due || old.dueMonth !== dueMonth || old.priority !== d.priority || (old.estimate || 60) !== est || old.projectId !== patch.projectId);
  let plan = false;
  if (date && (d.start || !keepAuto)) { patch.locked = true; patch.auto = false; patch.overflow = undefined; }        // you chose the day: Stride will not move it
  else if (keepAuto && changed) { patch.date = undefined; patch.auto = true; plan = true; }                              // deadline or size changed: choose a new day
  else if (!date && hasDeadline && !old?.done) { patch.auto = true; patch.locked = false; plan = true; }                // no day yet: let Stride choose
  let tid = id;
  if (id) updateTask(id, patch); else tid = addTask({ title: patch.title!, ...patch }).id;
  if (plan && tid) planTasks([tid]);
  const t = tid ? findTask(tid) : undefined;
  const warn = date && d.start ? conflictsWith(id, d) : '';
  toast(warn ? `Saved. Heads up: overlaps with ${warn}` : plan && t?.date ? (t.overflow ? "Saved. It won't fit before its date" : `Saved · planned ${fmtDay(t.date)}`) : id ? 'Task updated' : 'Task added');
  return true;
}

reg({
  'task-toggle': el => toggleTask(el.dataset.id!),
  'task-edit': el => { const t = findTask(el.dataset.id!); if (!t) return; pushOrOpen({ kind: 'task', id: t.id, d: draftOf(t) }); },
  'task-new': el => openTaskNew({ date: el.dataset.date ?? '', projectId: el.dataset.project ?? '' }),
  't-proj': el => { collect(); const d = ui.sheet!.d; d.projectId = el.dataset.v!; render(); },
  't-prio': el => { collect(); ui.sheet!.d.priority = el.dataset.v; render(); },
  't-est': el => { collect(); ui.sheet!.d.estimate = el.dataset.v; render(); },
  't-more': () => { collect(); ui.sheet!.d.more = !ui.sheet!.d.more; render(); },
  't-autoday': () => { collect(); const d = ui.sheet!.d; d.date = ''; d.start = ''; d.duration = ''; render(); },
  't-slot': el => { collect(); ui.sheet!.d.start = el.dataset.v!; render(); },
  't-unsched': () => { collect(); ui.sheet!.d.start = ''; ui.sheet!.d.duration = ''; render(); },
  't-save': () => { const id = ui.sheet!.id; if (saveDraft(id)) { if (ui.sheetStack.length) popSheet(); else closeSheet(); } },
  't-drop': el => { dropTask(el.dataset.id!); if (ui.sheetStack.length) popSheet(); else closeSheet(); },
  'q-new': () => { const q = ui.sheet!; ui.sheet = { kind: 'task', d: taskDraft({ date: q.date, start: q.start, more: true }) }; render(); },
  'q-routine': () => { const q = ui.sheet!; ui.sheet = { kind: 'routine-edit', d: { label: '', kind: 'focus', start: q.start, duration: '60', days: [dow(q.date)], date: '' } }; render(); },
  'q-place': el => { const q = ui.sheet!; updateTask(el.dataset.id!, { date: q.date, start: q.start, duration: findTask(el.dataset.id!)!.estimate || 30, weekOf: undefined, locked: true, auto: false, overflow: undefined }); closeSheet(); toast(`Placed at ${fmtClock(q.start)}`); },
  'timer-pick': el => { pushSheet({ kind: 'timer', id: el.dataset.id! }); },
  'timer-go': el => { startSession(el.dataset.id!, Number(el.dataset.v)); closeSheet(); toast('Focus started. One task only.'); },
  'timer-custom': el => { const v = Number((document.getElementById('tcustom') as HTMLInputElement).value); if (!(v > 0)) return toast('Enter minutes'); startSession(el.dataset.id!, Math.min(480, v)); closeSheet(); toast('Focus started. One task only.'); },
  'timer-stop': () => { const r = stopSession(); if (r) { ui.sheet = { kind: 'finish', taskId: r.taskId, minutes: r.minutes }; ui.sheetStack = []; render(); } },
  'timer-cancel': () => { if (confirm('Discard this session without logging the time?')) { stopSession(true); render(); } },
  'fin-done': el => { toggleTask(el.dataset.id!); closeSheet(); },
  'open-top': el => { const date = el.dataset.date || now(); ui.sheet = { kind: 'top', date, pick: [...(get().dayPlans[date]?.top ?? [])] }; ui.sheetStack = []; render(); },
  'top-pick': el => { const sh = ui.sheet!; const id = el.dataset.id!; if (sh.pick.includes(id)) sh.pick = sh.pick.filter((x: string) => x !== id); else if (sh.pick.length < 3) sh.pick.push(id); else toast('Three is the limit. Focus beats a long list.'); render(); },
  'top-save': () => { const sh = ui.sheet!; setTop(sh.date, sh.pick); closeSheet(); toast(sh.pick.length ? 'Top 3 set. Start with number one.' : 'Cleared'); },
  'open-rollover': () => { ui.sheet = { kind: 'rollover' }; ui.sheetStack = []; render(); },
  'ro-today': el => { updateTask(el.dataset.id!, { date: now(), start: undefined, duration: undefined, locked: true, auto: false, overflow: undefined, rolled: (findTask(el.dataset.id!)?.rolled ?? 0) + 1 }); render(); },
  'ro-tomorrow': el => { updateTask(el.dataset.id!, { date: addDays(now(), 1), start: undefined, duration: undefined, locked: true, auto: false, overflow: undefined, rolled: (findTask(el.dataset.id!)?.rolled ?? 0) + 1 }); render(); },
  'ro-edit': el => { const t = findTask(el.dataset.id!); if (t) pushSheet({ kind: 'task', id: t.id, d: draftOf(t) }); },
  'ro-drop': el => { dropTask(el.dataset.id!); render(); },
  'ro-all': () => { mutate(s => { for (const t of rollovers(s, now())) { t.date = now(); delete t.start; delete t.duration; t.locked = true; t.auto = false; delete t.overflow; t.rolled = (t.rolled ?? 0) + 1; } }); closeSheet(); toast('Moved to today'); },
});
export { bestHours, num, taskRow };
