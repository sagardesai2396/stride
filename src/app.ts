import { addDays, DOW_NAMES, dow, fmtLong, fmtShort, diffDays, keyOf, monthOf, parse, today as todayFn, weekStart } from './dates';
import { dayRate, insightLine, topBlocker, weekRate } from './engine/insights';
import { FORMATION_DAYS, freezesLeft, habitStats, MILESTONES, openLapses, weekCount } from './engine/streaks';
import { download, habitICS } from './ics';
import { SCIENCE } from './science';
import { get, mutate, replace, uid } from './store';
import { emptyState, type Goal, type Habit, type Milestone, type Schedule } from './types';

const AREAS: Record<string, string> = { Health: '💪', Mind: '🧠', Career: '💼', Money: '💰', Relationships: '❤️', Creative: '🎨' };
const ANCHORS = ['I pour my morning coffee', 'I brush my teeth', 'I sit down at my desk', 'I finish dinner', 'I get into bed', 'I get home'];
const REASONS = ['Too tired', 'Forgot', 'Too busy', 'Too hard', 'Felt unwell', 'Lost motivation'];
const MAX_ACTIVE = 3;

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const k = (id: string, d: string) => `${id}|${d}`;
const active = () => get().goals.filter(g => !g.archived);
const habits = () => active().filter((g): g is Habit => g.type === 'habit');
const miles = () => active().filter((g): g is Milestone => g.type === 'milestone');
const stripLead = (s: string) => s.replace(/^(i am|i'm|a|an)\s+/i, '').trim();

// ---------- UI state ----------
type Sheet =
  | { kind: 'wizard'; step: number; d: Draft }
  | { kind: 'detail'; id: string }
  | { kind: 'review' } | { kind: 'science' } | { kind: 'lapse'; id: string; date: string };
interface Draft {
  type?: 'habit' | 'milestone'; identity: string; area: string; title: string; tiny: string; anchor: string; time: string;
  sched: 'daily' | 'days' | 'weekly'; days: number[]; times: number; wish: string; outcome: string; obstacle: string; plan: string;
  target: string; unit: string; deadline: string; steps: string[];
}
const blank = (): Draft => ({ identity: '', area: 'Health', title: '', tiny: '', anchor: '', time: '', sched: 'daily', days: [1, 3, 5], times: 3, wish: '', outcome: '', obstacle: '', plan: '', target: '', unit: '', deadline: '', steps: ['', '', ''] });
let tab: 'today' | 'goals' | 'progress' | 'me' = 'today';
let sheet: Sheet | null = null;
let openPlan = new Set<string>();
let toastTimer: number | undefined;
let lastSheetKey = '';
const root = () => document.getElementById('app')!;
const now = () => todayFn();

// ---------- tiny components ----------
const ring = (pct: number, size = 56, stroke = 6, inner = '', cls = '') => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<div class="ring ${cls}" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg" stroke-width="${stroke}" fill="none"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, pct))}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><span>${inner}</span></div>`;
};
const bar = (pct: number) => `<div class="bar ${pct >= 0.75 ? 'near' : ''}"><i style="width:${Math.round(pct * 100)}%"></i></div>`;
const msUnit = (m: Milestone) => (m.unit ? ' ' + esc(m.unit) : '');
const msPct = (m: Milestone) => {
  if (m.target > 0) return Math.min(1, m.current / m.target);
  return m.steps.length ? m.steps.filter(s => s.done).length / m.steps.length : 0;
};
export function toast(msg: string) {
  const el = document.getElementById('toast')!; el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => el.classList.remove('show'), 3200);
}

// ---------- Today ----------
function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

function freshStart(): string {
  const t = now(), d = parse(t);
  const wk = `fresh-w-${weekStart(t)}`, mo = `fresh-m-${monthOf(t)}`;
  const s = get();
  if (d.getMonth() === 0 && d.getDate() <= 7 && !s.dismissed[`fresh-y-${d.getFullYear()}`]) return banner(`fresh-y-${d.getFullYear()}`, '🌅', 'A new year, a clean page', 'Pick one goal that matters most and make it tiny.');
  if (d.getDate() === 1 && !s.dismissed[mo]) return banner(mo, '🌱', 'Fresh month', 'New-month energy is real. Is there a goal to start or reset?');
  if (dow(t) === 1 && !s.dismissed[wk]) return banner(wk, '✨', 'Fresh week', 'Mondays feel like a clean slate. Great day to begin or recommit.');
  return '';
}
const banner = (id: string, icon: string, t: string, body: string) =>
  `<div class="card banner"><div class="ico">${icon}</div><div><b>${t}</b><p>${body}</p></div><button class="x" data-a="dismiss" data-id="${id}" aria-label="Dismiss">✕</button></div>`;

