import { addDays, DOW_NAMES, dow, fmtShort, diffDays, keyOf, monthOf, parse, today as todayFn, weekStart } from './dates';
import { dayRate, insightLine, topBlocker, weekRate } from './engine/insights';
import { FORMATION_DAYS, freezesLeft, habitStats, MILESTONES, openLapses } from './engine/streaks';
import { download, habitICS } from './ics';
import { ICON_NAMES, icon } from './icons';
import { SCIENCE } from './science';
import { get, mutate, replace, uid } from './store';
import { emptyState, type Goal, type Habit, type Milestone, type Schedule } from './types';

const ANCHORS = ['I pour my morning coffee', 'I brush my teeth', 'I sit down at my desk', 'I finish dinner', 'I get into bed', 'I get home'];
const REASONS = ['Too tired', 'Forgot', 'Too busy', 'Too hard', 'Felt unwell', 'Lost motivation'];
const MAX_ACTIVE = 3;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const k = (id: string, d: string) => `${id}|${d}`;
const active = () => get().goals.filter(g => !g.archived);
const habits = () => active().filter((g): g is Habit => g.type === 'habit');
const miles = () => active().filter((g): g is Milestone => g.type === 'milestone');
const stripLead = (s: string) => s.replace(/^(i am|i'm|a|an)\s+/i, '').trim();
const pref = (key: 'showCompleted' | 'nudges') => get().settings[key] !== false;
const num = (n: number) => String(Math.round(n * 100) / 100);
const pctText = (p: number) => `${Math.round(p * 100)}%`;

// ---------- UI state ----------
interface Draft {
  icon: string; title: string; rem: boolean; time: string;
  period: 'day' | 'week' | 'date'; target: string; unit: string;
  sched: 'daily' | 'days'; days: number[]; times: number;
  deadline: string; steps: string[];
  stick: boolean; identity: string; tiny: string; anchor: string; obstacle: string; plan: string;
}
type Sheet =
  | { kind: 'new'; d: Draft } | { kind: 'detail'; id: string } | { kind: 'prefs' }
  | { kind: 'progress' } | { kind: 'review' } | { kind: 'science' } | { kind: 'lapse'; id: string; date: string };
const blank = (first: boolean): Draft => ({
  icon: 'heart', title: '', rem: false, time: '08:00', period: 'day', target: '', unit: '', sched: 'daily', days: [1, 3, 5], times: 3,
  deadline: '', steps: ['', '', ''], stick: first, identity: '', tiny: '', anchor: '', obstacle: '', plan: '',
});
let sheet: Sheet | null = null;
let openPlan = new Set<string>();
let toastTimer: number | undefined;
let lastSheetKey = '';
let curAnim = false;
const root = () => document.getElementById('app')!;
const now = () => todayFn();

export function toast(msg: string) {
  const el = document.getElementById('toast')!; el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => el.classList.remove('show'), 3200);
}

// ---------- small components ----------
const ring = (pct: number, size = 56, stroke = 6, inner = '') => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg" stroke-width="${stroke}" fill="none"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, pct))}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><span>${inner}</span></div>`;
};
const bar = (pct: number) => `<div class="bar ${pct >= 0.75 ? 'near' : ''}"><i style="width:${Math.round(pct * 100)}%"></i></div>`;
const msUnit = (m: Milestone) => (m.unit ? ' ' + esc(m.unit) : '');
const msPct = (m: Milestone) => (m.target > 0 ? Math.min(1, m.current / m.target) : m.steps.length ? m.steps.filter(s => s.done).length / m.steps.length : 0);
const toggle = (on: boolean, attrs: string, label: string) => `<button type="button" class="toggle ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${attrs}><i></i></button>`;

function bigRing(pct: number, caption: string): string {
  const size = 236, stroke = 14, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<div class="bigring" data-a="open-progress" role="button" aria-label="Open progress">
    <svg class="r" width="${size}" height="${size}"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c9c9d6"/></linearGradient></defs>
    <circle class="trk" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"/>
    <circle class="arc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#rg)" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, pct))}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>
    <div class="mid"><span class="chk">${icon('check', 34)}</span><span class="pct">${Math.round(pct * 100)}%</span><span class="lbl">Goals Achieved</span><span class="cap">${esc(caption)}</span></div></div>`;
}

// ---------- Today ----------
const banner = (id: string, ic: string, t: string, body: string) =>
  `<div class="card banner"><div class="ico">${ic}</div><div><b>${t}</b><p>${body}</p></div><button class="x" data-a="dismiss" data-id="${id}" aria-label="Dismiss">✕</button></div>`;

function freshStart(): string {
  if (!pref('nudges')) return '';
  const t = now(), d = parse(t), s = get();
  const wk = `fresh-w-${weekStart(t)}`, mo = `fresh-m-${monthOf(t)}`;
  if (d.getMonth() === 0 && d.getDate() <= 7 && !s.dismissed[`fresh-y-${d.getFullYear()}`]) return banner(`fresh-y-${d.getFullYear()}`, '🌅', 'A new year, a clean page', 'Pick one goal that matters most and make it tiny.');
  if (d.getDate() === 1 && !s.dismissed[mo]) return banner(mo, '🌱', 'Fresh month', 'New-month energy is real. Is there a goal to start or reset?');
  if (dow(t) === 1 && !s.dismissed[wk]) return banner(wk, '✨', 'Fresh week', 'Mondays feel like a clean slate. Great day to begin or recommit.');
  return '';
}
function reviewBanner(): string {
  if (!pref('nudges')) return '';
  const t = now(); const wk = dow(t) === 0 ? weekStart(t) : weekStart(addDays(weekStart(t), -1));
  const due = (dow(t) === 0 || dow(t) === 1) && active().length > 0;
  if (!due || get().reviews.some(r => r.week === wk) || get().dismissed['rev-' + wk]) return '';
  return `<div class="card banner"><div class="ico">📝</div><div><b>Weekly check-in</b><p>Two minutes to notice what worked and tweak one thing.</p><button class="btn small" data-a="open-review">Start check-in</button></div><button class="x" data-a="dismiss" data-id="rev-${wk}" aria-label="Dismiss">✕</button></div>`;
}
function lapseCards(): string {
  const s = get(); let out = '';
  for (const h of habits()) {
    const open = openLapses(s, h, now());
    if (!open.length) continue;
    const d = open[0], label = d === addDays(now(), -1) ? 'yesterday' : fmtShort(d);
    out += `<div class="card lapse"><b>${esc(h.title)} slipped ${label}.</b><p class="muted">That's completely normal. One miss barely dents a habit. The aim is to not miss twice.</p><div class="row"><button class="btn small primary" data-a="open-lapse" data-id="${h.id}" data-date="${d}">What got in the way?</button><button class="btn small ghost" data-a="lapse-skip" data-id="${h.id}" data-date="${d}">Move on</button></div></div>`;
  }
  return out;
}

