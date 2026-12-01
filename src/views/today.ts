import { addDays, daysInMonth, dow, fmtDay, fmtWeekday, monthOf, parse, weekStart } from '../dates';
import { runAutoFit, logEnergy } from '../actions';
import { dayScore } from '../engine/analytics';
import { backlog, rollovers, tasksOn } from '../engine/planning';
import { fmtDur } from '../engine/schedule';
import { habitStats } from '../engine/streaks';
import { download, dayICS } from '../ics';
import { get, mutate } from '../store';
import { backupAge } from '../sheets/prefs';
import { reviewMonthKey, reviewWeekKey } from '../sheets/review';
import { dayList, timeline } from '../ui/timeline';
import { taskRow } from '../ui/tasks';
import { esc, icon, now, pct, proj, projColor, reg, render, ring, toast, ui } from '../ui/core';
import { activeHabits, habitPill } from './habits';
import { openLapseCards } from './lapse';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const banner = (id: string, ic: string, t: string, body: string, extra = '', tone = '') => `<div class="card banner ${tone}"><div class="ico">${icon(ic, 18)}</div><div class="grow"><b>${t}</b><p>${body}</p>${extra}</div><button class="x" data-a="dismiss" data-id="${id}" aria-label="Dismiss">✕</button></div>`;

function timerBar(): string {
  const a = get().active; if (!a) return '';
  const t = get().tasks.find(x => x.id === a.taskId); const left = a.target * 60 - Math.floor((Date.now() - a.start) / 1000);
  return `<div class="timer ${left <= 0 ? 'over' : ''}"><div class="grow"><div class="small" style="opacity:.85">Focusing${left <= 0 ? ' · time is up' : ''}</div><div class="ttl ell" style="color:#fff">${esc(t?.title ?? 'Task')}</div></div><div class="tm" data-timer>${fmtLeft(left)}</div><button class="btn" data-a="timer-stop">Finish</button><button class="iconbtn" style="color:#fff" data-a="timer-cancel" aria-label="Discard session">${icon('trash', 18)}</button></div>`;
}
export const fmtLeft = (sec: number) => { const a = Math.abs(sec), m = Math.floor(a / 60), s = a % 60; return `${sec < 0 ? '+' : ''}${m}:${String(s).padStart(2, '0')}`; };
export function tickTimer() {
  const a = get().active, el = document.querySelector('[data-timer]'); if (!a || !el) return;
  const left = a.target * 60 - Math.floor((Date.now() - a.start) / 1000); el.textContent = fmtLeft(left);
  if (left <= 0) el.closest('.timer')?.classList.add('over');
}

function prompts(): string {
  const s = get(), t = now(); const nudges = s.settings.nudges !== false; const list: string[] = [];
  const ro = rollovers(s, t);
  if (ro.length) list.push(`<div class="card banner warn"><div class="ico">${icon('warn', 18)}</div><div class="grow"><b>${ro.length} unfinished task${ro.length > 1 ? 's' : ''} from earlier</b><p>Decide for each: do it, move it or drop it.</p><button class="btn small" data-a="open-rollover">Review now</button></div></div>`);
  if (nudges) {
    const hour = new Date().getHours(), tomorrow = addDays(t, 1);
    if (hour >= 17 && !tasksOn(s, tomorrow).length && (s.tasks.length || s.projects.length) && !s.dismissed['plan-' + t]) list.push(banner('plan-' + t, 'moon', 'Plan tomorrow tonight', 'Ten minutes now means tomorrow starts with a clear schedule.', `<button class="btn small" data-a="plan-tomorrow">Plan tomorrow</button>`));
    const wk = reviewWeekKey(), d = dow(t);
    if ((d === 0 || d === 1) && (s.tasks.length || s.goals.length) && !s.reviews.some(r => r.week === wk) && !s.dismissed['rev-' + wk]) list.push(banner('rev-' + wk, 'list', 'Weekly review', 'Two minutes to see what worked, then set up next week.', `<button class="btn small" data-a="open-review" data-week="${wk}">Start review</button>`));
    const mk = reviewMonthKey(), dom = Number(t.slice(8)), last = daysInMonth(t);
    if ((dom <= 4 || dom >= last - 1) && s.projects.some(p => p.created <= addDays(t, -7)) && !s.monthReviews.some(r => r.month === mk) && !s.dismissed['mrev-' + mk]) list.push(banner('mrev-' + mk, 'calendar', 'Monthly review', "Check each project and choose next month's goals.", `<button class="btn small" data-a="open-mreview" data-month="${mk}">Start monthly review</button>`));
    const age = backupAge(), oldest = [...s.tasks.map(x => x.created), ...s.projects.map(x => x.created), ...s.goals.map(x => x.created)].sort()[0];
    if (oldest && oldest <= addDays(t, -7) && (age == null || age > 14) && !s.dismissed['bk-' + monthOf(t)]) list.push(banner('bk-' + monthOf(t), 'star', 'Back up your data', 'Everything lives only on this iPhone. Export a backup so you never lose your plans.', `<button class="btn small" data-a="export">Export backup</button>`));
    if (dow(t) === 1 && !s.dismissed['fresh-' + weekStart(t)]) list.push(banner('fresh-' + weekStart(t), 'sun', 'Fresh week', 'Mondays feel like a clean slate. Plan the week, then protect your top 3.'));
  }
  return list.slice(0, 2).join('');
}