function reviewBanner(): string {
  const t = now(); const wk = dow(t) === 0 ? weekStart(t) : weekStart(addDays(weekStart(t), -1));
  const due = (dow(t) === 0 || dow(t) === 1) && habits().length + miles().length > 0;
  if (!due || get().reviews.some(r => r.week === wk) || get().dismissed['rev-' + wk]) return '';
  return `<div class="card banner"><div class="ico">📝</div><div><b>Weekly check-in</b><p>Two minutes to notice what worked and tweak one thing.</p><button class="btn small" data-a="open-review">Start check-in</button></div><button class="x" data-a="dismiss" data-id="rev-${wk}">✕</button></div>`;
}

function lapseCards(): string {
  const s = get(); let out = '';
  for (const h of habits()) {
    const open = openLapses(s, h, now());
    if (!open.length) continue;
    const d = open[0], label = d === addDays(now(), -1) ? 'yesterday' : fmtShort(d);
    out += `<div class="card lapse"><b>${esc(h.title)} slipped ${label}.</b><p>That's completely normal. One miss barely dents a habit. The aim is to not miss twice.</p><div class="row"><button class="btn small" data-a="open-lapse" data-id="${h.id}" data-date="${d}">What got in the way?</button><button class="btn small ghost" data-a="lapse-skip" data-id="${h.id}" data-date="${d}">Move on</button></div></div>`;
  }
  return out;
}

function habitCard(h: Habit): string {
  const s = get(), st = habitStats(s, h, now());
  const done = st.doneToday, tiny = st.tinyToday;
  const sub = h.schedule.kind === 'weekly' ? `${st.weekDone}/${st.weekTarget} this week` : `After ${esc(h.anchor)}${h.time ? ' · ' + esc(h.time) : ''}`;
  const planOpen = openPlan.has(h.id);
  return `<div class="card habit ${done ? 'done' : ''}">
    <div class="row top">
      <button class="check ${done ? 'on' : ''}" data-a="toggle" data-id="${h.id}" aria-label="${done ? 'Undo' : 'Mark done'}: ${esc(h.title)}">${done ? '✓' : ''}</button>
      <div class="grow" data-a="open-detail" data-id="${h.id}">
        <div class="title">${esc(h.title)}</div>
        <div class="sub">${sub}</div>
      </div>
      ${st.current > 0 ? `<div class="streak" title="Current streak">🔥 ${st.current}${st.unit === 'week' ? 'w' : ''}</div>` : ''}
    </div>
    ${tiny ? `<div class="note">Tiny win counts. You still voted for being ${esc(h.identity)}.</div>` : ''}
    ${!done && st.neverTwice ? `<div class="note warn">Never miss twice. Even the tiny version keeps the habit alive.</div>` : ''}
    ${!done ? `<div class="row links"><button class="link" data-a="tiny" data-id="${h.id}">Tiny version: ${esc(h.tiny)}</button>${h.woop.obstacle ? `<button class="link" data-a="plan" data-id="${h.id}">${planOpen ? 'Hide plan' : 'Hard day?'}</button>` : ''}</div>` : ''}
    ${planOpen ? `<div class="note">If <b>${esc(h.woop.obstacle)}</b>, then I will <b>${esc(h.woop.plan)}</b>.</div>` : ''}
  </div>`;
}
function nextStep(m: Milestone) { return m.steps.find(x => !x.done); }
function milestoneCard(m: Milestone): string {
  const p = msPct(m), step = nextStep(m);
  return `<div class="card miles"><div class="row top"><div class="ico lg">${AREAS[m.area] || '🎯'}</div><div class="grow" data-a="open-detail" data-id="${m.id}"><div class="title">${esc(m.title)}</div><div class="sub">${m.target > 0 ? `${m.current} / ${m.target}${msUnit(m)}` : `${Math.round(p * 100)}%`} · due ${fmtShort(m.deadline)}</div></div></div>${bar(p)}${step ? `<div class="row links"><button class="link" data-a="step" data-id="${m.id}" data-step="${step.id}">☐ Next: ${esc(step.text)}</button></div>` : ''}</div>`;
}

