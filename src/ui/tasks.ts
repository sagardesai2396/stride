import { fmtShort } from '../dates';
import { fmtClock, fmtDur, fromMin, toMin, taskDur } from '../engine/schedule';
import { rangeText, taskStart } from '../engine/window';
import { get } from '../store';
import type { Task } from '../types';
import { esc, icon, now, prioFlag, proj, projColor } from './core';
import { labelHtml } from './work';

/** One task as a list row: checkbox, title, meta (project, priority, size) and, on its own line, when to finish it. */
export function taskRow(t: Task, o: { project?: boolean; star?: boolean } = {}): string {
  const s = get(), p = proj(t.projectId), today = now();
  const when = t.start ? `${fmtClock(t.start)}–${fmtClock(fromMin(toMin(t.start) + taskDur(t)))}` : '';
  const started = taskStart(t) < today && !t.done ? `<span>Started ${fmtShort(taskStart(t))}</span>` : '';
  return `<div class="task ${t.done ? 'done' : ''}">
    <button class="tbtn" data-a="task-toggle" data-id="${t.id}" aria-label="${t.done ? 'Undo' : 'Mark done'}: ${esc(t.title)}"><span class="check ${t.done ? 'on' : ''}">${t.done ? icon('check', 15) : ''}</span></button>
    <button class="tmain" data-a="task-edit" data-id="${t.id}"><div class="ttl ell">${o.star && !t.done ? `<span class="star" title="Start with these">${icon('star', 14)}</span>` : ''}${esc(t.title)}</div>
      <div class="meta">${o.project !== false && p ? `<span class="row" style="gap:5px"><i class="pdot" style="--c:${projColor(p.color)}"></i>${esc(p.title)}</span>` : ''}${prioFlag(t.priority)}${when ? `<span>${when}</span>` : ''}<span>${fmtDur(t.estimate || 30)}${t.actual ? ` · ${fmtDur(t.actual)} spent` : ''}</span></div>
      ${t.done ? '' : `<div class="meta" style="margin-top:3px">${labelHtml(s, t, today)}${started}</div>`}</button>
    ${t.done ? '' : `<button class="iconbtn" data-a="timer-pick" data-id="${t.id}" aria-label="Start focus session: ${esc(t.title)}">${icon('play', 20)}</button>`}
  </div>`;
}
export { rangeText };