export function top3Card(date: string): string {
  const s = get(), ids = s.dayPlans[date]?.top ?? [], ts = ids.map(id => s.tasks.find(t => t.id === id)).filter((t): t is NonNullable<typeof t> => !!t && !t.dropped);
  if (!ts.length) return `<div class="card"><div class="row"><div class="grow"><b>Your top 3</b><p class="sub">Choose the 3 things that make today a win.</p></div><button class="btn small" data-a="open-top" data-date="${date}">Pick</button></div></div>`;
  const done = ts.filter(t => t.done).length;
  return `<div class="card top3"><div class="row" style="margin-bottom:4px"><b class="grow">Your top 3</b><span class="muted small">${done}/${ts.length} done</span><button class="link" data-a="open-top" data-date="${date}">Edit</button></div>${ts.map((t, i) => taskRow(t)).join('')}${done === ts.length ? '<p class="note" style="margin-top:6px">Top 3 done. Everything else today is a bonus.</p>' : ''}</div>`;
}

/** The planner for one date: segmented Timeline / List, quick actions, and the schedule itself. */
export function scheduleCard(date: string): string {
  const s = get(), un = tasksOn(s, date).filter(t => !t.start && !t.done).length;
  return `<div class="card"><div class="dayhead"><div class="seg" style="flex:1;max-width:240px"><button class="${ui.dayView === 'timeline' ? 'on' : ''}" data-a="dayview" data-v="timeline">${'Timeline'}</button><button class="${ui.dayView === 'list' ? 'on' : ''}" data-a="dayview" data-v="list">List</button></div><button class="btn small" data-a="task-new" data-date="${date}">${icon('plus', 16)} Task</button></div>
  <div class="actions" style="margin:0 0 10px"><button class="btn small soft" data-a="autofit" data-date="${date}" ${un ? '' : 'disabled'}>${icon('wand', 16)} Auto-fit ${un ? `(${un})` : ''}</button><button class="btn small ghost" data-a="day-ics" data-date="${date}">${icon('calendar', 16)} Add to Calendar</button><button class="btn small ghost" data-a="open-routine">${icon('moon', 16)} Routine</button></div>
  ${ui.dayView === 'timeline' ? timeline(date) : dayList(date)}</div>`;
}

