import { addDays, addMonths, daysInMonth, dow, fmtDay, fmtMonth, monthOf, monthStart, parse, weekStart, DOW_NAMES, fmtWeekday } from '../dates';
import { updateTask } from '../actions';
import { dayScore } from '../engine/analytics';
import { backlog, tasksInWeek, tasksOn, weekCapacity } from '../engine/planning';
import { goalProgress, goalsOf } from '../engine/projects';
import { fmtDur } from '../engine/schedule';
import { weekICS, download } from '../ics';
import { get } from '../store';
import { activeProjects, bar, esc, icon, now, pct, proj, projColor, reg, render, toast, ui } from '../ui/core';
import { taskRow } from '../ui/tasks';
import { scheduleCard } from './today';

function seg(): string {
  return `<div class="seg" style="margin-bottom:6px">${(['month', 'week', 'day'] as const).map(m => `<button class="${ui.planMode === m ? 'on' : ''}" data-a="plan-mode" data-v="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>`;
}
const nav = (label: string, sub = '') => `<div class="navrow"><button class="iconbtn" data-a="plan-nav" data-v="-1" aria-label="Previous">${icon('left', 22)}</button><div class="center"><b>${label}</b>${sub ? `<div class="sub">${sub}</div>` : ''}</div><button class="iconbtn" data-a="plan-nav" data-v="1" aria-label="Next" style="transform:rotate(180deg)">${icon('left', 22)}</button></div>`;

function monthView(): string {
  const s = get(), ms = monthStart(ui.planDate), mk = monthOf(ms), first = (dow(ms) + 6) % 7, n = daysInMonth(ms);
  let cells = DOW_NAMES.slice(1).concat(DOW_NAMES[0]).map(d => `<div class="h">${d[0]}</div>`).join('');
  for (let i = 0; i < first; i++) cells += '<div class="mcell out"></div>';
  for (let d = 1; d <= n; d++) {
    const key = `${mk}-${String(d).padStart(2, '0')}`, load = tasksOn(s, key).reduce((a, t) => a + (t.estimate || 30), 0), lvl = load === 0 ? '' : load < 120 ? 'l1' : load < 300 ? 'l2' : 'l3';
    cells += `<button class="mcell ${lvl} ${key === now() ? 'today' : ''}" data-a="plan-day" data-date="${key}" aria-label="${fmtDay(key)}${load ? ', ' + fmtDur(load) + ' planned' : ''}">${d}</button>`;
  }
  const projects = activeProjects();
  const blocks = projects.map(p => {
    const gs = goalsOf(s, p.id, mk);
    return `<div class="card"><div class="row"><i class="pdot" style="--c:${projColor(p.color)}"></i><b class="grow ell">${esc(p.title)}</b><button class="link" data-a="g-new" data-project="${p.id}" data-month="${mk}">${icon('plus', 14)} Goal</button></div>
      ${gs.map(g => { const gp = goalProgress(s, g), ts = s.tasks.filter(t => t.goalId === g.id && !t.dropped); return `<div class="goalrow"><div class="row"><span class="grow">${esc(g.title)}</span><span class="muted small">${gp == null ? 'no tasks' : pct(gp)}</span></div>${bar(gp ?? 0, { color: projColor(p.color) })}<div class="row"><span class="sub grow">${ts.filter(t => t.done).length}/${ts.length} tasks</span><button class="link" data-a="task-new" data-project="${p.id}" data-goal="${g.id}">+ Task</button></div></div>`; }).join('') || '<p class="sub">No goal for this month yet. Pick one outcome to aim for.</p>'}</div>`;
  }).join('');
  return `${nav(fmtMonth(ms))}<div class="card"><div class="mgrid">${cells}</div></div>
  <p class="sect">Monthly goals</p>${blocks || `<div class="card empty"><div class="big">${icon('flag', 28)}</div><h2>No projects yet</h2><p>Create a project to set monthly goals.</p><button class="btn" data-a="new-project">Start a project</button></div>`}
  ${s.projects.length ? `<button class="btn ghost block" data-a="open-mreview" data-month="${mk}">Monthly review</button>` : ''}`;
}

