import { addDays, dow, fmtDay, fmtMonth, monthOf, addMonths, monthStart, weekStart } from '../dates';
import { weekRate } from '../engine/insights';
import { coach } from '../engine/coach';
import { weekSummary } from '../engine/planning';
import { taskMonth } from '../engine/window';
import { health, progressOf, projectProgress } from '../engine/projects';
import { fmtDur } from '../engine/schedule';
import { get, mutate } from '../store';
import { badge, bar, closeSheet, collect, esc, icon, input, now, pct, projColor, reg, render, ring, sheetFrame, toast, ui, activeProjects } from '../ui/core';

/** Sunday reviews this week; on Monday it reviews the week just ended. */
export const reviewWeekKey = (t = now()) => (dow(t) === 1 ? weekStart(addDays(t, -1)) : weekStart(t));
export const reviewMonthKey = (t = now()) => (Number(t.slice(8)) <= 4 ? monthOf(addMonths(t, -1)) : monthOf(t));

function weekSheet(sh: { week: string; d: any }): string {
  const s = get(), w = sh.week, sum = weekSummary(s, w), hr = weekRate(s, addDays(w, 6) < now() ? addDays(w, 6) : now());
  const taskPct = sum.planned ? sum.done / sum.planned : 0;
  const wins = s.tasks.filter(t => t.done && t.doneDate && t.doneDate >= w && t.doneDate <= addDays(w, 6)).slice(0, 5);
  return sheetFrame('Weekly review', `
  <p class="muted center">${fmtDay(w)} – ${fmtDay(addDays(w, 6))}</p>
  <div class="card"><div class="row gap">${ring(taskPct, 70, 8, pct(taskPct))}<div class="grow"><b>${sum.done} of ${sum.planned} planned tasks done</b><p class="sub">${fmtDur(sum.doneMin)} of work finished · ${fmtDur(sum.focusMin)} in focus sessions</p><p class="sub">Habits ${pct(hr.pct)}</p></div></div></div>
  ${activeProjects().length ? `<div class="card"><b>Projects</b>${activeProjects().map(p => { const h = health(s, p, now()); return `<div class="row" style="margin-top:8px"><i class="pdot" style="--c:${projColor(p.color)}"></i><span class="grow ell">${esc(p.title)}</span>${badge(h.status, h.label)}</div>`; }).join('')}</div>` : ''}
  ${wins.length ? `<div class="card"><b>Wins to be proud of</b>${wins.map(t => `<p class="sub">${icon('check', 14)} ${esc(t.title)}</p>`).join('')}</div>` : ''}
  <div class="card insight" style="display:flex;gap:10px;align-items:flex-start"><span style="color:var(--link);margin-top:2px">${icon('bolt', 18)}</span><span>${esc(coach(s, now()))}</span></div>
  <label class="field">One thing that went well${input('win', sh.d.win, 'Celebrate it, however small')}</label>
  <label class="field">What got in the way?${input('blocker', sh.d.blocker, 'Be honest, not harsh')}</label>
  <label class="field">One tweak for next week${input('tweak', sh.d.tweak, 'e.g. Do the hard task before checking my phone')}</label>
  <label class="field">Next week's main focus${input('next', sh.d.next, 'The one thing that matters most')}</label>`,
  `<button class="btn soft" data-a="rev-plan">Plan next week</button><button class="btn" data-a="rev-save" data-week="${w}">Save review</button>`);
}
function monthSheet(sh: { month: string; d: any }): string {
  const s = get(), m = sh.month;
  const rows = activeProjects().map(p => {
    const ts = s.tasks.filter(t => t.projectId === p.id && !t.dropped && taskMonth(s, t) === m); if (!ts.length) return '';
    const h = health(s, p, now()), pr = progressOf(ts) ?? 0, open = ts.filter(t => !t.done);
    return `<div class="card"><div class="row"><i class="pdot" style="--c:${projColor(p.color)}"></i><b class="grow ell">${esc(p.title)}</b>${badge(h.status, h.label)}</div>${bar(pr, { color: projColor(p.color) })}<p class="sub">${ts.length - open.length} of ${ts.length} due this month finished · ${pct(pr)}</p>${open.slice(0, 4).map(t => `<p class="sub">○ ${esc(t.title)}</p>`).join('')}${open.length > 4 ? `<p class="sub">+${open.length - 4} more open</p>` : ''}</div>`;
  }).join('');
  return sheetFrame('Monthly review', `<p class="muted center">${fmtMonth(monthStart(m + '-01'))}</p>${rows || '<p class="muted center">Nothing was due this month.</p>'}
  <label class="field">Biggest win this month${input('win', sh.d.win, 'What are you proudest of?')}</label>
  <label class="field">What did you learn?${input('lesson', sh.d.lesson, 'What would you do differently?')}</label>
  <label class="field">Focus for next month${input('focus', sh.d.focus, 'One to three outcomes')}</label>`,
  `<button class="btn soft" data-a="rev-plan-month">Plan next month</button><button class="btn" data-a="rev-msave" data-month="${m}">Save review</button>`);
}
export const reviewSheets = { review: weekSheet, mreview: monthSheet };

reg({
  'open-review': el => { const w = el.dataset.week || reviewWeekKey(); const ex = get().reviews.find(r => r.week === w); ui.sheet = { kind: 'review', week: w, d: { win: ex?.win ?? '', blocker: ex?.blocker ?? '', tweak: ex?.tweak ?? '', next: ex?.next ?? '' } }; ui.sheetStack = []; render(); },
  'open-mreview': el => { const m = el.dataset.month || reviewMonthKey(); const ex = get().monthReviews.find(r => r.month === m); ui.sheet = { kind: 'mreview', month: m, d: { win: ex?.win ?? '', lesson: ex?.lesson ?? '', focus: ex?.focus ?? '' } }; ui.sheetStack = []; render(); },
  'rev-save': el => { collect(); const d = ui.sheet!.d, w = el.dataset.week!; mutate(s => { s.reviews = s.reviews.filter(r => r.week !== w); s.reviews.push({ week: w, win: d.win, blocker: d.blocker, tweak: d.tweak, next: d.next }); }); closeSheet(); toast('Review saved. Reflection compounds.'); },
  'rev-msave': el => { collect(); const d = ui.sheet!.d, m = el.dataset.month!; mutate(s => { s.monthReviews = s.monthReviews.filter(r => r.month !== m); s.monthReviews.push({ month: m, win: d.win, lesson: d.lesson, focus: d.focus }); }); closeSheet(); toast('Monthly review saved'); },
  'rev-plan': () => { collect(); closeSheet(); ui.tab = 'plan'; ui.planMode = 'week'; ui.planDate = addDays(weekStart(now()), 7); render(); },
  'rev-plan-month': () => { collect(); closeSheet(); ui.tab = 'plan'; ui.planMode = 'month'; ui.planDate = addMonths(monthStart(now()), 1); render(); },
});
