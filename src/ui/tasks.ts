import { fmtClock, fmtDur, fromMin, toMin, taskDur } from '../engine/schedule';
import type { Task } from '../types';
import { esc, icon, prioTag, proj, projColor } from './core';

/** One task as a list row: checkbox, title, meta (project, time, estimate, priority) and a focus-start button. */
export function taskRow(t: Task, o: { project?: boolean; date?: boolean } = {}): string {
  const p = proj(t.projectId);
  const when = t.start ? `${fmtClock(t.start)}–${fmtClock(fromMin(toMin(t.start) + taskDur(t)))}` : '';
  return `<div class="task ${t.done ? 'done' : ''}">
    <button class="tbtn" data-a="task-toggle" data-id="${t.id}" aria-label="${t.done ? 'Undo' : 'Mark done'}: ${esc(t.title)}"><span class="check ${t.done ? 'on' : ''}">${t.done ? icon('check', 15) : ''}</span></button>
    <button class="tmain" data-a="task-edit" data-id="${t.id}"><div class="ttl ell">${esc(t.title)}</div>
      <div class="meta">${o.project !== false && p ? `<span class="row" style="gap:5px"><i class="pdot" style="--c:${projColor(p.color)}"></i>${esc(p.title)}</span>` : ''}${when ? `<span>${when}</span>` : ''}<span>${fmtDur(t.estimate || 30)}${t.actual ? ` · ${fmtDur(t.actual)} spent` : ''}</span>${t.priority !== 'should' ? prioTag(t.priority) : ''}</div></button>
    ${t.done ? '' : `<button class="iconbtn" data-a="timer-pick" data-id="${t.id}" aria-label="Start focus session: ${esc(t.title)}">${icon('play', 20)}</button>`}
  </div>`;
}
