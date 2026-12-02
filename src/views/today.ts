import { addDays, daysInMonth, dow, fmtDay, fmtWeekday, monthOf, parse, weekStart } from '../dates';
import { runAutoFit, logEnergy, extendDue, finishToday, dropTask, startNow, setPriority, setRanks, clearRanks } from '../actions';
import { activeOn, byToday, dayCommitments, hasManualOrder, nextUp, taskEnd, taskStart } from '../engine/window';
import { dayScore } from '../engine/analytics';
import { tasksOn } from '../engine/planning';
import { fmtDur } from '../engine/schedule';
import { habitStats } from '../engine/streaks';
import { dayICS, saveFile } from '../ics';
import { get, mutate } from '../store';
import { backupAge } from '../sheets/prefs';
import { reviewMonthKey, reviewWeekKey } from '../sheets/review';
import { timeline } from '../ui/timeline';
import { taskRow } from '../ui/tasks';
import { CAP, esc, icon, moreBtn, now, pct, proj, projColor, reg, render, ring, toast, ui } from '../ui/core';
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
  return list.slice(0, 1).join('');
}

/** What to do on a date, split by urgency: overdue, finish today, in progress (plus anything already done). */
function sections(date: string) {
  const s = get(), today = now(), items = activeOn(s, date, today), open = items.filter(t => !t.done), by = byToday(s);
  const overdue = open.filter(t => taskEnd(s, t) < date).sort(by);
  const dueToday = open.filter(t => taskEnd(s, t) === date && !overdue.includes(t)).sort(by);
  const going = open.filter(t => !overdue.includes(t) && !dueToday.includes(t)).sort(by);
  const done = items.filter(t => t.done);
  return { overdue, dueToday, going, done, open };
}
const odActions = (t: { id: string }) => `<div class="odrow"><div class="chips"><button class="chip on" data-a="od-today" data-id="${t.id}">Finish today</button><button class="chip" data-a="od-ext" data-id="${t.id}" data-v="1">+1 day</button><button class="chip" data-a="od-ext" data-id="${t.id}" data-v="7">+1 week</button><button class="chip" data-a="task-edit" data-id="${t.id}">Pick date</button><button class="chip" data-a="od-drop" data-id="${t.id}">Drop</button></div></div>`;

/** The day as a simple checklist. The first three open items get a star when there are more than three. */
export function todoList(date: string): string {
  const s = get(), sec = sections(date), showDone = s.settings.showCompleted !== false;
  if (!sec.open.length && !sec.done.length) return '<p class="muted center" style="padding:16px 0">Nothing to do on this day.</p>';
  const order = [...sec.overdue, ...sec.dueToday, ...sec.going], star = new Set(order.length > 3 ? order.slice(0, 3).map(t => t.id) : []);
  const block = (key: string, title: string, tone: string, ts: typeof sec.open, withActions = false) => {
    if (!ts.length) return '';
    const manual = hasManualOrder(ts), sortable = ts.length > 1, cap = ui.expanded.has(`today:${date}:${key}`) ? Infinity : CAP.today, shown = ts.slice(0, cap), hidden = ts.length - shown.length;
    return `<div class="sec-h ${tone}" style="margin-top:12px"><b>${title}</b><span class="muted small">${manual ? `<button class="link" data-a="sort-auto" data-ids="${ts.map(t => t.id).join(',')}">Sort by priority</button> · ` : ''}${ts.length}</span></div>
      <div data-sort-group="${key}">${shown.map(t => taskRow(t, { star: star.has(t.id), edit: true, sort: sortable, extra: withActions ? odActions(t) : '' })).join('')}</div>${hidden ? moreBtn(`today:${date}:${key}`, hidden) : ''}`;
  };
  return `${star.size ? `<p class="hint" style="margin:0">Start with the starred items.${sec.open.length > 1 ? ' Drag ⋮⋮ to change the order.' : ''}</p>` : ''}
    ${block('overdue', 'Overdue', 'bad', sec.overdue, true)}${block('today', date === now() ? 'Finish today' : 'Due this day', 'warn', sec.dueToday)}${block('going', 'In progress', '', sec.going)}
    ${showDone && sec.done.length ? `<div class="sec-h" style="margin-top:12px"><b>Done</b><span class="muted small">${sec.done.length}</span></div>${sec.done.map(t => taskRow(t)).join('')}` : ''}`;
}

