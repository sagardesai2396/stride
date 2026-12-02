import { addDays, addMonths, daysInMonth, dow, fmtDay, fmtMonth, monthOf, monthStart, parse, weekStart, DOW_NAMES, fmtWeekday } from '../dates';
import { replan } from '../actions';
import { dayScore } from '../engine/analytics';
import { taskMonth } from '../engine/autoplan';
import { backlog, tasksOn, weekCapacity } from '../engine/planning';
import { progressOf } from '../engine/projects';
import { fmtDur } from '../engine/schedule';
import { weekICS, download } from '../ics';
import { get } from '../store';
import { activeProjects, bar, esc, icon, now, pct, proj, projColor, reg, render, toast, ui } from '../ui/core';
import { taskRow } from '../ui/tasks';
import { monthGroups, workRow } from '../ui/work';
import { scheduleCard } from './today';

function seg(): string {
  return `<div class="seg" style="margin-bottom:6px">${(['month', 'week'] as const).map(m => `<button class="${ui.planMode === m ? 'on' : ''}" data-a="plan-mode" data-v="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>`;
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
  const blocks = activeProjects().map(p => {
    const ts = s.tasks.filter(t => t.projectId === p.id && !t.dropped && taskMonth(s, t) === mk); if (!ts.length) return '';
    const g = monthGroups(s, ts)[0], shown = g.tasks.slice(0, 6);
    return `<div class="card"><button class="row" style="width:100%" data-a="open-project" data-id="${p.id}"><i class="pdot" style="--c:${projColor(p.color)}"></i><b class="grow ell">${esc(p.title)}</b><span class="muted small">${g.done} of ${g.tasks.length} · ${pct(g.progress)}</span></button>${bar(g.progress, { color: projColor(p.color) })}${shown.map(workRow).join('')}${g.tasks.length > shown.length ? `<button class="link" data-a="open-project" data-id="${p.id}">+${g.tasks.length - shown.length} more</button>` : ''}</div>`;
  }).join('');
  return `${nav(fmtMonth(ms))}<div class="card"><div class="mgrid">${cells}</div></div>
  <p class="sect">Due this month</p>${blocks || `<div class="card flat center"><p class="muted">Nothing is due in ${fmtMonth(ms)}. Add work to a project and give it a date.</p></div>${s.projects.length ? '' : `<button class="btn block" data-a="new-project">Start a project</button>`}`}
  ${s.projects.length ? `<button class="btn ghost block" data-a="open-mreview" data-month="${mk}">Monthly review</button>` : ''}`;
}