function viewToday(): string {
  const s = get(), hs = habits(), ms = miles(), t = now();
  const due = hs.filter(h => habitStats(s, h, t).dueToday);
  const doneN = due.filter(h => habitStats(s, h, t).doneToday).length;
  const open = due.length - doneN;
  let h = `<header><p class="eyebrow">${fmtLong(t)}</p><h1>${greeting()}${s.settings.name ? ', ' + esc(s.settings.name) : ''}</h1></header>`;
  h += freshStart() + reviewBanner() + lapseCards();
  if (!hs.length && !ms.length) return h + `<div class="empty"><div class="big">🎯</div><h2>Start with one small goal</h2><p>Research says fewer, smaller goals beat big lists. Pick one thing you can do in two minutes.</p><button class="btn" data-a="new">Create your first goal</button></div>`;
  if (due.length) h += `<div class="card summary">${ring(doneN / due.length, 64, 7, `${doneN}/${due.length}`)}<div><b>${open === 0 ? 'All done for today 🎉' : `${open} open loop${open > 1 ? 's' : ''}`}</b><p>${open === 0 ? 'You voted for your future self. Rest easy.' : 'Unfinished tasks stay on your mind. Closing them clears head space.'}</p></div></div>`;
  const dueFirst = [...hs].sort((a, b) => Number(habitStats(s, a, t).doneToday) - Number(habitStats(s, b, t).doneToday));
  h += hs.length ? `<h3 class="sect">Habits</h3>` + dueFirst.filter(x => habitStats(s, x, t).dueToday || habitStats(s, x, t).doneToday).map(habitCard).join('') : '';
  const rest = hs.filter(x => !habitStats(s, x, t).dueToday && !habitStats(s, x, t).doneToday);
  if (rest.length) h += `<p class="muted center">${rest.map(x => esc(x.title)).join(', ')}: not scheduled today. Rest is part of the plan.</p>`;
  if (ms.length) h += `<h3 class="sect">Milestones</h3>` + ms.map(milestoneCard).join('');
  return h;
}