/** One card for a date: To-do (simple) or Time blocks (the 24-hour timeline). */
export function scheduleCard(date: string): string {
  const s = get(), un = activeOn(s, date, now()).filter(t => !t.start && !t.done).length;
  return `<div class="card"><div class="dayhead"><div class="seg" style="flex:1;max-width:260px"><button class="${ui.dayView === 'list' ? 'on' : ''}" data-a="dayview" data-v="list">To-do</button><button class="${ui.dayView === 'timeline' ? 'on' : ''}" data-a="dayview" data-v="timeline">Time blocks</button></div><button class="btn small" data-a="task-new" data-date="${date}">${icon('plus', 16)} Task</button></div>
  ${ui.dayView === 'timeline' ? `<div class="actions" style="margin:0 0 10px"><button class="btn small soft" data-a="autofit" data-date="${date}" ${un ? '' : 'disabled'}>${icon('wand', 14)} Auto-fit ${un ? `(${un})` : ''}</button><button class="btn small ghost" data-a="day-ics" data-date="${date}">${icon('calendar', 14)} Add to Calendar</button><button class="btn small ghost" data-a="open-routine">${icon('moon', 14)} Routine</button></div>${timeline(date)}` : todoList(date)}</div>`;
}

/** When nothing is open today: show what starts next and let the user start it early. */
function nextUpCard(): string {
  const s = get(), t = now(); if (sections(t).open.length) return '';
  const nx = nextUp(s, t); if (!nx) return '';
  return `<div class="card nextup"><div class="eyebrow">Next up · starts ${fmtDay(taskStart(nx))}</div><div class="title" style="margin-top:2px">${esc(nx.title)}</div><p class="sub">${labelText(nx)}</p><div class="row" style="margin-top:10px"><button class="btn small" data-a="start-early" data-id="${nx.id}">Start early</button></div></div>`;
}
const labelText = (t: Parameters<typeof taskEnd>[1]) => `Finish by ${fmtDay(taskEnd(get(), t))}`;

function habitsToday(): string {
  const s = get(), t = now(); const hs = activeHabits().filter(h => { const st = habitStats(s, h, t); return st.dueToday || st.doneToday; });
  if (!hs.length) return '';
  const done = hs.filter(h => habitStats(s, h, t).doneToday).length;
  return `<p class="sect">Habits <span class="muted" style="text-transform:none;letter-spacing:0">${done}/${hs.length} done</span></p>${hs.filter(h => s.settings.showCompleted !== false || !habitStats(s, h, t).doneToday).map(habitPill).join('')}`;
}
export function energyStrip(): string {
  const s = get(), h = new Date().getHours(), cur = s.energy.find(e => e.date === now() && e.hour === h)?.level;
  return `<div class="card"><b>How is your energy right now?</b><p class="sub">Optional. A few check-ins reveal your best hours for hard work.</p><div class="energy" style="margin-top:10px">${['😴', '😐', '🙂', '😄', '⚡'].map((e, i) => `<button class="${cur === i + 1 ? 'on' : ''}" data-a="energy" data-v="${i + 1}" aria-label="Energy ${i + 1} of 5">${e}</button>`).join('')}</div></div>`;
}

