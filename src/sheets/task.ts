import { addDays, dow, fmtDay, weekStart } from '../dates';
import { addTask, dropTask, findTask, setTop, startSession, stopSession, toggleTask, updateTask } from '../actions';
import { bestHours } from '../engine/analytics';
import { backlog, estimateRatio, rollovers, tasksOn } from '../engine/planning';
import { conflicts, dayItems, fmtClock, fmtDur, freeSlots, fromMin, taskDur, toMin } from '../engine/schedule';
import { get, mutate } from '../store';
import type { Priority, Task } from '../types';
import { activeProjects, chip, closeSheet, collect, esc, icon, input, now, num, popSheet, projColor, pushSheet, reg, render, sheetFrame, textarea, toast, ui, proj } from '../ui/core';
import { goalsOf } from '../engine/projects';
import { taskRow } from '../ui/tasks';

const ESTIMATES = [15, 30, 45, 60, 90, 120, 180];
interface TD { title: string; projectId: string; goalId: string; priority: Priority; estimate: string; date: string; start: string; duration: string; notes: string }

export const taskDraft = (o: Partial<TD> = {}): TD => ({ title: '', projectId: '', goalId: '', priority: 'should', estimate: '30', date: '', start: '', duration: '', notes: '', ...o });
export const openTaskNew = (o: Partial<TD> = {}) => pushOrOpen({ kind: 'task', d: taskDraft(o) });
const pushOrOpen = (sh: any) => { if (ui.sheet && ui.sheet.kind !== 'quick') pushSheet(sh); else { ui.sheet = sh; ui.sheetStack = []; render(); } };