function weekView(): string {
  const s = get(), w = weekStart(ui.planDate), cap = weekCapacity(s, w), days = Array.from({ length: 7 }, (_, i) => addDays(w, i));
  const open = s.tasks.filter(t => !t.done && !t.dropped), over = open.filter(t => t.overflow), autos = open.filter(t => t.auto).length;
  const tone = cap.ratio > 1 ? 'bad' : cap.ratio > 0.85 ? 'warn' : 'ok', loose = backlog(s).filter(t => !t.due && !t.dueMonth && !t.projectId);
  const wkTasks = days.flatMap(d => tasksOn(s, d)), done = wkTasks.filter(t => t.done).length;
  return `${nav(`${fmtDay(w)} – ${fmtDay(addDays(w, 6))}`, w === weekStart(now()) ? 'This week' : '')}
  <div class="card"><div class="row"><b class="grow">Week load</b><b>${Math.round(cap.ratio * 100)}%</b>${autos ? `<button class="btn small soft" data-a="replan">${icon('wand', 14)} Re-plan</button>` : ''}</div>
    <div class="capbar">${bar(Math.min(1, cap.ratio), { tone })}</div>
    <p class="sub">${fmtDur(cap.planned)} planned of ${fmtDur(cap.available)} capacity · ${done} of ${wkTasks.length} done</p>
    <p class="sub">${cap.overloaded ? 'Over capacity. Move a date, cut something, or raise your daily work time in Preferences.' : cap.ratio > 0.85 ? 'Nearly full. Leave a buffer for surprises.' : 'Room to spare.'}</p></div>
  ${over.length ? `<div class="card banner bad"><div class="ico">${icon('warn', 18)}</div><div class="grow"><b>${over.length} item${over.length > 1 ? 's' : ''} won't fit before ${over.length > 1 ? 'their' : 'its'} date</b>${over.slice(0, 3).map(t => `<p><button class="link" data-a="task-edit" data-id="${t.id}">${esc(t.title)}</button></p>`).join('')}<p>Move a date later or cut something.</p></div></div>` : ''}
  <div class="card">${days.map(d => { const dts = tasksOn(s, d), plan = cap.days.find(x => x.date === d)!, dt = parse(d);
    return `<div class="wday ${d === now() ? 'today' : ''}"><div class="wh"><button data-a="plan-day" data-date="${d}" style="flex:1"><b>${fmtWeekday(d).slice(0, 3)} ${dt.getDate()} ${dt.toLocaleDateString(undefined, { month: 'short' })}</b>${d === now() ? ' <span class="tag">Today</span>' : ''} <span class="muted small">${dts.length ? `${dts.length} item${dts.length > 1 ? 's' : ''} · ${fmtDur(plan.planned)}${plan.available ? ' / ' + fmtDur(plan.available) : ''}` : ''}</span></button><button class="add" data-a="task-new" data-date="${d}" aria-label="Add task on ${fmtDay(d)}">${icon('plus', 20)}</button></div>${dts.length ? dts.map(t => taskRow(t)).join('') : '<p class="sub" style="padding:2px 0 4px">Nothing planned</p>'}</div>`; }).join('')}</div>
  ${loose.length ? `<div class="card"><b>Not planned yet</b><p class="sub">Tap one to give it a day.</p>${loose.slice(0, 8).map(t => taskRow(t)).join('')}</div>` : ''}
  <div class="actions"><button class="btn small ghost" data-a="week-ics" data-week="${w}">${icon('calendar', 14)} Add week to Calendar</button><button class="btn small ghost" data-a="open-review" data-week="${w}">Weekly review</button></div>`;
}

function dayView(): string {
  const d = ui.planDate, s = get(), sc = dayScore(s, d);
  return `<button class="link" data-a="plan-mode" data-v="week">${icon('left', 14)} Back to week</button>${nav(fmtDay(d), d === now() ? 'Today' : d === addDays(now(), 1) ? 'Tomorrow' : '')}${scheduleCard(d)}${sc != null ? `<p class="muted center small">Day score ${pct(sc)}</p>` : ''}`;
}

export function viewPlan(): string {
  if (!ui.planDate) ui.planDate = now();
  return `<div class="topbar"><div><p class="eyebrow">Month and week, built from your dates</p><h1>Plan</h1></div><div class="row" style="gap:2px"><button class="iconbtn add" data-a="task-new" data-date="${ui.planMode === 'day' ? ui.planDate : ''}" aria-label="Add task">${icon('plus', 22)}</button><button class="iconbtn" data-a="open-prefs" aria-label="Preferences">${icon('sliders', 24)}</button></div></div>${ui.planMode === 'day' ? '' : seg()}${ui.planMode === 'month' ? monthView() : ui.planMode === 'week' ? weekView() : dayView()}`;
}

reg({
  'plan-mode': el => { ui.planMode = el.dataset.v as any; if (!ui.planDate) ui.planDate = now(); ui.tlScroll = -1; render(); },
  'plan-nav': el => { const n = Number(el.dataset.v); ui.planDate = ui.planMode === 'month' ? addMonths(monthStart(ui.planDate), n) : addDays(ui.planDate, n * (ui.planMode === 'week' ? 7 : 1)); ui.tlScroll = -1; render(); },
  'plan-day': el => { ui.planMode = 'day'; ui.planDate = el.dataset.date!; ui.tlScroll = -1; render(); },
  'week-ics': el => { const r = weekICS(get(), el.dataset.week!); if (!r.count) return toast('No timed tasks this week yet'); download(`stride-week-${el.dataset.week}.ics`, 'text/calendar', r.text); toast(`${r.count} events exported`); },
});
export { proj, progressOf, replan };