export function viewToday(): string {
  const s = get(), t = now(), score = dayScore(s, t), cm = dayCommitments(s, t, t), done = cm.filter(c => c.done).length, sec = sections(t);
  const going = sec.going.length, plannedMin = sec.open.filter(x => taskEnd(s, x) <= t).reduce((n, x) => n + (x.estimate || 30), 0);
  const empty = !s.projects.length && !s.tasks.length && !s.goals.length;
  let h = `<div class="topbar"><div style="min-width:0"><p class="eyebrow">${s.settings.name ? esc(s.settings.name) + ' · ' : ''}${fmtDay(t)}</p><h1>${greeting()}</h1></div><div class="row" style="gap:2px"><button class="iconbtn add" data-a="task-new" data-date="${t}" aria-label="Add task">${icon('plus', 22)}</button><button class="iconbtn" data-a="open-prefs" aria-label="Preferences">${icon('sliders', 24)}</button></div></div>`;
  h += timerBar();
  if (empty) return h + `<div class="card empty"><div class="big">${icon('flag', 30)}</div><h2>Start with one project</h2><p>Name it, set a final deadline, then write the work to be done with a start date and an end date for each. Today fills itself from those dates.</p><button class="btn block" data-a="new-project">${icon('plus', 18)} Create a project</button><button class="btn soft block" data-a="task-new" data-date="${t}">Or add a task for today</button></div>`;
  h += `<div class="card summary">${ring(score ?? 0, 66, 8, score == null ? '–' : pct(score))}<div class="grow"><b>${cm.length ? `${done} of ${cm.length} done today` : sec.open.length ? 'Nothing due today' : 'Nothing planned today'}</b><p>${score != null && score >= 1 ? (going ? `Today's deadlines are done 🎉 · ${going} more in progress` : 'All done 🎉') : going ? `${going} more in progress` : cm.length ? `${fmtDur(plannedMin)} to finish` : 'Add a task, or give your work a start date.'}</p></div></div>`;
  h += nextUpCard();
  h += `<p class="sect">Today</p>${scheduleCard(t)}`;
  h += prompts() + openLapseCards() + habitsToday();
  return h;
}

reg({
  'dayview': el => { ui.dayView = el.dataset.v as 'timeline' | 'list'; render(); },
  'autofit': el => { const r = runAutoFit(el.dataset.date!); toast(r.placed ? `Placed ${r.placed} task${r.placed > 1 ? 's' : ''}${r.unplaced ? `, ${r.unplaced} did not fit` : ''}` : 'Nothing fit. Shorten tasks or free up time.'); },
  'day-ics': el => { const r = dayICS(get(), el.dataset.date!); if (!r.count) return toast('No timed tasks to export yet'); saveFile(`stride-${el.dataset.date}.ics`, 'text/calendar', r.text).then(x => { if (x !== 'cancelled') toast(`${r.count} events ready. Open the file to add them to Calendar.`); }); },
  'energy': el => { logEnergy(Number(el.dataset.v)); toast('Logged. Thanks.'); },
  'start-early': el => { startNow(el.dataset.id!); toast('Started. It is on your list now.'); },
  'show-more': el => { ui.expanded.add(el.dataset.key!); render(); },
  'prio-open': el => { ui.prioOpen = ui.prioOpen === el.dataset.id ? '' : el.dataset.id!; render(); },
  'prio-set': el => { ui.prioOpen = ''; const id = el.dataset.id!, v = el.dataset.v as 'must' | 'should' | 'could'; setPriority(id, v); toast(`Priority: ${({ must: 'High', should: 'Medium', could: 'Low' })[v]}`); },
  'sort-auto': el => { clearRanks(String(el.dataset.ids).split(',')); toast('Sorted by finish date, then priority'); },
  'od-today': el => { finishToday(el.dataset.id!); toast('Due today. You can do this.'); },
  'od-ext': el => { extendDue(el.dataset.id!, Number(el.dataset.v)); toast(`Finish date moved by ${el.dataset.v === '7' ? 'a week' : 'a day'}`); },
  'od-drop': el => { dropTask(el.dataset.id!); },
  'plan-tomorrow': () => { ui.tab = 'plan'; ui.planMode = 'day'; ui.planDate = addDays(now(), 1); render(); },
  'dismiss': el => { mutate(x => { x.dismissed[el.dataset.id!] = true; }); },
});
export { fmtWeekday, parse, proj, projColor, setRanks };