function taskSheet(sh: { id?: string; d: TD }): string {
  const d = sh.d, t = sh.id ? findTask(sh.id) : undefined, s = get();
  const goals = d.projectId ? goalsOf(s, d.projectId) : [];
  const ratio = estimateRatio(s); const est = Number(d.estimate) || 0;
  const hint = ratio && est ? (ratio.ratio > 1.15 ? `You usually take ${ratio.ratio}× your estimates. Try ${fmtDur(Math.round((est * ratio.ratio) / 5) * 5)}.` : ratio.ratio < 0.85 ? `You usually finish faster (${ratio.ratio}×).` : `Your estimates are accurate (${ratio.ratio}×).`) : 'Estimates are usually too optimistic. Add a buffer.';
  const conf = d.date && d.start ? conflictsWith(sh.id, d) : '';
  const slot = d.date ? nextFree(d.date, Number(d.duration) || Number(d.estimate) || 30, sh.id) : null;
  const body = `
  <label class="field">Task${input('title', d.title, 'What needs to get done?', 'maxlength="120" enterkeyhint="done"')}</label>
  <p class="field">Project</p><div class="chips">${chip('None', !d.projectId, 'data-a="t-proj" data-v=""')}${activeProjects().map(p => chip(p.title, d.projectId === p.id, `data-a="t-proj" data-v="${p.id}"`, projColor(p.color))).join('')}</div>
  ${goals.length ? `<p class="field">Monthly goal</p><div class="chips">${chip('None', !d.goalId, 'data-a="t-goal" data-v=""')}${goals.map(g => chip(`${g.title}`, d.goalId === g.id, `data-a="t-goal" data-v="${g.id}"`)).join('')}</div>` : d.projectId ? '<p class="hint">No monthly goals yet. Add one in the project to link tasks.</p>' : ''}
  <p class="field">Priority</p><div class="seg">${(['must', 'should', 'could'] as Priority[]).map(p => `<button type="button" class="${d.priority === p ? 'on' : ''}" data-a="t-prio" data-v="${p}">${p[0].toUpperCase() + p.slice(1)}</button>`).join('')}</div>
  <p class="field">Estimate</p><div class="chips">${ESTIMATES.map(m => chip(fmtDur(m), Number(d.estimate) === m, `data-a="t-est" data-v="${m}"`)).join('')}</div><p class="hint">${hint}</p>
  <p class="field">When</p><div class="chips">${chip('Today', d.date === now(), `data-a="t-date" data-v="${now()}"`)}${chip('Tomorrow', d.date === addDays(now(), 1), `data-a="t-date" data-v="${addDays(now(), 1)}"`)}${chip('Later', !d.date, 'data-a="t-date" data-v=""')}</div>
  <div class="two"><label class="field">Day<input type="date" data-field="date" value="${esc(d.date)}"/></label><label class="field">Start time<input type="time" data-field="start" value="${esc(d.start)}" step="300"/></label></div>
  ${d.start ? `<label class="field">Duration (minutes)${input('duration', d.duration, `${d.estimate || 30}`, 'inputmode="numeric"')}</label>` : ''}
  <div class="row wrap" style="margin-top:8px">${slot ? `<button type="button" class="btn small soft" data-a="t-slot" data-v="${slot}">${icon('clock', 16)} Next free slot: ${fmtClock(slot)}</button>` : d.date ? '<span class="muted small">No free slot left that day</span>' : ''}${d.start ? '<button type="button" class="btn small ghost" data-a="t-unsched">Remove time</button>' : ''}</div>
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
  const est = Number(d.estimate) || 30, dur = Number(d.duration) || undefined;
  let date = d.date || undefined; if (d.start && !date) date = now();
  const patch: Partial<Task> = { title: d.title.trim(), projectId: d.projectId || undefined, goalId: d.projectId ? d.goalId || undefined : undefined, priority: d.priority, estimate: est, date, start: d.start || undefined, duration: d.start ? dur ?? est : undefined, notes: d.notes || undefined };
  if (!date) patch.weekOf = d.projectId ? weekStart(now()) : undefined; else patch.weekOf = undefined;
  if (id) updateTask(id, patch); else addTask({ title: patch.title!, ...patch });
  const warn = date && d.start ? conflictsWith(id, d) : '';
  toast(warn ? `Saved. Heads up: overlaps with ${warn}` : id ? 'Task updated' : 'Task added');
  return true;
}

reg({
  'task-toggle': el => toggleTask(el.dataset.id!),
  'task-edit': el => { const t = findTask(el.dataset.id!); if (!t) return; pushOrOpen({ kind: 'task', id: t.id, d: taskDraft({ title: t.title, projectId: t.projectId ?? '', goalId: t.goalId ?? '', priority: t.priority, estimate: String(t.estimate || 30), date: t.date ?? '', start: t.start ?? '', duration: t.duration ? String(t.duration) : '', notes: t.notes ?? '' }) }); },
  'task-new': el => openTaskNew({ date: el.dataset.date ?? '', projectId: el.dataset.project ?? '', goalId: el.dataset.goal ?? '' }),
  't-proj': el => { collect(); const d = ui.sheet!.d; d.projectId = el.dataset.v!; d.goalId = ''; render(); },
  't-goal': el => { collect(); ui.sheet!.d.goalId = el.dataset.v!; render(); },
  't-prio': el => { collect(); ui.sheet!.d.priority = el.dataset.v; render(); },
  't-est': el => { collect(); ui.sheet!.d.estimate = el.dataset.v; if (ui.sheet!.d.start && !ui.sheet!.d.duration) { /* keep following estimate */ } render(); },
  't-date': el => { collect(); ui.sheet!.d.date = el.dataset.v!; if (!el.dataset.v) ui.sheet!.d.start = ''; render(); },
  't-slot': el => { collect(); ui.sheet!.d.start = el.dataset.v!; render(); },
  't-unsched': () => { collect(); ui.sheet!.d.start = ''; ui.sheet!.d.duration = ''; render(); },
  't-save': () => { const id = ui.sheet!.id; if (saveDraft(id)) { if (ui.sheetStack.length) popSheet(); else closeSheet(); } },
  't-drop': el => { dropTask(el.dataset.id!); if (ui.sheetStack.length) popSheet(); else closeSheet(); },
  'q-new': () => { const q = ui.sheet!; ui.sheet = { kind: 'task', d: taskDraft({ date: q.date, start: q.start }) }; render(); },
  'q-routine': () => { const q = ui.sheet!; ui.sheet = { kind: 'routine-edit', d: { label: '', kind: 'focus', start: q.start, duration: '60', days: [dow(q.date)], date: '' } }; render(); },
  'q-place': el => { const q = ui.sheet!; updateTask(el.dataset.id!, { date: q.date, start: q.start, duration: findTask(el.dataset.id!)!.estimate || 30, weekOf: undefined }); closeSheet(); toast(`Placed at ${fmtClock(q.start)}`); },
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
  'ro-today': el => { updateTask(el.dataset.id!, { date: now(), start: undefined, duration: undefined, rolled: (findTask(el.dataset.id!)?.rolled ?? 0) + 1 }); render(); },
  'ro-tomorrow': el => { updateTask(el.dataset.id!, { date: addDays(now(), 1), start: undefined, duration: undefined, rolled: (findTask(el.dataset.id!)?.rolled ?? 0) + 1 }); render(); },
  'ro-edit': el => { el.dataset.id && (H_edit(el.dataset.id)); },
  'ro-drop': el => { dropTask(el.dataset.id!); render(); },
  'ro-all': () => { mutate(s => { for (const t of rollovers(s, now())) { t.date = now(); delete t.start; delete t.duration; t.rolled = (t.rolled ?? 0) + 1; } }); closeSheet(); toast('Moved to today'); },
});
function H_edit(id: string) { const t = findTask(id)!; pushSheet({ kind: 'task', id, d: taskDraft({ title: t.title, projectId: t.projectId ?? '', goalId: t.goalId ?? '', priority: t.priority, estimate: String(t.estimate || 30), date: t.date ?? '', start: t.start ?? '', duration: t.duration ? String(t.duration) : '', notes: t.notes ?? '' }) }); }
export { bestHours, num, taskRow };