function habitsToday(): string {
  const s = get(), t = now(); const hs = activeHabits().filter(h => { const st = habitStats(s, h, t); return st.dueToday || st.doneToday; });
  if (!hs.length) return '';
  const done = hs.filter(h => habitStats(s, h, t).doneToday).length;
  return `<p class="sect">Habits <span class="muted" style="text-transform:none;letter-spacing:0">${done}/${hs.length} done</span></p>${hs.filter(h => s.settings.showCompleted !== false || !habitStats(s, h, t).doneToday).map(habitPill).join('')}`;
}
function energyStrip(): string {
  const s = get(), h = new Date().getHours(), cur = s.energy.find(e => e.date === now() && e.hour === h)?.level;
  return `<div class="card"><b>How is your energy right now?</b><p class="sub">Optional. A few check-ins reveal your best hours for hard work.</p><div class="energy" style="margin-top:10px">${['😴', '😐', '🙂', '😄', '⚡'].map((e, i) => `<button class="${cur === i + 1 ? 'on' : ''}" data-a="energy" data-v="${i + 1}" aria-label="Energy ${i + 1} of 5">${e}</button>`).join('')}</div></div>`;
}

export function viewToday(): string {
  const s = get(), t = now(), score = dayScore(s, t), ts = tasksOn(s, t), done = ts.filter(x => x.done).length;
  const plannedMin = ts.reduce((n, x) => n + (x.estimate || 30), 0);
  const empty = !s.projects.length && !s.tasks.length && !s.goals.length;
  let h = `<div class="topbar"><div style="min-width:0"><p class="eyebrow">${s.settings.name ? esc(s.settings.name) + ' · ' : ''}${fmtDay(t)}</p><h1>${greeting()}</h1></div><div class="row" style="gap:2px"><button class="iconbtn add" data-a="task-new" data-date="${t}" aria-label="Add task">${icon('plus', 22)}</button><button class="iconbtn" data-a="open-prefs" aria-label="Preferences">${icon('sliders', 24)}</button></div></div>`;
  h += timerBar();
  if (empty) return h + `<div class="card empty"><div class="big">${icon('flag', 30)}</div><h2>Let's plan your first win</h2><p>Start with a project (a goal with a deadline), or just add today's tasks. Stride turns them into a monthly, weekly and daily plan.</p><button class="btn block" data-a="new-project">${icon('plus', 18)} Start a project</button><button class="btn soft block" data-a="task-new" data-date="${t}">Add a task for today</button><button class="btn ghost block" data-a="open-routine">Set up my daily routine</button></div>`;
  h += `<div class="card summary">${ring(score ?? 0, 66, 8, score == null ? '–' : pct(score))}<div class="grow"><b>${ts.length ? `${done} of ${ts.length} tasks done` : 'No tasks planned today'}</b><p>${ts.length ? `${fmtDur(plannedMin)} planned` : 'Add tasks or pick from your weekly plan.'}${score != null && score >= 1 ? ' · all done 🎉' : ''}</p></div></div>`;
  h += prompts() + openLapseCards();
  h += top3Card(t);
  h += habitsToday();
  h += `<p class="sect">Today's schedule</p>${scheduleCard(t)}`;
  h += energyStrip();
  return h;
}

reg({
  'dayview': el => { ui.dayView = el.dataset.v as 'timeline' | 'list'; render(); },
  'autofit': el => { const r = runAutoFit(el.dataset.date!); toast(r.placed ? `Placed ${r.placed} task${r.placed > 1 ? 's' : ''}${r.unplaced ? `, ${r.unplaced} did not fit` : ''}` : 'Nothing fit. Shorten tasks or free up time.'); },
  'day-ics': el => { const r = dayICS(get(), el.dataset.date!); if (!r.count) return toast('No timed tasks to export yet'); download(`stride-${el.dataset.date}.ics`, 'text/calendar', r.text); toast(`${r.count} events exported. Open the file to add them to Calendar.`); },
  'energy': el => { logEnergy(Number(el.dataset.v)); toast('Logged. Thanks.'); },
  'plan-tomorrow': () => { ui.tab = 'plan'; ui.planMode = 'day'; ui.planDate = addDays(now(), 1); render(); },
  'dismiss': el => { mutate(x => { x.dismissed[el.dataset.id!] = true; }); },
});
export { backlog, fmtWeekday, parse, proj, projColor };
