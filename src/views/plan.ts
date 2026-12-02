import { addDays, addMonths, daysInMonth, dow, fmtDay, fmtMonth, monthOf, monthStart, parse, weekStart, DOW_NAMES, fmtWeekday } from '../dates';
import { dayScore } from '../engine/analytics';
import { activeOn, byUrgency, loadOn, taskEnd, taskMonth, taskStart } from '../engine/window';
import { weekCapacity } from '../engine/planning';
import { progressOf } from '../engine/projects';
import { fmtDur } from '../engine/schedule';
import { weekICS, saveFile } from '../ics';
import { get } from '../store';
import { activeProjects, bar, CAP, esc, icon, moreBtn, now, pct, proj, projColor, reg, render, toast, ui } from '../ui/core';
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
    const key = `${mk}-${String(d).padStart(2, '0')}`, ev = s.tasks.filter(t => !t.dropped && (taskStart(t) === key || taskEnd(s, t) === key || t.doneDate === key)).length, lvl = ev === 0 ? '' : ev < 2 ? 'l1' : ev < 4 ? 'l2' : 'l3';
    cells += `<button class="mcell ${lvl} ${key === now() ? 'today' : ''}" data-a="plan-day" data-date="${key}" aria-label="${fmtDay(key)}${ev ? ', ' + ev + ' starting, due or done' : ''}">${d}</button>`;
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

const contRow = (t: any) => { const p = proj(t.projectId); return `<button class="cont" data-a="task-edit" data-id="${t.id}"><i style="--c:${p ? projColor(p.color) : 'var(--faint)'}"></i><span class="ell"><b>${esc(t.title)}</b> · continuing, finish by ${fmtDay(taskEnd(get(), t))}</span></button>`; };
function weekView(): string {
  const s = get(), t0 = now(), w = weekStart(ui.planDate), cap = weekCapacity(s, w, t0), days = Array.from({ length: 7 }, (_, i) => addDays(w, i));
  const tone = cap.ratio > 1 ? 'bad' : cap.ratio > 0.85 ? 'warn' : 'ok';
  const wkTasks = new Set(days.flatMap(d => activeOn(s, d, t0).filter(t => t.done || taskStart(t) <= d).map(t => t.id))), all = s.tasks.filter(t => wkTasks.has(t.id)), done = all.filter(t => t.done).length;
  return `${nav(`${fmtDay(w)} – ${fmtDay(addDays(w, 6))}`, w === weekStart(t0) ? 'This week' : '')}
  <div class="card"><div class="row"><b class="grow">Week load</b><b>${Math.round(cap.ratio * 100)}%</b></div>
    <div class="capbar">${bar(Math.min(1, cap.ratio), { tone })}</div>
    <p class="sub">${fmtDur(cap.planned)} of work spread over ${fmtDur(cap.available)} capacity · ${done} of ${all.length} done</p>
    <p class="sub">${cap.overloaded ? 'Over capacity. Give something a later finish date or cut it, or raise your daily work time in Preferences.' : cap.ratio > 0.85 ? 'Nearly full. Leave a buffer for surprises.' : 'Room to spare.'}</p></div>
  <div class="card">${days.map(d => {
    const dts = activeOn(s, d, t0).sort(byUrgency(s)), key = (t: any) => t.done || taskStart(t) === d || taskEnd(s, t) === d || t.date === d || d === t0 && taskEnd(s, t) < d;
    const full = dts.filter(key), cont = dts.filter(x => !key(x)), dt = parse(d), load = loadOn(s, d, t0);
    return `<div class="wday ${d === t0 ? 'today' : ''}"><div class="wh"><button data-a="plan-day" data-date="${d}" style="flex:1"><b>${fmtWeekday(d).slice(0, 3)} ${dt.getDate()} ${dt.toLocaleDateString(undefined, { month: 'short' })}</b>${d === t0 ? ' <span class="tag">Today</span>' : ''} <span class="muted small">${dts.length ? `${dts.length} item${dts.length > 1 ? 's' : ''}${load ? ' · ' + fmtDur(load) : ''}` : ''}</span></button><button class="add" data-a="task-new" data-date="${d}" aria-label="Add task on ${fmtDay(d)}">${icon('plus', 20)}</button></div>${full.slice(0, CAP.week).map(t => taskRow(t)).join('')}${cont.slice(0, CAP.weekCont).map(contRow).join('')}${full.length > CAP.week || cont.length > CAP.weekCont ? `<button class="link" data-a="plan-day" data-date="${d}">Open the day to see ${Math.max(0, full.length - CAP.week) + Math.max(0, cont.length - CAP.weekCont)} more</button>` : ''}${dts.length ? '' : '<p class="sub" style="padding:2px 0 4px">Nothing planned</p>'}</div>`; }).join('')}</div>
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
  'week-ics': el => { const r = weekICS(get(), el.dataset.week!); if (!r.count) return toast('No timed tasks this week yet'); saveFile(`stride-week-${el.dataset.week}.ics`, 'text/calendar', r.text).then(x => { if (x !== 'cancelled') toast(`${r.count} events ready`); }); },
});
export { proj, progressOf };
