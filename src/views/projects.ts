import { fmtDay } from '../dates';
import { health, projectProgress } from '../engine/projects';
import { get } from '../store';
import { badge, bar, esc, icon, now, pct, projColor } from '../ui/core';

export function viewProjects(): string {
  const s = get(), t = now(), live = s.projects.filter(p => !p.archived);
  const act = live.filter(p => p.status !== 'done'), done = live.filter(p => p.status === 'done');
  const card = (p: typeof live[number]) => {
    const h = health(s, p, t), c = projColor(p.color), tone = h.status === 'on_track' || h.status === 'complete' ? 'ok' : h.status === 'at_risk' ? 'warn' : h.status === 'behind' ? 'bad' : undefined;
    const next = s.tasks.filter(x => x.projectId === p.id && !x.done && !x.dropped).sort((a, b) => ((a.date ?? '9') < (b.date ?? '9') ? -1 : 1))[0];
    return `<button class="card pcard" style="--c:${c}" data-a="open-project" data-id="${p.id}"><div class="row"><b class="grow ell" style="font-size:17px">${esc(p.title)}</b>${badge(h.status, h.label)}</div>
      <div class="row" style="margin-top:2px"><span class="tag">${esc(p.area)}</span><span class="sub">${h.daysLeft >= 0 ? `${h.daysLeft} days left` : `${-h.daysLeft} days overdue`} · due ${fmtDay(p.deadline)}</span></div>
      ${bar(projectProgress(s, p) ?? 0, { color: c, tick: h.expected, tone })}<div class="row"><span class="sub grow">${pct(h.progress)} done · should be ${pct(h.expected)}</span>${h.status === 'not_started' ? '' : `<span class="score">${h.score}</span>`}</div>
      ${next ? `<div class="sub ell" style="margin-top:6px">Next: ${esc(next.title)}${next.date ? ' · ' + fmtDay(next.date) : ''}</div>` : h.status === 'not_started' ? '<div class="sub" style="margin-top:6px">Add monthly goals and tasks to get started.</div>' : ''}</button>`;
  };
  const counts = { on: act.filter(p => health(s, p, t).status === 'on_track').length, risk: act.filter(p => ['at_risk', 'behind'].includes(health(s, p, t).status)).length };
  return `<div class="topbar"><div><p class="eyebrow">${act.length} active</p><h1>Projects</h1></div><button class="iconbtn" data-a="open-prefs" aria-label="Preferences">${icon('sliders', 24)}</button></div>
  ${act.length ? `<div class="stats"><div class="stat"><b>${act.length}</b><span>active</span></div><div class="stat"><b style="color:var(--ok-ink)">${counts.on}</b><span>on track</span></div><div class="stat"><b style="color:${counts.risk ? 'var(--bad-ink)' : 'inherit'}">${counts.risk}</b><span>need attention</span></div></div>` : ''}
  ${act.map(card).join('') || `<div class="card empty"><div class="big">${icon('folder', 30)}</div><h2>Track what you're building</h2><p>A project has a deadline, monthly goals, weekly tasks and a success score that tells you if you're on track.</p></div>`}
  <button class="btn block" data-a="new-project">${icon('plus', 18)} New project</button>
  ${done.length ? `<p class="sect">Completed</p>${done.map(card).join('')}` : ''}`;
}