function habitSub(h: Habit, st: ReturnType<typeof habitStats>): string {
  const base = h.target ? `${num(st.valueToday)}/${num(h.target)}${h.unit ? ' ' + h.unit : ''}`
    : h.schedule.kind === 'weekly' ? `${st.weekDone}/${st.weekTarget} this week`
    : h.anchor ? `After ${h.anchor}${h.time ? ' · ' + h.time : ''}` : h.time ? `Daily · ${h.time}` : 'Daily';
  return base + (st.current > 1 ? ` · 🔥 ${st.current}${st.unit === 'week' ? 'w' : ''}` : '');
}
function habitPill(h: Habit): string {
  const st = habitStats(get(), h, now());
  const done = st.doneToday;
  const act = done ? icon('check', 22) : h.target ? pctText(st.progress) : '<span class="circ"></span>';
  const actName = done ? 'Undo' : h.target ? `Add ${h.step || 1}${h.unit ? ' ' + h.unit : ''}` : 'Mark done';
  const note = !done && st.neverTwice
    ? `<div class="pnote">Never miss twice: <button class="link" data-a="tiny" data-id="${h.id}">do the tiny version</button></div>`
    : !done && openPlan.has(h.id) && h.woop.obstacle
      ? `<div class="pnote">If ${esc(h.woop.obstacle)}, then ${esc(h.woop.plan)}.</div>` : '';
  return `<div class="pwrap"><div class="pill ${done ? 'done' : ''}" style="--p:${st.progress}">
    <div class="fill"></div>
    <button class="pill-main" data-a="open-detail" data-id="${h.id}"><span class="pico">${icon(h.icon, 24, h.area)}</span><span class="ptxt"><b>${esc(h.title)}</b><small>${esc(habitSub(h, st))}</small></span></button>
    <button class="pill-act" data-a="${done ? 'undo' : h.target ? 'add' : 'toggle'}" data-id="${h.id}" aria-label="${actName}: ${esc(h.title)}">${act}</button>
  </div>${note}</div>`;
}
function milestonePill(m: Milestone): string {
  const p = msPct(m), done = p >= 1;
  const sub = m.target > 0 ? `${num(m.current)}/${num(m.target)}${msUnit(m)} · due ${fmtShort(m.deadline)}` : `due ${fmtShort(m.deadline)}`;
  return `<div class="pwrap"><div class="pill ${done ? 'done' : ''}" style="--p:${p}"><div class="fill"></div>
    <button class="pill-main" data-a="open-detail" data-id="${m.id}"><span class="pico">${icon(m.icon, 24, m.area)}</span><span class="ptxt"><b>${esc(m.title)}</b><small>${esc(sub)}</small></span></button>
    <button class="pill-act" data-a="open-detail" data-id="${m.id}" aria-label="Open ${esc(m.title)}">${done ? icon('check', 22) : pctText(p)}</button></div></div>`;
}