// ---------- Goals ----------
function viewGoals(): string {
  const s = get(); const t = now();
  const list = active().map(g => {
    if (g.type === 'habit') {
      const st = habitStats(s, g, t);
      return `<div class="card goal" data-a="open-detail" data-id="${g.id}">${ring(st.formationPct, 52, 6, AREAS[g.area] || '🎯')}<div class="grow"><div class="title">${esc(g.title)}</div><div class="sub">${st.stage} · ${st.total}/${FORMATION_DAYS} days to automatic</div></div><span class="chev">›</span></div>`;
    }
    return `<div class="card goal" data-a="open-detail" data-id="${g.id}">${ring(msPct(g), 52, 6, AREAS[g.area] || '🎯')}<div class="grow"><div class="title">${esc(g.title)}</div><div class="sub">${Math.round(msPct(g) * 100)}% · due ${fmtShort(g.deadline)}</div></div><span class="chev">›</span></div>`;
  }).join('');
  const full = active().length >= MAX_ACTIVE;
  const archived = s.goals.filter(g => g.archived);
  return `<header><h1>Goals</h1><p class="muted">${active().length} of ${MAX_ACTIVE} active. A small number gets finished.</p></header>${list || '<p class="muted">No goals yet.</p>'}
    <button class="btn block" data-a="new" ${full ? 'disabled' : ''}>＋ New goal</button>${full ? '<p class="muted center">Finish or archive one to add another. Focus is a feature.</p>' : ''}
    ${archived.length ? `<h3 class="sect">Archived</h3>${archived.map(g => `<div class="card goal faded"><div class="grow"><div class="title">${esc(g.title)}</div></div><button class="link" data-a="unarchive" data-id="${g.id}">Restore</button></div>`).join('')}` : ''}`;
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
function viewProgress(): string {
  const s = get(), t = now(), hs = habits(), wr = weekRate(s, t);
  const total = Object.keys(s.checkins).length;
  const comebacks = hs.reduce((n, h) => n + habitStats(s, h, t).comebacks, 0);
  const best = Math.max(0, ...hs.map(h => habitStats(s, h, t).longest));
  const votes: Record<string, number> = {};
  for (const h of hs) { const n = Object.keys(s.checkins).filter(x => x.startsWith(h.id + '|')).length; if (n) votes[h.identity] = (votes[h.identity] || 0) + n; }
  const blk = topBlocker(s);
  return `<header><h1>Progress</h1></header>
  <div class="card summary">${ring(wr.pct, 64, 7, Math.round(wr.pct * 100) + '%')}<div><b>Last 7 days</b><p>${wr.done} of ${wr.due} planned check-ins</p></div></div>
  <div class="card insight">💡 ${esc(insightLine(s, t))}</div>
  <div class="stats"><div class="stat"><b>${total}</b><span>total check-ins</span></div><div class="stat"><b>${best}</b><span>best streak</span></div><div class="stat"><b>${comebacks}</b><span>comebacks</span></div></div>
  <p class="muted center small">Comebacks matter most: they measure resilience, not perfection.</p>
  <h3 class="sect">Last 12 weeks</h3><div class="card">${heatmap()}</div>
  ${Object.keys(votes).length ? `<h3 class="sect">Votes for who you're becoming</h3><div class="card">${Object.entries(votes).map(([i, n]) => `<div class="vote"><span>${esc(i)}</span><b>${n}</b></div>`).join('')}</div>` : ''}
  ${blk ? `<div class="card"><b>Most common blocker</b><p>${esc(blk)}. Make sure your if-then plan covers it.</p></div>` : ''}
  <button class="btn ghost block" data-a="open-review">Weekly check-in</button>`;
}

// ---------- Me ----------
function viewMe(): string {
  const s = get();
  return `<header><h1>Me</h1></header>
  <div class="card"><label class="field">Your name<input data-a="name" value="${esc(s.settings.name)}" placeholder="Optional" autocomplete="given-name"/></label></div>
  <button class="card row linkrow" data-a="open-science"><span>🔬 The science behind Stride</span><span class="chev">›</span></button>
  <h3 class="sect">Your data</h3>
  <p class="muted small">Everything stays on this device. No account, no tracking. Back up regularly: iOS can clear website data if you don't use the app for a long time.</p>
  <button class="btn ghost block" data-a="export">Export backup (JSON)</button>
  <label class="btn ghost block filebtn">Import backup<input type="file" accept="application/json" data-a="import" hidden/></label>
  <button class="btn danger block" data-a="reset">Erase everything</button>
  <p class="muted center small">Stride · works offline · add to Home Screen for the full-screen app</p>`;
}

// ---------- Sheets ----------
const sheetFrame = (title: string, body: string, footer = '', back = false) =>
  `<div class="sheet-wrap"><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-head">${back ? '<button class="link" data-a="back">‹ Back</button>' : '<span></span>'}<b>${title}</b><button class="link" data-a="close">Close</button></div><div class="sheet-body">${body}</div>${footer ? `<div class="sheet-foot">${footer}</div>` : ''}</div></div>`;

function stepsFor(d: Draft) { return d.type === 'milestone' ? ['type', 'identity', 'target', 'steps', 'woop', 'confirm'] : ['type', 'identity', 'habit', 'cue', 'schedule', 'woop', 'confirm']; }
const chips = (field: string, opts: string[]) => `<div class="chips">${opts.map(o => `<button type="button" class="chip" data-a="chip" data-field="${field}" data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
const input = (field: string, v: string, ph: string, extra = '') => `<input data-field="${field}" value="${esc(v)}" placeholder="${esc(ph)}" ${extra}/>`;

function wizardStep(d: Draft, step: string): { html: string; cta: string } {
  switch (step) {
    case 'type': return { cta: '', html: `<h2>What kind of goal?</h2><p class="muted">You can only do three at once. Choose what matters now.</p>
      <button class="card choice" data-a="pick-type" data-v="habit"><b>🔁 A habit</b><span>Something you want to do regularly: gym, reading, meditating.</span></button>
      <button class="card choice" data-a="pick-type" data-v="milestone"><b>🏁 A milestone</b><span>A finish line with a number and a date: run a 10K, save $5,000.</span></button>` };
    case 'identity': return { cta: 'Next', html: `<h2>Who do you want to become?</h2><p class="muted">Goals that match your identity last longer. Each check-in becomes a vote for this person.</p>
      <label class="field">I am someone who… (or "a runner")${input('identity', d.identity, 'e.g. a runner')}</label>
      <p class="label">Life area</p><div class="chips">${Object.entries(AREAS).map(([a, e]) => `<button type="button" class="chip ${d.area === a ? 'on' : ''}" data-a="area" data-v="${a}">${e} ${a}</button>`).join('')}</div>` };
    case 'habit': return { cta: 'Next', html: `<h2>Make it tiny</h2><p class="muted">Behavior happens when it's easy. Tiny versions build the routine; size comes later.</p>
      <label class="field">The habit${input('title', d.title, 'e.g. Go for a run')}</label>
      <label class="field">Tiny version, under 2 minutes${input('tiny', d.tiny, 'e.g. Put on my running shoes')}</label>` };
    case 'cue': return { cta: 'Next', html: `<h2>Attach it to your day</h2><p class="muted">If-then plans roughly double follow-through. Pick a moment that already happens.</p>
      <label class="field">After…${input('anchor', d.anchor, 'pour my morning coffee')}</label>${chips('anchor', ANCHORS)}
      <label class="field">Time (optional)<input type="time" data-field="time" value="${esc(d.time)}"/></label>` };
    case 'schedule': return { cta: 'Next', html: `<h2>How often?</h2><p class="muted">Start smaller than you think you can manage.</p>
      <div class="seg">${(['daily', 'days', 'weekly'] as const).map(x => `<button type="button" class="${d.sched === x ? 'on' : ''}" data-a="sched" data-v="${x}">${x === 'daily' ? 'Every day' : x === 'days' ? 'Set days' : 'X per week'}</button>`).join('')}</div>
      ${d.sched === 'days' ? `<div class="chips">${DOW_NAMES.map((n, i) => `<button type="button" class="chip ${d.days.includes(i) ? 'on' : ''}" data-a="day" data-v="${i}">${n}</button>`).join('')}</div>` : ''}
      ${d.sched === 'weekly' ? `<div class="stepper"><button type="button" data-a="times" data-v="-1">−</button><b>${d.times}× a week</b><button type="button" data-a="times" data-v="1">＋</button></div>` : ''}` };
    case 'target': return { cta: 'Next', html: `<h2>Make it measurable</h2><p class="muted">Specific, challenging goals beat "do my best". Pick a number and a date.</p>
      <label class="field">Goal${input('title', d.title, 'e.g. Run a 10K')}</label>
      <div class="two"><label class="field">Target number${input('target', d.target, '10', 'inputmode="decimal"')}</label><label class="field">Unit${input('unit', d.unit, 'km')}</label></div>
      <label class="field">Deadline<input type="date" data-field="deadline" value="${esc(d.deadline)}" min="${now()}"/></label>` };
    case 'steps': return { cta: 'Next', html: `<h2>Break it into steps</h2><p class="muted">Big goals feel far away. Small steps make the next move obvious. 1 to 5 steps.</p>
      ${d.steps.map((x, i) => `<label class="field">Step ${i + 1}${input('step' + i, x, i === 0 ? 'e.g. Run 2 km without stopping' : 'Optional')}</label>`).join('')}` };
    case 'woop': return { cta: 'Next', html: `<h2>Plan for the obstacle</h2><p class="muted">Picturing the win <i>and</i> the real obstacle, then planning for it, works better than positive thinking alone (WOOP).</p>
      <label class="field">The best outcome would be…${input('outcome', d.outcome, 'e.g. I feel energetic and proud')}</label>
      <label class="field">What's most likely to get in my way?${input('obstacle', d.obstacle, 'e.g. I feel too tired after work')}</label>${chips('obstacle', ['I feel too tired', "I don't have time", 'I forget', 'I lose motivation'])}
      <label class="field">If that happens, I will…${input('plan', d.plan, 'e.g. do just the tiny version')}</label>` };
    default: {
      const who = stripLead(d.identity);
      const line = d.type === 'habit'
        ? `After <b>${esc(d.anchor)}</b>, I will <b>${esc(d.title)}</b>${d.time ? ` at <b>${esc(d.time)}</b>` : ''}.`
        : `I will <b>${esc(d.title)}</b>: <b>${esc(d.target)} ${esc(d.unit)}</b> by <b>${fmtShort(d.deadline)}</b>.`;
      return { cta: d.type === 'habit' ? 'Start my habit' : 'Start my goal', html: `<h2>Your plan</h2><div class="card plan"><p>${line}</p>${d.obstacle ? `<p>If <b>${esc(d.obstacle)}</b>, then I will <b>${esc(d.plan)}</b>.</p>` : ''}<p class="muted">Every time you do it, you cast a vote for being ${esc(who)}.</p></div>
        <p class="muted">${d.type === 'habit' ? 'Day 1 is the hardest part. Opening this form already counts as starting.' : 'Step one is already checked off, because you defined the goal. You have started.'}</p>` };
    }
  }
}

function collect() {
  if (!sheet || sheet.kind !== 'wizard') return;
  const d = sheet.d;
  document.querySelectorAll<HTMLInputElement>('.sheet input[data-field]').forEach(el => {
    const f = el.dataset.field!, v = el.value.trim();
    if (f.startsWith('step')) d.steps[Number(f.slice(4))] = v; else (d as any)[f] = v;
  });
}
function validate(d: Draft, step: string): string | null {
  const need = (v: string, m: string) => (v.trim() ? null : m);
  switch (step) {
    case 'identity': return need(d.identity, 'Tell us who you want to become');
    case 'habit': return need(d.title, 'Name the habit') || need(d.tiny, 'Add a tiny version, even 1 minute');
    case 'cue': return need(d.anchor, 'Pick a moment to attach it to');
    case 'schedule': return d.sched === 'days' && !d.days.length ? 'Pick at least one day' : null;
    case 'target': return need(d.title, 'Name the goal') || (Number(d.target) > 0 ? null : 'Enter a target number above 0') || need(d.deadline, 'Pick a deadline');
    case 'steps': return d.steps.some(x => x.trim()) ? null : 'Add at least one step';
    case 'woop': return d.obstacle.trim() && !d.plan.trim() ? 'Add what you will do if that happens' : null;
  }
  return null;
}

function createGoal(d: Draft) {
  const base = { id: uid(), identity: d.identity.trim(), area: d.area, created: now(), woop: { wish: d.title, outcome: d.outcome, obstacle: d.obstacle, plan: d.plan } };
  let g: Goal;
  if (d.type === 'habit') {
    const schedule: Schedule = d.sched === 'daily' ? { kind: 'daily' } : d.sched === 'days' ? { kind: 'days', days: [...d.days].sort() } : { kind: 'weekly', times: d.times };
    g = { ...base, type: 'habit', title: d.title.trim(), tiny: d.tiny.trim(), anchor: d.anchor.trim(), time: d.time || null, schedule };
  } else {
    g = { ...base, type: 'milestone', title: d.title.trim(), target: Number(d.target), unit: d.unit.trim(), current: 0, deadline: d.deadline, log: [],
      steps: [{ id: uid(), text: 'Define my goal', done: true, endowed: true }, ...d.steps.filter(x => x.trim()).map(x => ({ id: uid(), text: x.trim(), done: false }))] };
  }
  sheet = null; tab = 'today';
  mutate(s => { s.goals.push(g); });
  toast(d.type === 'habit' ? "You're set. Today is day 1." : 'Goal created. Step one is already done ✓');
}

function detailSheet(id: string): string {
  const g = get().goals.find(x => x.id === id); if (!g) return '';
  const s = get(), t = now();
  const plan = g.woop.obstacle ? `<div class="card"><b>Your if-then plan</b><p>If <b>${esc(g.woop.obstacle)}</b>, then I will <b>${esc(g.woop.plan)}</b>.</p></div>` : '';
  const foot = `<button class="btn ghost" data-a="archive" data-id="${g.id}">Archive</button>`;
  if (g.type === 'habit') {
    const st = habitStats(s, g, t);
    const last: string[] = []; for (let i = 20; i >= 0; i--) { const d = addDays(t, -i); last.push(`<i class="cell ${s.checkins[k(g.id, d)] ? 'l4' : s.freezes[k(g.id, d)] ? 'lf' : 'l0'}" title="${fmtShort(d)}"></i>`); }
    return sheetFrame(esc(g.title), `
      <div class="card summary">${ring(st.formationPct, 72, 8, `<b>${st.total}</b>`)}<div><b>${st.stage}</b><p>${st.total} of ${FORMATION_DAYS} check-ins. On average habits feel automatic around day 66, and the range is wide. Missing a day doesn't reset that.</p></div></div>
      <div class="stats"><div class="stat"><b>${st.current}</b><span>current ${st.unit} streak</span></div><div class="stat"><b>${st.longest}</b><span>longest</span></div><div class="stat"><b>${st.comebacks}</b><span>comebacks</span></div></div>
      <div class="card"><b>Last 3 weeks</b><div class="strip">${last.join('')}</div></div>
      <div class="card"><b>The plan</b><p>After <b>${esc(g.anchor)}</b>, I will <b>${esc(g.title)}</b>.</p><p class="muted">Tiny version: ${esc(g.tiny)}</p><p class="muted">Identity: ${esc(g.identity)}</p></div>${plan}
      <div class="card"><b>Streak freezes</b><p>${st.freezesLeft} left this month. Use one when life gets in the way, and your streak survives.</p></div>
      <button class="btn ghost block" data-a="shrink" data-id="${g.id}">Make the tiny version even tinier</button>
      <button class="btn ghost block" data-a="ics" data-id="${g.id}">📅 Add reminders to Calendar</button>
      <p class="muted small center">Calendar alerts are the reliable way to get reminders on iPhone, even when the app is closed.</p>`, foot);
  }
  const p = msPct(g), left = g.target - g.current;
  const total = Math.max(1, diffDays(g.deadline, g.created)), elapsed = Math.min(total, Math.max(0, diffDays(t, g.created)));
  const expected = elapsed / total, pace = g.target > 0 ? (p >= expected ? 'On pace 👍' : 'A bit behind. Shrink the next step or adjust the date.') : '';
  return sheetFrame(esc(g.title), `
    <div class="card"><div class="row"><b>${g.current} / ${g.target}${msUnit(g)}</b><span class="muted">${Math.round(p * 100)}%</span></div>${bar(p)}<p class="muted">${p >= 1 ? 'Goal reached! 🎉' : p >= 0.75 ? `Almost there: only ${left}${msUnit(g)} to go.` : `${left}${msUnit(g)} to go · ${Math.max(0, diffDays(g.deadline, t))} days left`}</p>${pace ? `<p>${pace}</p>` : ''}</div>
    <div class="card"><b>Log progress</b><div class="row"><input id="logval" type="number" inputmode="decimal" placeholder="Add amount"/><button class="btn small" data-a="log" data-id="${g.id}">Add</button></div></div>
    <div class="card"><b>Steps</b>${g.steps.map(x => `<button class="steprow ${x.done ? 'on' : ''}" data-a="step" data-id="${g.id}" data-step="${x.id}"><span class="box">${x.done ? '✓' : ''}</span>${esc(x.text)}</button>`).join('')}</div>${plan}
    <div class="card"><p class="muted">Identity: ${esc(g.identity)}</p></div>`, foot);
}

function reviewSheet(): string {
  const s = get(), t = now(), wk = dow(t) === 0 ? weekStart(t) : weekStart(dow(t) === 1 ? addDays(t, -1) : t);
  const wr = weekRate(s, t), ex = s.reviews.find(r => r.week === wk);
  return sheetFrame('Weekly check-in', `<h2>How did this week go?</h2><div class="card summary">${ring(wr.pct, 56, 6, Math.round(wr.pct * 100) + '%')}<div><b>${wr.done} of ${wr.due} check-ins</b><p>${esc(insightLine(s, t))}</p></div></div>
    <label class="field">One thing that went well${input('win', ex?.win || '', 'Celebrate it, however small')}</label>
    <label class="field">What got in the way?${input('blocker', ex?.blocker || '', 'Be honest, not harsh')}</label>
    <label class="field">One tweak for next week${input('tweak', ex?.tweak || '', 'e.g. Do it before checking my phone')}</label>`, `<button class="btn block" data-a="save-review" data-week="${wk}">Save check-in</button>`);
}
function lapseSheet(id: string, date: string): string {
  const h = get().goals.find(x => x.id === id) as Habit | undefined; if (!h) return '';
  const left = freezesLeft(get(), h, now());
  return sheetFrame('A small slip', `<h2>What got in the way?</h2><p class="muted">No judgment. Naming the obstacle helps you plan around it.</p>
    <div class="chips">${REASONS.map(r => `<button class="chip" data-a="reason" data-v="${r}" data-id="${id}" data-date="${date}">${r}</button>`).join('')}</div>
    <div class="card"><b>Protect your streak</b><p>${left > 0 ? `You have ${left} freeze${left > 1 ? 's' : ''} left this month.` : 'No freezes left this month.'}</p><button class="btn block" data-a="freeze" data-id="${id}" data-date="${date}" ${left ? '' : 'disabled'}>Use a streak freeze</button></div>
    <div class="card"><b>Too big right now?</b><p>Shrink the habit so the next one is easy.</p><button class="btn ghost block" data-a="shrink" data-id="${id}">Make the tiny version tinier</button></div>`);
}
function scienceSheet(): string {
  return sheetFrame('The science', `<p class="muted">Stride is built on published behavior-change research. Here is what each feature rests on.</p>${SCIENCE.map(x => `<div class="card"><b>${x.title}</b><span class="muted small"> · ${x.who}</span><p>${x.what}</p><p class="how">In Stride: ${x.how}</p></div>`).join('')}`);
}

function renderSheet(): string {
  if (!sheet) return '';
  switch (sheet.kind) {
    case 'wizard': {
      const w = sheet, steps = stepsFor(w.d), cur = steps[w.step], { html, cta } = wizardStep(w.d, cur);
      const prog = `<div class="dots">${steps.map((_, i) => `<i class="${i <= w.step ? 'on' : ''}"></i>`).join('')}</div>`;
      return sheetFrame('New goal', prog + html, cta ? `<button class="btn block" data-a="next">${cta}</button>` : '', w.step > 0);
    }
    case 'detail': return detailSheet(sheet.id);
    case 'review': return reviewSheet();
    case 'science': return scienceSheet();
    case 'lapse': return lapseSheet(sheet.id, sheet.date);
  }
}

// ---------- Onboarding ----------
function onboarding(): string {
  return `<div class="onboard"><div class="big">🌱</div><h1>Stride</h1><p class="lead">A goal tracker built on how people actually change.</p>
  <ul class="points"><li><b>Start tiny.</b> Two-minute versions beat big plans.</li><li><b>Plan for obstacles.</b> If-then plans roughly double follow-through.</li><li><b>Misses are normal.</b> No guilt, no punishing streak resets.</li></ul>
  <label class="field">What should we call you?<input data-a="name" id="obname" placeholder="Optional" autocomplete="given-name"/></label>
  <button class="btn block" data-a="begin">Let's begin</button><p class="muted small center">Private: everything stays on your phone.</p></div>`;
}

// ---------- render ----------
export function render() {
  const s = get();
  if (!s.settings.onboarded) { root().innerHTML = onboarding(); return; }
  const main = tab === 'today' ? viewToday() : tab === 'goals' ? viewGoals() : tab === 'progress' ? viewProgress() : viewMe();
  const tabs: [typeof tab, string, string][] = [['today', '☀️', 'Today'], ['goals', '🎯', 'Goals'], ['progress', '📈', 'Progress'], ['me', '👤', 'Me']];
  const scroll = document.querySelector('.sheet-body')?.scrollTop ?? 0;
  const sk = sheet ? sheet.kind + ('id' in sheet ? sheet.id : '') : '';
  const anim = !!sk && sk !== lastSheetKey; lastSheetKey = sk;
  root().innerHTML = `<main class="page" ${sheet ? 'inert' : ''}>${main}</main><nav class="tabbar" ${sheet ? 'inert' : ''}>${tabs.map(([id, ic, lb]) => `<button class="${tab === id ? 'on' : ''}" data-a="tab" data-v="${id}"><span>${ic}</span>${lb}</button>`).join('')}</nav>${renderSheet().replace('class="sheet-wrap"', anim ? 'class="sheet-wrap anim"' : 'class="sheet-wrap"')}`;
  const sb = document.querySelector('.sheet-body'); if (sb) sb.scrollTop = scroll;
  const first = document.querySelector<HTMLInputElement>('.sheet input[data-field]'); if (first && sheet?.kind === 'wizard' && !first.value && matchMedia('(pointer:fine)').matches) first.focus();
}

// ---------- events ----------
function celebrate(h: Habit) {
  const st = habitStats(get(), h, now());
  try { navigator.vibrate?.(12); } catch { /* unsupported on iOS */ }
  const who = stripLead(h.identity);
  const ms = MILESTONES.includes(st.total) ? ` 🎉 ${st.total} check-ins!` : '';
  toast(st.stage === 'Automatic' && st.total === FORMATION_DAYS ? `66 check-ins. This is part of who you are now.` : `Vote cast: you're ${/^[aeiou]/i.test(who) ? 'an' : 'a'} ${who.replace(/^(a|an)\s+/i, '')}.${ms}`);
}
function setDone(id: string, tiny: boolean) {
  const h = get().goals.find(g => g.id === id) as Habit; const key = k(id, now());
  if (get().checkins[key]) { mutate(s => { delete s.checkins[key]; }); return; }
  mutate(s => { s.checkins[key] = { tiny }; }); celebrate(h);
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
  switch (a) {
    case 'begin': { const n = (document.getElementById('obname') as HTMLInputElement)?.value.trim() || ''; mutate(x => { x.settings.name = n; x.settings.onboarded = true; }); break; }
    case 'tab': tab = v as typeof tab; sheet = null; window.scrollTo(0, 0); render(); break;
    case 'new': if (active().length >= MAX_ACTIVE) return toast('Three active goals is the max. Archive one first.'); sheet = { kind: 'wizard', step: 0, d: blank() }; render(); break;
    case 'close': sheet = null; render(); break;
    case 'back': if (sheet?.kind === 'wizard') { collect(); sheet.step = Math.max(0, sheet.step - 1); render(); } break;
    case 'pick-type': if (sheet?.kind === 'wizard') { sheet.d.type = v as 'habit' | 'milestone'; sheet.step = 1; render(); } break;
    case 'next': if (sheet?.kind === 'wizard') {
      collect(); const steps = stepsFor(sheet.d), cur = steps[sheet.step], err = validate(sheet.d, cur);
      if (err) return toast(err);
      if (cur === 'confirm') return createGoal(sheet.d);
      sheet.step++; render();
    } break;
    case 'chip': { const f = document.querySelector<HTMLInputElement>(`.sheet input[data-field="${el.dataset.field}"]`); if (f) { f.value = v; f.dispatchEvent(new Event('input')); } break; }
    case 'area': if (sheet?.kind === 'wizard') { collect(); sheet.d.area = v; render(); } break;
    case 'sched': if (sheet?.kind === 'wizard') { sheet.d.sched = v as Draft['sched']; render(); } break;
    case 'day': if (sheet?.kind === 'wizard') { const n = Number(v), ds = sheet.d.days; sheet.d.days = ds.includes(n) ? ds.filter(x => x !== n) : [...ds, n]; render(); } break;
    case 'times': if (sheet?.kind === 'wizard') { sheet.d.times = Math.min(7, Math.max(1, sheet.d.times + Number(v))); render(); } break;
    case 'toggle': setDone(id, false); break;
    case 'tiny': setDone(id, true); break;
    case 'plan': openPlan.has(id) ? openPlan.delete(id) : openPlan.add(id); render(); break;
    case 'open-detail': sheet = { kind: 'detail', id }; render(); break;
    case 'open-review': sheet = { kind: 'review' }; render(); break;
    case 'open-science': sheet = { kind: 'science' }; render(); break;
    case 'open-lapse': sheet = { kind: 'lapse', id, date: el.dataset.date! }; render(); break;
    case 'lapse-skip': mutate(x => { x.lapses[k(id, el.dataset.date!)] = ''; }); break;
    case 'reason': mutate(x => { x.lapses[k(id, el.dataset.date!)] = v; }); sheet = null; toast('Noted. Thanks for being honest. Today is a fresh start.'); render(); break;
    case 'freeze': { const h = s.goals.find(g => g.id === id) as Habit; if (freezesLeft(s, h, now()) < 1) return; mutate(x => { x.freezes[k(id, el.dataset.date!)] = true; x.lapses[k(id, el.dataset.date!)] ||= 'Used a freeze'; }); sheet = null; toast('Streak protected ❄️'); render(); break; }
    case 'shrink': shrink(id); break;
    case 'dismiss': mutate(x => { x.dismissed[id] = true; }); break;
    case 'archive': mutate(() => { const g = s.goals.find(x => x.id === id)!; g.archived = true; }); sheet = null; toast('Archived. Space for what matters now.'); render(); break;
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
    case 'reset': if (confirm('Erase all goals and history on this device? This cannot be undone.')) { replace(emptyState()); tab = 'today'; sheet = null; } break;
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
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.target as HTMLElement).matches('.sheet input') && sheet?.kind === 'wizard') { e.preventDefault(); (document.querySelector('[data-a="next"]') as HTMLElement | null)?.click(); }
    if (e.key === 'Escape' && sheet) { sheet = null; render(); }
  });
}
