import { toMin, fmtClock, fmtDur, fromMin } from '../engine/schedule';
import { DOW_NAMES } from '../dates';
import { get, mutate, uid } from '../store';
import type { Block, BlockKind } from '../types';
import { chip, closeSheet, collect, esc, icon, input, pushSheet, popSheet, reg, render, sheetFrame, toast, ui } from '../ui/core';

const KINDS: { k: BlockKind; l: string }[] = [{ k: 'focus', l: 'Deep-work window' }, { k: 'sleep', l: 'Sleep' }, { k: 'meal', l: 'Meal' }, { k: 'exercise', l: 'Exercise' }, { k: 'commute', l: 'Commute' }, { k: 'break', l: 'Break' }, { k: 'other', l: 'Other' }];
const ALL = [0, 1, 2, 3, 4, 5, 6], WK = [1, 2, 3, 4, 5];
const PRESETS: { label: string; kind: BlockKind; start: string; duration: number; days: number[] }[] = [
  { label: 'Sleep', kind: 'sleep', start: '23:00', duration: 420, days: ALL }, { label: 'Breakfast', kind: 'meal', start: '07:30', duration: 30, days: ALL },
  { label: 'Lunch', kind: 'meal', start: '13:00', duration: 45, days: ALL }, { label: 'Dinner', kind: 'meal', start: '20:00', duration: 45, days: ALL },
  { label: 'Workout', kind: 'exercise', start: '07:00', duration: 60, days: WK }, { label: 'Commute', kind: 'commute', start: '08:30', duration: 45, days: WK },
  { label: 'Deep work', kind: 'focus', start: '09:00', duration: 180, days: WK },
];
const icn = (k: BlockKind) => (k === 'sleep' ? 'moon' : k === 'focus' ? 'bolt' : k === 'exercise' ? 'heart' : k === 'meal' ? 'coffee' : 'clock');

function listSheet(): string {
  const bs = [...get().blocks].filter(b => !b.date).sort((a, b) => toMin(a.start) - toMin(b.start));
  const dayText = (b: Block) => (b.days.length === 7 ? 'Every day' : b.days.length === 5 && WK.every(d => b.days.includes(d)) ? 'Weekdays' : b.days.map(d => DOW_NAMES[d]).join(' '));
  return sheetFrame('Daily routine', `<p class="muted">Map the parts of your 24 hours that repeat: sleep, meals, commute, workouts and deep-work windows. Tasks are planned around them, and weekly capacity is worked out from what is left.</p>
    ${bs.length ? `<div class="group">${bs.map(b => `<button class="grow-row tap" data-a="routine-edit" data-id="${b.id}"><span class="row" style="gap:12px">${icon(icn(b.kind), 20)}<span><b>${esc(b.label)}</b><br><small class="muted">${fmtClock(b.start)}–${fmtClock(fromMin(toMin(b.start) + b.duration))} · ${dayText(b)}</small></span></span><span class="muted">${fmtDur(b.duration)}</span></button>`).join('')}</div>` : ''}
    <p class="sect">Quick add</p><div class="chips">${PRESETS.filter(p => !bs.some(b => b.label === p.label)).map(p => chip(p.label, false, `data-a="routine-preset" data-v="${p.label}"`)).join('')}</div>
    <button class="btn block" data-a="routine-new">${icon('plus', 18)} Custom block</button>`);
}
function editSheet(sh: { id?: string; d: any }): string {
  const d = sh.d;
  return sheetFrame(sh.id ? 'Edit block' : 'New block', `
    <label class="field">Name${input('label', d.label, 'e.g. Deep work', 'maxlength="40"')}</label>
    <p class="field">Type</p><div class="chips">${KINDS.map(k => chip(k.l, d.kind === k.k, `data-a="r-kind" data-v="${k.k}"`)).join('')}</div>
    ${d.kind === 'focus' ? '<p class="hint">Deep-work windows count as free time: must-do tasks are placed here first.</p>' : ''}
    <div class="two"><label class="field">Start<input type="time" data-field="start" value="${esc(d.start)}" step="300"/></label><label class="field">Length (min)${input('duration', d.duration, '60', 'inputmode="numeric"')}</label></div>
    ${d.date ? `<p class="hint">One-off block on ${esc(d.date)}.</p>` : `<p class="field">Repeats on</p><div class="chips">${DOW_NAMES.map((n, i) => chip(n, d.days.includes(i), `data-a="r-day" data-v="${i}"`)).join('')}</div>`}
    ${sh.id ? `<button class="btn danger block" data-a="r-del" data-id="${sh.id}">Delete block</button>` : ''}`, `<button class="btn" data-a="r-save">Save</button>`, { right: '<button class="link" data-a="close">Cancel</button>' });
}
export const routineSheets = { routine: listSheet, 'routine-edit': editSheet };

reg({
  'open-routine': () => { ui.sheet = { kind: 'routine' }; ui.sheetStack = []; render(); },
  'routine-new': () => pushSheet({ kind: 'routine-edit', d: { label: '', kind: 'focus', start: '09:00', duration: '60', days: [...WK], date: '' } }),
  'routine-edit': el => { const b = get().blocks.find(x => x.id === el.dataset.id); if (!b) return; pushSheet({ kind: 'routine-edit', id: b.id, d: { label: b.label, kind: b.kind, start: b.start, duration: String(b.duration), days: [...b.days], date: b.date ?? '' } }); },
  'routine-preset': el => { const p = PRESETS.find(x => x.label === el.dataset.v)!; mutate(s => { s.blocks.push({ id: uid(), label: p.label, kind: p.kind, start: p.start, duration: p.duration, days: [...p.days] }); }); toast(`${p.label} added`); },
  'r-kind': el => { collect(); const d = ui.sheet!.d; d.kind = el.dataset.v; if (!d.label) d.label = KINDS.find(k => k.k === d.kind)!.l; render(); },
  'r-day': el => { collect(); const d = ui.sheet!.d, n = Number(el.dataset.v); d.days = d.days.includes(n) ? d.days.filter((x: number) => x !== n) : [...d.days, n]; render(); },
  'r-save': () => {
    collect(); const sh = ui.sheet!, d = sh.d; const dur = Number(d.duration);
    if (!d.label) return toast('Name the block'); if (!(dur >= 5 && dur <= 1440)) return toast('Length must be 5 to 1440 minutes'); if (!d.date && !d.days.length) return toast('Pick at least one day'); if (!d.start) return toast('Pick a start time');
    const b: Block = { id: sh.id ?? uid(), label: d.label, kind: d.kind, start: d.start, duration: dur, days: [...d.days].sort(), ...(d.date ? { date: d.date } : {}) };
    mutate(s => { const i = s.blocks.findIndex(x => x.id === b.id); if (i >= 0) s.blocks[i] = b; else s.blocks.push(b); });
    if (ui.sheetStack.length) popSheet(); else closeSheet(); toast('Saved');
  },
  'r-del': el => { mutate(s => { s.blocks = s.blocks.filter(b => b.id !== el.dataset.id); }); if (ui.sheetStack.length) popSheet(); else closeSheet(); },
});
