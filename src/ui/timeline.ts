import { dow, today } from '../dates';
import { conflicts, dayItems, fmtClock, fromMin, layoutColumns, snap, toMin, taskDur, type Item } from '../engine/schedule';
import { tasksOn } from '../engine/planning';
import { get, mutate } from '../store';
import { esc, icon, now, projColor, proj, reg, render, ui } from './core';
import { taskRow } from './tasks';

const HH = 56;
const px = (min: number) => (min / 60) * HH;
let justDragged = false;
export const wasDragging = () => justDragged;

function itemHtml(i: Item, lay: { col: number; cols: number }, bad: boolean): string {
  const top = px(i.start), h = Math.max(24, px(i.end - i.start) - 2);
  const w = 100 / lay.cols, style = `top:${top}px;height:${h}px;left:calc(${lay.col * w}% + 1px);width:calc(${w}% - 4px)`;
  const range = `${fmtClock(i.start)}–${fmtClock(i.end)}`;
  if (i.kind === 'task') {
    const t = i.task!, p = proj(t.projectId), c = p ? projColor(p.color) : 'var(--primary)';
    return `<div class="tl-item ttask ${i.done ? 'done' : ''} ${bad ? 'bad' : ''}" data-a="task-edit" data-id="${t.id}" data-tid="${t.id}" style="${style};--c:${c}">
      <div class="tt"><button class="cbx" data-a="task-toggle" data-id="${t.id}" aria-label="${i.done ? 'Undo' : 'Mark done'}: ${esc(t.title)}">${i.done ? icon('check', 13) : ''}</button><span>${esc(t.title)}</span></div>
      ${h > 40 ? `<div class="tm">${range}${p ? ' · ' + esc(p.title) : ''}</div>` : ''}
      <span class="mv" data-drag="move" aria-hidden="true">${icon('grip', 16)}</span><span class="rs" data-drag="resize" aria-hidden="true"></span></div>`;
  }
  if (i.kind === 'habit') return `<div class="tl-item habit ${i.done ? 'done' : ''} ${bad ? 'bad' : ''}" data-a="open-detail" data-id="${i.id}" style="${style}"><div class="tt"><button class="cbx" data-a="${i.done ? 'undo' : 'toggle'}" data-id="${i.id}" aria-label="${i.done ? 'Undo' : 'Mark done'}: ${esc(i.title)}">${i.done ? icon('check', 13) : ''}</button><span>${esc(i.title)}</span></div>${h > 40 ? `<div class="tm">Habit · ${range}</div>` : ''}</div>`;
  if (i.block?.kind === 'focus') return `<div class="tl-item focus" style="${style}"><div class="tt"><span>${icon('bolt', 13)} ${esc(i.title)}</span></div>${h > 40 ? `<div class="tm">${range}</div>` : ''}</div>`;
  return `<div class="tl-item routine" data-a="routine-edit" data-id="${i.id}" style="${style}"><div class="tt"><span>${esc(i.title)}</span></div>${h > 40 ? `<div class="tm">${range}</div>` : ''}</div>`;
}

/** 24-hour day planner for a date: grid, off-hours shading, now line, tasks / habits / routine blocks. */
export function timeline(date: string): string {
  const s = get(), items = dayItems(s, date), bad = conflicts(items);
  const isFocus = (i: Item) => i.kind === 'routine' && i.block?.kind === 'focus';
  const lay = layoutColumns(items.filter(i => !isFocus(i)));
  const from = toMin(s.settings.dayStart), to = toMin(s.settings.dayEnd);
  let lines = '';
  for (let h = 0; h <= 24; h++) lines += `<div class="tl-line" style="top:${h * HH}px">${h < 24 ? `<b>${fmtClock(h * 60).replace(':00', '')}</b>` : ''}</div>`;
  const off = `${from > 0 ? `<div class="tl-off" style="top:0;height:${px(from)}px"></div>` : ''}${to < 1440 ? `<div class="tl-off" style="top:${px(to)}px;height:${px(1440 - to)}px"></div>` : ''}`;
  const d = new Date(), nowLine = date === today() ? `<div class="tl-now" style="top:${px(d.getHours() * 60 + d.getMinutes())}px" role="separator" aria-label="Now"></div>` : '';
  return `<div class="tl-wrap"><div class="tl-scroll" id="tlscroll" data-date="${date}"><div class="tl" style="height:${24 * HH}px">
    <div class="tl-grid" data-a="tl-tap" data-date="${date}">${lines}${off}</div>${items.map(i => itemHtml(i, lay[i.key] ?? { col: 0, cols: 1 }, bad.has(i.key))).join('')}${nowLine}</div></div>
    <p class="tl-hint">Tap an empty slot to add. Drag <span class="inl">${icon('grip', 12)}</span> to move, pull the bottom bar to resize.${bad.size ? ' <b style="color:var(--bad-ink)">Red outline = overlaps something.</b>' : ''}</p></div>`;
}

