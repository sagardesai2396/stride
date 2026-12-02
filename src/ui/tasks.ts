import { fmtShort } from '../dates';
import { fmtClock, fmtDur, fromMin, toMin, taskDur } from '../engine/schedule';
import type { Task } from '../types';
import { esc, icon, prioFlag, proj, projColor } from './core';

/** One task as a list row: checkbox, title, meta (project, time, size, priority, deadline) and a focus-start button. */
export function taskRow(t: Task, o: { project?: boolean; star?: boolean } = {}): string {
  const p = proj(t.projectId);
  const when = t.start ? `${fmtClock(t.start)}–${fmtClock(fromMin(toMin(t.start) + taskDur(t)))}` : '';
  const due = t.due ? `Due ${fmtShort(t.due)}` : '';
  return `<div class="task ${t.done ? 'done' : ''}">
    <button class="tbtn" data-a="task-toggle" data-id="${t.id}" aria-label="${t.done ? 'Undo' : 'Mark done'}: ${esc(t.title)}"><span class="check ${t.done ? 'on' : ''}">${t.done ? icon('check', 15) : ''}</span></button>
    <button class="tmain" data-a="task-edit" data-id="${t.id}"><div class="ttl ell">${o.star && !t.done ? `<span class="star" title="Focus first">${icon('star', 14)}</span>` : ''}${esc(t.title)}</div>
      <div class="meta">${o.project !== false && p ? `<span class="row" style="gap:5px"><i class="pdot" style="--c:${projColor(p.color)}"></i>${esc(p.title)}</span>` : ''}${prioFlag(t.priority)}${when ? `<span>${when}</span>` : ''}<span>${fmtDur(t.estimate || 30)}${t.actual ? ` · ${fmtDur(t.actual)} spent` : ''}</span>${due ? `<span>${due}</span>` : ''}${t.overflow && !t.done ? '<span class="tag bad">Won\'t fit</span>' : ''}</div></button>
    ${t.done ? '' : `<button class="iconbtn" data-a="timer-pick" data-id="${t.id}" aria-label="Start focus session: ${esc(t.title)}">${icon('play', 20)}</button>`}
  </div>`;
}
