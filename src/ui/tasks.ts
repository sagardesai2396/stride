import { fmtShort } from '../dates';
import { fmtClock, fmtDur, fromMin, toMin, taskDur } from '../engine/schedule';
import { rangeText, taskStart } from '../engine/window';
import { get } from '../store';
import type { Task } from '../types';
import { esc, icon, now, prioButton, prioFlag, proj, projColor, ui, PRIO_LABEL } from './core';
import { labelHtml } from './work';

/** One task as a list row: checkbox, title, meta (project, priority, size) and, on its own line, when to finish it. */
export function taskRow(t: Task, o: { project?: boolean; star?: boolean; edit?: boolean; sort?: boolean; extra?: string } = {}): string {
  const s = get(), p = proj(t.projectId), today = now();
  const when = t.start ? `${fmtClock(t.start)}–${fmtClock(fromMin(toMin(t.start) + taskDur(t)))}` : '';
  const started = taskStart(t) < today && !t.done ? `<span>Started ${fmtShort(taskStart(t))}</span>` : '';
  const editable = !!o.edit && !t.done, open = editable && ui.prioOpen === t.id;
  const sw = open ? `<div class="prio-switch" role="group" aria-label="Set priority"><div class="seg prio">${(['must', 'should', 'could'] as const).map(x => `<button type="button" class="${t.priority === x ? 'on ' + x : ''}" data-a="prio-set" data-id="${t.id}" data-v="${x}">${PRIO_LABEL[x]}</button>`).join('')}</div></div>` : '';
  const grip = o.sort && !t.done ? `<button type="button" class="grip" data-sort-handle aria-label="Reorder: ${esc(t.title)}. Drag, or use the up and down arrow keys" aria-roledescription="sortable item">${icon('grip', 18)}</button>` : '';
  const star = o.star && !t.done ? `<span class="star" title="Start with these">${icon('star', 14)}</span>` : '';
  const proj_ = o.project !== false && p ? `<span class="row" style="gap:5px"><i class="pdot" style="--c:${projColor(p.color)}"></i>${esc(p.title)}</span>` : '';
  const size = `<span>${fmtDur(t.estimate || 30)}${t.actual ? ` · ${fmtDur(t.actual)} spent` : ''}</span>`;
  const dl = t.done ? '' : `<div class="meta" style="margin-top:3px">${labelHtml(s, t, today)}${started}</div>`;
  const check = `<button class="tbtn" data-a="task-toggle" data-id="${t.id}" aria-label="${t.done ? 'Undo' : 'Mark done'}: ${esc(t.title)}"><span class="check ${t.done ? 'on' : ''}">${t.done ? icon('check', 15) : ''}</span></button>`;
  const play = t.done ? '' : `<button class="iconbtn" data-a="timer-pick" data-id="${t.id}" aria-label="Start focus session: ${esc(t.title)}">${icon('play', 20)}</button>`;
  // Today rows: the priority flag is its own button next to the title (no button inside a button)
  const main = editable
    ? `<div class="tmain"><div class="tline"><button class="ttl ell tedit" data-a="task-edit" data-id="${t.id}">${star}${esc(t.title)}</button>${prioButton(t.id, t.priority, open)}</div>
        <button class="tedit" data-a="task-edit" data-id="${t.id}" style="display:block;width:100%"><div class="meta">${proj_}${when ? `<span>${when}</span>` : ''}${size}</div>${dl}</button></div>`
    : `<button class="tmain" data-a="task-edit" data-id="${t.id}"><div class="ttl ell">${star}${esc(t.title)}</div>
        <div class="meta">${proj_}${prioFlag(t.priority)}${when ? `<span>${when}</span>` : ''}${size}</div>${dl}</button>`;
  return `<div class="task ${t.done ? 'done' : ''} ${o.sort && !t.done ? 'sortable' : ''}" ${o.sort && !t.done ? `data-sort-id="${t.id}"` : ''}>${grip}${check}${main}${play}${sw}${o.extra ?? ''}</div>`;
}
export { rangeText };