/** Same day as a list: timed tasks first, then tasks without a time yet. */
export function dayList(date: string): string {
  const s = get(), ts = tasksOn(s, date), timed = ts.filter(t => t.start).sort((a, b) => toMin(a.start!) - toMin(b.start!));
  const loose = ts.filter(t => !t.start).sort((a, b) => ({ must: 0, should: 1, could: 2 }[a.priority] - { must: 0, should: 1, could: 2 }[b.priority]));
  return `${timed.length ? `<p class="sect" style="margin-top:6px">Scheduled</p>${timed.map(t => taskRow(t)).join('')}` : ''}
    ${loose.length ? `<p class="sect">Not scheduled yet</p>${loose.map(t => taskRow(t)).join('')}` : ''}
    ${!ts.length ? '<p class="muted center" style="padding:18px 0">Nothing planned for this day yet.</p>' : ''}`;
}

export function keepTimelineScroll() {
  const el = document.getElementById('tlscroll'); if (!el) return;
  if (ui.tlScroll < 0) { const d = new Date(), m = Math.max(0, (el.dataset.date === today() ? d.getHours() * 60 + d.getMinutes() : toMin(get().settings.dayStart)) - 90); ui.tlScroll = px(m); }
  el.scrollTop = ui.tlScroll; el.addEventListener('scroll', () => { ui.tlScroll = el.scrollTop; }, { passive: true });
}

// ---------- drag to move / resize ----------
interface Drag { item: HTMLElement; mode: 'move' | 'resize'; id: string; y0: number; st0: number; dur0: number; moved: boolean; date: string }
let drag: Drag | null = null;
export function initTimeline() {
  document.addEventListener('pointerdown', e => {
    const h = (e.target as HTMLElement).closest<HTMLElement>('[data-drag]'); if (!h) return;
    const item = h.closest<HTMLElement>('.tl-item'); const t = get().tasks.find(x => x.id === item?.dataset.tid); if (!item || !t || !t.start) return;
    e.preventDefault(); h.setPointerCapture(e.pointerId);
    drag = { item, mode: h.dataset.drag as 'move' | 'resize', id: t.id, y0: e.clientY, st0: toMin(t.start), dur0: taskDur(t), moved: false, date: t.date! };
    item.classList.add('dragging');
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return; const dy = e.clientY - drag.y0; if (Math.abs(dy) > 4) drag.moved = true; if (!drag.moved) return;
    const dm = snap((dy / HH) * 60, 15);
    if (drag.mode === 'move') drag.item.style.top = px(Math.min(1440 - drag.dur0, Math.max(0, drag.st0 + dm))) + 'px';
    else drag.item.style.height = Math.max(24, px(Math.min(1440 - drag.st0, Math.max(15, drag.dur0 + dm))) - 2) + 'px';
  });
  const end = (e: PointerEvent) => {
    if (!drag) return; const d = drag; drag = null; d.item.classList.remove('dragging');
    if (!d.moved) return;
    justDragged = true; setTimeout(() => { justDragged = false; }, 120);
    const dm = snap(((e.clientY - d.y0) / HH) * 60, 15);
    mutate(s => {
      const t = s.tasks.find(x => x.id === d.id); if (!t) return;
      if (d.mode === 'move') { t.start = fromMin(Math.min(1440 - d.dur0, Math.max(0, d.st0 + dm))); t.duration = d.dur0; }
      else t.duration = Math.min(1440 - d.st0, Math.max(15, d.dur0 + dm));
    });
  };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  reg({
    'tl-tap': (el, e) => {
      const r = el.getBoundingClientRect(); const y = (e as MouseEvent).clientY - r.top;
      const start = fromMin(Math.min(1425, Math.max(0, snap((y / HH) * 60 - 7, 15))));
      ui.sheet = { kind: 'quick', date: el.dataset.date!, start }; render();
    },
  });
}
export { dow, now };