function viewToday(): string {
  const s = get(), hs = habits(), ms = miles(), t = now();
  const sts = hs.map(h => ({ h, st: habitStats(s, h, t) }));
  const due = sts.filter(x => x.st.dueToday || x.st.doneToday);
  const open = due.filter(x => !x.st.doneToday).length;
  let pct = 0, caption = '';
  if (due.length) {
    pct = due.reduce((a, x) => a + x.st.progress, 0) / due.length;
    const nm = s.settings.name ? `, ${s.settings.name}` : '';
    caption = open === 0 ? 'All done. Rest easy 🎉' : open === 1 ? 'One tiny step left' : pct >= 0.5 ? `Keep going${nm}!` : 'Small steps count';
  } else if (ms.length) { pct = ms.reduce((a, m) => a + msPct(m), 0) / ms.length; caption = 'Overall progress'; }
  else caption = 'Start with one small goal';

  let h = `<div class="topbar"><button class="iconbtn" data-a="open-prefs" aria-label="Preferences">${icon('gear', 24)}</button><h1>Your Goals</h1><button class="iconbtn" data-a="open-progress" aria-label="Progress">${icon('sliders', 24)}</button></div>`;
  h += `<div class="hero">${bigRing(pct, caption)}</div>`;
  h += freshStart() + reviewBanner() + lapseCards();

  const showDone = pref('showCompleted');
  const habitPills = due.filter(x => showDone || !x.st.doneToday).sort((a, b) => Number(a.st.doneToday) - Number(b.st.doneToday)).map(x => habitPill(x.h)).join('');
  const msPills = ms.filter(m => showDone || msPct(m) < 1).map(milestonePill).join('');
  const rest = sts.filter(x => !x.st.dueToday && !x.st.doneToday);
  if (!hs.length && !ms.length) {
    h += `<div class="panel"><div class="none"><b>No goals yet</b><p>Research says fewer, smaller goals beat long lists. Pick one thing you can do in two minutes.</p></div></div>`;
  } else {
    h += `<div class="panel">${habitPills}${msPills}${!habitPills && !msPills ? '<div class="none">Nothing to show. Completed goals are hidden in Preferences.</div>' : ''}</div>`;
    if (rest.length) h += `<p class="empty-hint">${rest.map(x => esc(x.h.title)).join(', ')}: not scheduled today. Rest is part of the plan.</p>`;
  }
  return h;
}