function weekView(): string {
  const s = get(), w = weekStart(ui.planDate), cap = weekCapacity(s, w), ts = tasksInWeek(s, w), done = ts.filter(t => t.done).length;
  const tone = cap.ratio > 1 ? 'bad' : cap.ratio > 0.85 ? 'warn' : 'ok';
  const loose = backlog(s).filter(t => !t.weekOf || t.weekOf <= w);
  const mk = monthOf(w), need = activeProjects().flatMap(p => goalsOf(s, p.id, mk).filter(g => !s.tasks.some(t => t.goalId === g.id && !t.done && !t.dropped && (t.date ? weekStart(t.date) === w : t.weekOf === w))).map(g => ({ p, g })));
  const days = Array.from({ length: 7 }, (_, i) => addDays(w, i));
  return `${nav(`${fmtDay(w)} – ${fmtDay(addDays(w, 6))}`, w === weekStart(now()) ? 'This week' : '')}
  <div class="card"><div class="row"><b class="grow">Week load</b><b>${Math.round(cap.ratio * 100)}%</b></div><p class="sub">${fmtDur(cap.planned)} planned of ${fmtDur(cap.available)} capacity (${fmtDur(get().settings.dailyBudget)}/day max)</p>
    <div class="capbar">${bar(Math.min(1, cap.ratio), { tone })}</div>
    <p class="sub">${cap.overloaded ? `Over capacity by ${fmtDur(cap.planned - cap.available)}. Cut, shrink or move something. Overloaded plans fail quietly.` : cap.ratio > 0.85 ? 'Nearly full. Leave a buffer for surprises.' : 'Room to spare. Plenty of space for the important work.'}</p>
    <p class="sub">${done}/${ts.length} tasks done this week${cap.available ? '' : ' · set your daily routine to calculate free time'}</p></div>
  ${need.length ? `<div class="card"><b>Plan this week</b><p class="sub">These monthly goals have no task scheduled this week:</p>${need.map(({ p, g }) => `<div class="row" style="margin-top:8px"><i class="pdot" style="--c:${projColor(p.color)}"></i><span class="grow">${esc(g.title)}</span><button class="btn small soft" data-a="task-new" data-project="${p.id}" data-goal="${g.id}" data-date="">+ Task</button></div>`).join('')}</div>` : ''}
  ${loose.length ? `<div class="card"><b>Backlog</b><p class="sub">Tap a day to schedule it.</p>${loose.slice(0, 8).map(t => `<div style="padding:8px 0;border-top:1px solid var(--line2)"><div class="ttl ell">${esc(t.title)}</div><div class="meta">${proj(t.projectId) ? esc(proj(t.projectId)!.title) + ' · ' : ''}${fmtDur(t.estimate || 30)}</div><div class="chips" style="margin:6px 0 0">${days.map(d => `<button class="chip" style="padding:5px 10px" data-a="bl-assign" data-id="${t.id}" data-date="${d}">${DOW_NAMES[dow(d)]}</button>`).join('')}</div></div>`).join('')}</div>` : ''}
  <div class="card">${days.map(d => { const dts = tasksOn(s, d), plan = cap.days.find(x => x.date === d)!;
    return `<div class="wday ${d === now() ? 'today' : ''}"><div class="wh"><button data-a="plan-day" data-date="${d}"><b>${fmtWeekday(d).slice(0, 3)} ${parse(d).getDate()}</b> <span class="muted small">${dts.length ? `${fmtDur(plan.planned)} / ${fmtDur(plan.available)}` : ''}</span></button><button class="add" data-a="task-new" data-date="${d}" aria-label="Add task on ${fmtDay(d)}">${icon('plus', 20)}</button></div>${dts.map(t => taskRow(t)).join('')}</div>`; }).join('')}</div>
  <div class="actions"><button class="btn small ghost" data-a="week-ics" data-week="${w}">${icon('calendar', 16)} Add week to Calendar</button><button class="btn small ghost" data-a="open-review" data-week="${w}">Weekly review</button></div>`;
}

function dayView(): string {
  const d = ui.planDate, s = get(), sc = dayScore(s, d);
  return `${nav(fmtDay(d), d === now() ? 'Today' : d === addDays(now(), 1) ? 'Tomorrow' : '')}${scheduleCard(d)}${sc != null ? `<p class="muted center small">Day score ${pct(sc)}</p>` : ''}`;
}

export function viewPlan(): string {
  if (!ui.planDate) ui.planDate = now();
  return `<div class="topbar"><div><p class="eyebrow">Month → week → day</p><h1>Plan</h1></div><div class="row" style="gap:2px"><button class="iconbtn add" data-a="task-new" data-date="${ui.planMode === 'day' ? ui.planDate : ''}" aria-label="Add task">${icon('plus', 22)}</button><button class="iconbtn" data-a="open-prefs" aria-label="Preferences">${icon('sliders', 24)}</button></div></div>${seg()}${ui.planMode === 'month' ? monthView() : ui.planMode === 'week' ? weekView() : dayView()}`;
}

reg({
  'plan-mode': el => { ui.planMode = el.dataset.v as any; if (!ui.planDate) ui.planDate = now(); ui.tlScroll = -1; render(); },
  'plan-nav': el => { const n = Number(el.dataset.v); ui.planDate = ui.planMode === 'month' ? addMonths(monthStart(ui.planDate), n) : addDays(ui.planDate, n * (ui.planMode === 'week' ? 7 : 1)); ui.tlScroll = -1; render(); },
  'plan-day': el => { ui.planMode = 'day'; ui.planDate = el.dataset.date!; ui.tlScroll = -1; render(); },
  'bl-assign': el => { updateTask(el.dataset.id!, { date: el.dataset.date!, weekOf: undefined }); toast('Scheduled'); },
  'week-ics': el => { const r = weekICS(get(), el.dataset.week!); if (!r.count) return toast('No timed tasks this week yet'); download(`stride-week-${el.dataset.week}.ics`, 'text/calendar', r.text); toast(`${r.count} events exported`); },
});