// ---------- Progress ----------
function heatmap(): string {
  const t = now(); const start = addDays(weekStart(t), -7 * 11);
  let cells = '';
  for (let c = 0; c < 12; c++) {
    cells += '<div class="col">';
    for (let r = 0; r < 7; r++) {
      const d = addDays(start, c * 7 + r);
      if (d > t) { cells += '<i class="cell future"></i>'; continue; }
      const v = dayRate(get(), d);
      const lvl = v === null ? 0 : v === 0 ? 1 : v < 0.5 ? 2 : v < 1 ? 3 : 4;
      cells += `<i class="cell l${lvl}" title="${fmtShort(d)}"></i>`;
    }
    cells += '</div>';
  }
  return `<div class="heat">${cells}</div><div class="legend">Less <i class="cell l1"></i><i class="cell l2"></i><i class="cell l3"></i><i class="cell l4"></i> More</div>`;
}
function progressSheet(): string {
  const s = get(), t = now(), hs = habits(), wr = weekRate(s, t);
  const stats = hs.map(h => habitStats(s, h, t));
  const total = stats.reduce((n, x) => n + x.total, 0);
  const comebacks = stats.reduce((n, x) => n + x.comebacks, 0);
  const best = Math.max(0, ...stats.map(x => x.longest));
  const votes: Record<string, number> = {};
  hs.forEach((h, i) => { if (h.identity && stats[i].total) votes[h.identity] = (votes[h.identity] || 0) + stats[i].total; });
  const blk = topBlocker(s);
  return sheetFrame('Progress', `
  <div class="card summary">${ring(wr.pct, 64, 7, pctText(wr.pct))}<div><b>Last 7 days</b><p>${num(wr.done)} of ${wr.due} planned check-ins</p></div></div>
  <div class="card insight">💡 ${esc(insightLine(s, t))}</div>
  <div class="stats"><div class="stat"><b>${total}</b><span>total check-ins</span></div><div class="stat"><b>${best}</b><span>best streak</span></div><div class="stat"><b>${comebacks}</b><span>comebacks</span></div></div>
  <p class="muted center small">Comebacks matter most: they measure resilience, not perfection.</p>
  <h3 class="sect">Last 12 weeks</h3><div class="card">${heatmap()}</div>
  ${Object.keys(votes).length ? `<h3 class="sect">Votes for who you're becoming</h3><div class="card">${Object.entries(votes).map(([i, n]) => `<div class="vote"><span>${esc(i)}</span><b>${n}</b></div>`).join('')}</div>` : ''}
  ${blk ? `<div class="card"><b>Most common blocker</b><p class="muted">${esc(blk)}. Make sure your if-then plan covers it.</p></div>` : ''}
  <button class="btn ghost block" data-a="open-review">Weekly check-in</button>`);
}

// ---------- Sheets ----------
function sheetFrame(title: string, body: string, footer = '', o: { left?: string; right?: string; short?: boolean } = {}) {
  const left = o.left ?? '<span></span>', right = o.right ?? '<button class="link" data-a="close">Close</button>';
  return `<div class="sheet-wrap ${curAnim ? 'anim' : ''} ${o.short ? 'short' : ''}"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-head"><div class="l">${left}</div><b>${title}</b><div class="r">${right}</div></div><div class="sheet-body">${body}</div>${footer ? `<div class="sheet-foot">${footer}</div>` : ''}</div></div>`;
}
const chips = (field: string, opts: string[]) => `<div class="chips">${opts.map(o => `<button type="button" class="chip" data-a="chip" data-field="${field}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
const input = (field: string, v: string, ph: string, extra = '') => `<input data-field="${field}" value="${esc(v)}" placeholder="${esc(ph)}" ${extra}/>`;

function newGoalSheet(d: Draft): string {
  const isDate = d.period === 'date';
  const per = d.period === 'week' ? 'session' : 'day';
  const body = `
  <p class="sec">Select an icon</p>
  <div class="icons">${ICON_NAMES.map(n => `<button type="button" class="ic ${d.icon === n ? 'on' : ''}" data-a="icon" data-v="${n}" aria-label="${n}">${icon(n, 24)}</button>`).join('')}</div>
  <p class="sec">Describe your goal</p>
  ${input('title', d.title, 'Title', 'class="big-in" maxlength="60" enterkeyhint="done"')}
  <div class="group">
    <div class="grow-row"><span>Reminders</span>${toggle(d.rem, 'data-a="rem-toggle"', 'Reminders')}</div>
    ${d.rem ? `<div class="grow-row"><span>Time</span><input type="time" data-field="time" value="${esc(d.time)}" style="width:150px"/></div>` : ''}
  </div>
  ${d.rem ? `<p class="hint">After you create it, open the goal and tap “Add reminders to Calendar”. iPhone Calendar alerts work even when the app is closed.</p>` : ''}
  <div class="group">
    <div class="grow-row col"><span>Goal period</span><div class="seg">${([['day', 'Day-long'], ['week', 'Weekly'], ['date', 'Until a date']] as const).map(([v, l]) => `<button type="button" class="${d.period === v ? 'on' : ''}" data-a="period" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="grow-row col"><span>Goal value${isDate ? '' : ' <small class="muted">(optional)</small>'}</span>
      <div class="two">${input('target', d.target, isDate ? 'Target e.g. 10' : 'Amount e.g. 3000', 'inputmode="decimal"')}${input('unit', d.unit, isDate ? 'Unit e.g. km' : `Unit / ${per}`)}</div></div>
    ${d.period === 'day' ? `<div class="grow-row col"><span>Frequency</span><div class="seg">${([['daily', 'Every day'], ['days', 'Set days']] as const).map(([v, l]) => `<button type="button" class="${d.sched === v ? 'on' : ''}" data-a="sched" data-v="${v}">${l}</button>`).join('')}</div>
      ${d.sched === 'days' ? `<div class="chips">${DOW_NAMES.map((n, i) => `<button type="button" class="chip ${d.days.includes(i) ? 'on' : ''}" data-a="day" data-v="${i}">${n}</button>`).join('')}</div>` : ''}</div>` : ''}
    ${d.period === 'week' ? `<div class="grow-row"><span>Frequency</span><div class="stepper"><button type="button" data-a="times" data-v="-1" aria-label="Fewer">−</button><b>${d.times}× a week</b><button type="button" data-a="times" data-v="1" aria-label="More">＋</button></div></div>` : ''}
    ${isDate ? `<div class="grow-row"><span>Deadline</span><input type="date" data-field="deadline" value="${esc(d.deadline)}" min="${now()}" style="width:170px"/></div>` : ''}
  </div>
  ${isDate ? `<p class="sec">Break it into steps</p><p class="hint">Big goals feel far away. Small steps make the next move obvious.</p>
    <div class="group" style="padding:6px 8px">${d.steps.map((x, i) => `<div class="grow-row" style="border:0;padding:6px 8px">${input('step' + i, x, i === 0 ? 'e.g. Run 2 km without stopping' : 'Optional')}</div>`).join('')}</div>` : ''}
  <button type="button" class="group grow-row tap" data-a="stick-toggle" aria-expanded="${d.stick}"><span><b>Make it stick</b><br><small class="muted">Science-backed boosters: cue, tiny version, if-then plan</small></span><span class="rv" style="transform:rotate(${d.stick ? 90 : 0}deg)">${icon('chev', 20)}</span></button>
  ${d.stick ? `<div class="group" style="padding:6px 18px 14px">
    <label class="field">Who are you becoming?${input('identity', d.identity, 'e.g. a runner')}</label>
    ${d.period !== 'date' ? `<label class="field">Tiny version, under 2 minutes${input('tiny', d.tiny, 'e.g. Put on my running shoes')}</label>
    <label class="field">After I…${input('anchor', d.anchor, 'pour my morning coffee')}</label>${chips('anchor', ANCHORS)}` : ''}
    <label class="field">What's most likely to get in the way?${input('obstacle', d.obstacle, 'e.g. I feel too tired')}</label>${chips('obstacle', ['I feel too tired', "I don't have time", 'I forget', 'I lose motivation'])}
    <label class="field">If that happens, I will…${input('plan', d.plan, 'e.g. do just the tiny version')}</label></div>` : ''}`;
  return sheetFrame('New Goal', body, '', { left: '<button class="link dim" data-a="close">Cancel</button>', right: '<button class="link" data-a="create">Create</button>' });
}

function collect() {
  if (!sheet || sheet.kind !== 'new') return;
  const d = sheet.d;
  document.querySelectorAll<HTMLInputElement>('.sheet input[data-field]').forEach(el => {
    const f = el.dataset.field!, v = el.value.trim();
    if (f.startsWith('step')) d.steps[Number(f.slice(4))] = v; else (d as any)[f] = v;
  });
}
function niceStep(t: number): number {
  const raw = t / 8, mag = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find(x => x * mag >= raw) ?? 10) * mag;
}
function createGoal(d: Draft): string | null {
  if (!d.title.trim()) return 'Give your goal a title';
  const target = Number(d.target);
  if (d.target && !(target > 0)) return 'Goal value must be above 0';
  if (d.period === 'date') {
    if (!(target > 0)) return 'Enter a target number';
    if (!d.deadline) return 'Pick a deadline';
  }
  if (d.obstacle.trim() && !d.plan.trim()) return 'Add what you will do if that happens';
  if (d.period === 'day' && d.sched === 'days' && !d.days.length) return 'Pick at least one day';
  const base = { id: uid(), identity: d.identity.trim(), area: 'Health', icon: d.icon, created: now(), woop: { wish: d.title.trim(), outcome: '', obstacle: d.obstacle.trim(), plan: d.plan.trim() } };
  let g: Goal;
  if (d.period === 'date') {
    g = { ...base, type: 'milestone', title: d.title.trim(), target, unit: d.unit.trim(), current: 0, deadline: d.deadline, log: [],
      steps: [{ id: uid(), text: 'Define my goal', done: true, endowed: true }, ...d.steps.filter(x => x.trim()).map(x => ({ id: uid(), text: x.trim(), done: false }))] };
  } else {
    const schedule: Schedule = d.period === 'week' ? { kind: 'weekly', times: d.times } : d.sched === 'daily' ? { kind: 'daily' } : { kind: 'days', days: [...d.days].sort() };
    g = { ...base, type: 'habit', title: d.title.trim(), tiny: d.tiny.trim() || 'Just 2 minutes', anchor: d.anchor.trim(), time: d.rem ? d.time || null : null, schedule,
      ...(target > 0 ? { target, unit: d.unit.trim(), step: niceStep(target) } : {}) };
  }
  sheet = null;
  mutate(s => { s.goals.push(g); });
  toast(g.type === 'habit' ? "You're set. Today is day 1." : 'Goal created. Step one is already done ✓');
  return null;
}

function detailSheet(id: string): string {
  const g = get().goals.find(x => x.id === id); if (!g) return '';
  const s = get(), t = now();
  const plan = g.woop.obstacle ? `<div class="card"><b>Your if-then plan</b><p>If <b>${esc(g.woop.obstacle)}</b>, then I will <b>${esc(g.woop.plan)}</b>.</p></div>` : '';
  const foot = `<button class="btn ghost" data-a="archive" data-id="${g.id}">Archive</button>`;
  const ident = g.identity ? `<p class="muted">Identity: ${esc(g.identity)}</p>` : '';
  if (g.type === 'habit') {
    const st = habitStats(s, g, t);
    const last: string[] = []; for (let i = 20; i >= 0; i--) { const d = addDays(t, -i); const c = s.checkins[k(g.id, d)]; const done = c && (c.tiny || !g.target || (c.value ?? 0) >= g.target); last.push(`<i class="cell ${done ? 'l4' : c ? 'l2' : s.freezes[k(g.id, d)] ? 'lf' : 'l0'}" title="${fmtShort(d)}"></i>`); }
    const today = st.doneToday
      ? `<div class="card"><b>Done for today ✓</b><p class="muted">${st.tinyToday ? 'The tiny version counts.' : 'Nice work.'}</p><button class="btn ghost block" data-a="undo" data-id="${g.id}">Undo</button></div>`
      : `<div class="card"><b>Today</b>${g.target ? `<p class="muted">${num(st.valueToday)} of ${num(g.target)}${g.unit ? ' ' + esc(g.unit) : ''}</p>${bar(st.progress)}
          <div class="row" style="margin-top:8px"><input id="logval" type="number" inputmode="decimal" placeholder="Amount${g.unit ? ' (' + esc(g.unit) + ')' : ''}"/><button class="btn small primary" data-a="logh" data-id="${g.id}">Add</button></div>
          <button class="btn ghost block" data-a="add" data-id="${g.id}">+ ${num(g.step || 1)}${g.unit ? ' ' + esc(g.unit) : ''}</button>`
        : `<button class="btn primary block" data-a="toggle" data-id="${g.id}">Mark done</button>`}
        <button class="btn ghost block" data-a="tiny" data-id="${g.id}">Tiny version: ${esc(g.tiny)}</button></div>`;
    return sheetFrame(esc(g.title), `${today}
      <div class="card summary">${ring(st.formationPct, 72, 8, `<b>${st.total}</b>`)}<div><b>${st.stage}</b><p>${st.total} of ${FORMATION_DAYS} check-ins. On average habits feel automatic around day 66, and the range is wide. Missing a day doesn't reset that.</p></div></div>
      <div class="stats"><div class="stat"><b>${st.current}</b><span>current ${st.unit} streak</span></div><div class="stat"><b>${st.longest}</b><span>longest</span></div><div class="stat"><b>${st.comebacks}</b><span>comebacks</span></div></div>
      <div class="card"><b>Last 3 weeks</b><div class="strip">${last.join('')}</div></div>
      <div class="card"><b>The plan</b><p>${g.anchor ? `After <b>${esc(g.anchor)}</b>, ` : ''}I will <b>${esc(g.title)}</b>.</p><p class="muted">Tiny version: ${esc(g.tiny)}</p>${ident}</div>${plan}
      <div class="card"><b>Streak freezes</b><p class="muted">${st.freezesLeft} left this month. Use one when life gets in the way, and your streak survives.</p></div>
      <button class="btn ghost block" data-a="shrink" data-id="${g.id}">Make the tiny version even tinier</button>
      <button class="btn ghost block" data-a="ics" data-id="${g.id}">📅 Add reminders to Calendar</button>
      <p class="muted small center">Calendar alerts are the reliable way to get reminders on iPhone, even when the app is closed.</p>`, foot);
  }
  const p = msPct(g), left = g.target - g.current;
  const total = Math.max(1, diffDays(g.deadline, g.created)), elapsed = Math.min(total, Math.max(0, diffDays(t, g.created)));
  const pace = g.target > 0 ? (p >= elapsed / total ? 'On pace 👍' : 'A bit behind. Shrink the next step or adjust the date.') : '';
  return sheetFrame(esc(g.title), `
    <div class="card"><div class="row"><b>${num(g.current)} / ${num(g.target)}${msUnit(g)}</b><span class="muted">${pctText(p)}</span></div>${bar(p)}<p class="muted">${p >= 1 ? 'Goal reached! 🎉' : p >= 0.75 ? `Almost there: only ${num(left)}${msUnit(g)} to go.` : `${num(left)}${msUnit(g)} to go · ${Math.max(0, diffDays(g.deadline, t))} days left`}</p>${pace ? `<p>${pace}</p>` : ''}</div>
    <div class="card"><b>Log progress</b><div class="row" style="margin-top:8px"><input id="logval" type="number" inputmode="decimal" placeholder="Add amount"/><button class="btn small primary" data-a="log" data-id="${g.id}">Add</button></div></div>
    <div class="card"><b>Steps</b>${g.steps.map(x => `<button class="steprow ${x.done ? 'on' : ''}" data-a="step" data-id="${g.id}" data-step="${x.id}"><span class="box">${x.done ? '✓' : ''}</span>${esc(x.text)}</button>`).join('')}</div>${plan}
    <div class="card">${ident || '<p class="muted">Every step you finish is progress.</p>'}</div>`, foot);
}

function prefsSheet(): string {
  const s = get(), archived = s.goals.filter(g => g.archived);
  return sheetFrame('Preferences', `
  <div class="group">
    <div class="grow-row"><span>Display Completed Goals</span>${toggle(pref('showCompleted'), 'data-a="pref" data-pref="showCompleted"', 'Display completed goals')}</div>
    <div class="grow-row"><span>Gentle nudges <small class="muted"><br>Fresh-start and weekly check-in prompts</small></span>${toggle(pref('nudges'), 'data-a="pref" data-pref="nudges"', 'Gentle nudges')}</div>
    <div class="grow-row"><span>Your name</span><input data-a="name" value="${esc(s.settings.name)}" placeholder="Optional" autocomplete="given-name" style="width:160px;text-align:right"/></div>
  </div>
  <div class="group"><button class="grow-row tap" style="width:100%" data-a="open-science"><span>🔬 The science behind Stride</span><span class="rv">${icon('chev', 20)}</span></button></div>
  ${archived.length ? `<h3 class="sect">Archived</h3><div class="group">${archived.map(g => `<div class="grow-row"><span>${esc(g.title)}</span><button class="link" data-a="unarchive" data-id="${g.id}">Restore</button></div>`).join('')}</div>` : ''}
  <h3 class="sect">Your data</h3>
  <p class="muted small">Everything stays on this device. No account, no tracking. Back up now and then: iOS can clear website data if the app is unused for a long time or you delete it.</p>
  <button class="btn ghost block" data-a="export">Export backup (JSON)</button>
  <label class="btn ghost block filebtn">Import backup<input type="file" accept="application/json" data-a="import" hidden/></label>
  <button class="btn danger block" data-a="reset">Erase everything</button>
  <p class="muted center small">Stride · works offline · add to Home Screen for the full-screen app</p>`, '', { short: true });
}
function reviewSheet(): string {
  const s = get(), t = now(), wk = dow(t) === 0 ? weekStart(t) : weekStart(dow(t) === 1 ? addDays(t, -1) : t);
  const wr = weekRate(s, t), ex = s.reviews.find(r => r.week === wk);
  return sheetFrame('Weekly check-in', `<h2>How did this week go?</h2><div class="card summary">${ring(wr.pct, 56, 6, pctText(wr.pct))}<div><b>${num(wr.done)} of ${wr.due} check-ins</b><p>${esc(insightLine(s, t))}</p></div></div>
    <label class="field">One thing that went well${input('win', ex?.win || '', 'Celebrate it, however small')}</label>
    <label class="field">What got in the way?${input('blocker', ex?.blocker || '', 'Be honest, not harsh')}</label>
    <label class="field">One tweak for next week${input('tweak', ex?.tweak || '', 'e.g. Do it before checking my phone')}</label>`, `<button class="btn primary block" data-a="save-review" data-week="${wk}">Save check-in</button>`);
}
function lapseSheet(id: string, date: string): string {
  const h = get().goals.find(x => x.id === id) as Habit | undefined; if (!h) return '';
  const left = freezesLeft(get(), h, now());
  return sheetFrame('A small slip', `<h2>What got in the way?</h2><p class="muted">No judgment. Naming the obstacle helps you plan around it.</p>
    <div class="chips">${REASONS.map(r => `<button class="chip" data-a="reason" data-v="${r}" data-id="${id}" data-date="${date}">${r}</button>`).join('')}</div>
    <div class="card"><b>Protect your streak</b><p class="muted">${left > 0 ? `You have ${left} freeze${left > 1 ? 's' : ''} left this month.` : 'No freezes left this month.'}</p><button class="btn primary block" data-a="freeze" data-id="${id}" data-date="${date}" ${left ? '' : 'disabled'}>Use a streak freeze</button></div>
    <div class="card"><b>Too big right now?</b><p class="muted">Shrink the habit so the next one is easy.</p><button class="btn ghost block" data-a="shrink" data-id="${id}">Make the tiny version tinier</button></div>`, '', { short: true });
}
function scienceSheet(): string {
  return sheetFrame('The science', `<p class="muted">Stride is built on published behavior-change research. Here is what each feature rests on.</p>${SCIENCE.map(x => `<div class="card"><b>${x.title}</b><span class="muted small"> · ${x.who}</span><p>${x.what}</p><p class="how">In Stride: ${x.how}</p></div>`).join('')}`);
}
function renderSheet(): string {
  if (!sheet) return '';
  switch (sheet.kind) {
    case 'new': return newGoalSheet(sheet.d);
    case 'detail': return detailSheet(sheet.id);
    case 'prefs': return prefsSheet();
    case 'progress': return progressSheet();
    case 'review': return reviewSheet();
    case 'science': return scienceSheet();
    case 'lapse': return lapseSheet(sheet.id, sheet.date);
  }
}

function onboarding(): string {
  return `<div class="onboard"><div class="big">🌱</div><h1>Stride</h1><p class="lead">A goal tracker built on how people actually change.</p>
  <ul class="points"><li><b>Start tiny.</b> Two-minute versions beat big plans.</li><li><b>Plan for obstacles.</b> If-then plans roughly double follow-through.</li><li><b>Misses are normal.</b> No guilt, no punishing streak resets.</li></ul>
  <label class="field">What should we call you?<input data-a="name" id="obname" placeholder="Optional" autocomplete="given-name"/></label>
  <button class="btn primary block" data-a="begin">Let's begin</button><p class="muted small center">Private: everything stays on your phone.</p></div>`;
}

// ---------- render ----------
export function render() {
  const s = get();
  if (!s.settings.onboarded) { root().innerHTML = onboarding(); return; }
  const scroll = document.querySelector('.sheet-body')?.scrollTop ?? 0;
  const sk = sheet ? sheet.kind + ('id' in sheet ? sheet.id : '') : '';
  curAnim = !!sk && sk !== lastSheetKey; lastSheetKey = sk;
  const full = active().length >= MAX_ACTIVE;
  root().innerHTML = `<main class="page" ${sheet ? 'inert' : ''}>${viewToday()}</main>
    <div class="bottombar" ${sheet ? 'inert' : ''}><button class="createbtn" data-a="new" aria-disabled="${full}">${icon('plus', 22)} Create New Goal</button></div>${renderSheet()}`;
  const sb = document.querySelector('.sheet-body'); if (sb) sb.scrollTop = scroll;
}

// ---------- events ----------
function celebrate(h: Habit) {
  const st = habitStats(get(), h, now());
  try { navigator.vibrate?.(12); } catch { /* unsupported on iOS */ }
  const ms = MILESTONES.includes(st.total) ? ` 🎉 ${st.total} check-ins!` : '';
  if (st.stage === 'Automatic' && st.total === FORMATION_DAYS) return toast('66 check-ins. This is part of who you are now.');
  const who = stripLead(h.identity);
  toast(who ? `Vote cast: you're ${/^[aeiou]/i.test(who) ? 'an' : 'a'} ${who.replace(/^(a|an)\s+/i, '')}.${ms}` : `Done. One more vote for your future self.${ms}`);
}
function checkin(id: string, tiny: boolean) {
  const h = get().goals.find(g => g.id === id) as Habit; const key = k(id, now());
  mutate(s => { s.checkins[key] = tiny ? { tiny: true } : { tiny: false, value: h.target }; });
  celebrate(h);
}
function addAmount(id: string, amount: number) {
  const h = get().goals.find(g => g.id === id) as Habit; const key = k(id, now());
  const wasDone = habitStats(get(), h, now()).doneToday;
  mutate(s => { const c = s.checkins[key] ?? { tiny: false, value: 0 }; c.tiny = false; c.value = Math.round(((c.value ?? 0) + amount) * 100) / 100; s.checkins[key] = c; });
  if (!wasDone && habitStats(get(), h, now()).doneToday) celebrate(h); else toast(`+${num(amount)}${h.unit ? ' ' + h.unit : ''} ✓`);
}
function shrink(id: string) {
  const h = get().goals.find(g => g.id === id) as Habit;
  const v = prompt('Make it even tinier (what is the smallest version you would do on your worst day?)', h.tiny);
  if (v && v.trim()) { mutate(() => { h.tiny = v.trim(); }); toast('Smaller is smarter. Updated.'); }
}

function onClick(e: Event) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!el || el.tagName === 'INPUT') return;
  const a = el.dataset.a!, id = el.dataset.id!, v = el.dataset.v!;
  const s = get();
  if (sheet?.kind === 'new') collect();
  switch (a) {
    case 'begin': { const n = (document.getElementById('obname') as HTMLInputElement)?.value.trim() || ''; mutate(x => { x.settings.name = n; x.settings.onboarded = true; }); break; }
    case 'new': if (active().length >= MAX_ACTIVE) return toast('Three active goals is the max. Archive one first.'); sheet = { kind: 'new', d: blank(!active().length) }; render(); break;
    case 'close': sheet = null; render(); break;
    case 'create': if (sheet?.kind === 'new') { const err = createGoal(sheet.d); if (err) toast(err); } break;
    case 'icon': if (sheet?.kind === 'new') { sheet.d.icon = v; render(); } break;
    case 'rem-toggle': if (sheet?.kind === 'new') { sheet.d.rem = !sheet.d.rem; render(); } break;
    case 'stick-toggle': if (sheet?.kind === 'new') { sheet.d.stick = !sheet.d.stick; render(); } break;
    case 'period': if (sheet?.kind === 'new') { sheet.d.period = v as Draft['period']; render(); } break;
    case 'sched': if (sheet?.kind === 'new') { sheet.d.sched = v as Draft['sched']; render(); } break;
    case 'day': if (sheet?.kind === 'new') { const n = Number(v), ds = sheet.d.days; sheet.d.days = ds.includes(n) ? ds.filter(x => x !== n) : [...ds, n]; render(); } break;
    case 'times': if (sheet?.kind === 'new') { sheet.d.times = Math.min(7, Math.max(1, sheet.d.times + Number(v))); render(); } break;
    case 'chip': { const f = document.querySelector<HTMLInputElement>(`.sheet input[data-field="${el.dataset.field}"]`); if (f) f.value = v; break; }
    case 'toggle': checkin(id, false); break;
    case 'tiny': checkin(id, true); break;
    case 'add': { const h = s.goals.find(g => g.id === id) as Habit; addAmount(id, h.step || 1); break; }
    case 'logh': { const inp = document.getElementById('logval') as HTMLInputElement; const n = Number(inp.value); if (!(n > 0)) return toast('Enter an amount'); addAmount(id, n); break; }
    case 'undo': mutate(x => { delete x.checkins[k(id, now())]; }); break;
    case 'open-detail': sheet = { kind: 'detail', id }; render(); break;
    case 'open-prefs': sheet = { kind: 'prefs' }; render(); break;
    case 'open-progress': sheet = { kind: 'progress' }; render(); break;
    case 'open-review': sheet = { kind: 'review' }; render(); break;
    case 'open-science': sheet = { kind: 'science' }; render(); break;
    case 'open-lapse': sheet = { kind: 'lapse', id, date: el.dataset.date! }; render(); break;
    case 'lapse-skip': mutate(x => { x.lapses[k(id, el.dataset.date!)] = ''; }); break;
    case 'reason': mutate(x => { x.lapses[k(id, el.dataset.date!)] = v; }); sheet = null; toast('Noted. Thanks for being honest. Today is a fresh start.'); render(); break;
    case 'freeze': { const h = s.goals.find(g => g.id === id) as Habit; if (freezesLeft(s, h, now()) < 1) return; mutate(x => { x.freezes[k(id, el.dataset.date!)] = true; x.lapses[k(id, el.dataset.date!)] ||= 'Used a freeze'; }); sheet = null; toast('Streak protected ❄️'); render(); break; }
    case 'shrink': shrink(id); break;
    case 'dismiss': mutate(x => { x.dismissed[id] = true; }); break;
    case 'pref': { const key = el.dataset.pref as 'showCompleted' | 'nudges'; mutate(x => { x.settings[key] = x.settings[key] === false; }); break; }
    case 'archive': mutate(() => { s.goals.find(x => x.id === id)!.archived = true; }); sheet = null; toast('Archived. Space for what matters now.'); render(); break;
    case 'unarchive': if (active().length >= MAX_ACTIVE) return toast('Archive another goal first.'); mutate(() => { s.goals.find(x => x.id === id)!.archived = false; }); break;
    case 'step': {
      const m = s.goals.find(g => g.id === id) as Milestone; const st = m.steps.find(x => x.id === el.dataset.step)!;
      mutate(() => { st.done = !st.done; }); if (st.done) toast(m.steps.every(x => x.done) ? 'All steps done! 🎉' : 'Step done ✓. Momentum builds.'); break;
    }
    case 'log': { const inp = document.getElementById('logval') as HTMLInputElement; const n = Number(inp.value); if (!n) return toast('Enter an amount'); const m = s.goals.find(g => g.id === id) as Milestone;
      mutate(() => { m.current = Math.round((m.current + n) * 100) / 100; m.log.push({ date: now(), value: n }); });
      toast(m.current >= m.target ? 'Goal reached! 🎉🎉' : m.current / m.target >= 0.75 ? 'Almost there. Finish line in sight!' : 'Progress logged ✓'); break; }
    case 'save-review': { const f = (n: string) => (document.querySelector<HTMLInputElement>(`input[data-field="${n}"]`)?.value || '').trim(); const wk = el.dataset.week!;
      mutate(x => { x.reviews = x.reviews.filter(r => r.week !== wk); x.reviews.push({ week: wk, win: f('win'), blocker: f('blocker'), tweak: f('tweak') }); }); sheet = null; toast('Check-in saved. Reflection compounds.'); render(); break; }
    case 'ics': { const h = s.goals.find(g => g.id === id) as Habit; download(`${h.title.replace(/\W+/g, '-')}.ics`, 'text/calendar', habitICS(h, now())); break; }
    case 'export': download(`stride-backup-${keyOf(new Date())}.json`, 'application/json', JSON.stringify(s, null, 2)); break;
    case 'reset': if (confirm('Erase all goals and history on this device? This cannot be undone.')) { replace(emptyState()); sheet = null; } break;
  }
}
function onChange(e: Event) {
  const el = e.target as HTMLInputElement;
  if (el.dataset.a === 'name') { const n = el.value.trim(); if (el.id !== 'obname') mutate(x => { x.settings.name = n; }); }
  if (el.dataset.a === 'import' && el.files?.[0]) {
    el.files[0].text().then(t => { try { const j = JSON.parse(t); if (!Array.isArray(j.goals)) throw 0; replace(j); toast('Backup restored'); } catch { toast('That file is not a valid backup'); } });
  }
}
export function init() {
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) { sheet = null; render(); } });
}
