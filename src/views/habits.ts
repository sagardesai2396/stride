import { addDays, DOW_NAMES, fmtShort, diffDays, keyOf, today as todayFn } from '../dates';
import { habitStats, freezesLeft, FORMATION_DAYS, MILESTONES } from '../engine/streaks';
import { habitICS, saveFile } from '../ics';
import { ICON_NAMES, icon } from '../icons';
import { get, mutate, uid } from '../store';
import type { Goal, Habit, Milestone, Schedule } from '../types';
import { bar, chip, closeSheet, collect, esc, input, now, num, pct, popSheet, reg, render, ring, sheetFrame, toast, toggle, ui } from '../ui/core';

const ANCHORS = ['I pour my morning coffee', 'I brush my teeth', 'I sit down at my desk', 'I finish dinner', 'I get into bed', 'I get home'];
const REASONS = ['Too tired', 'Forgot', 'Too busy', 'Too hard', 'Felt unwell', 'Lost motivation'];
const MAX_ACTIVE = 5;
const k = (id: string, d: string) => `${id}|${d}`;
export const activeGoals = () => get().goals.filter(g => !g.archived);
export const activeHabits = () => activeGoals().filter((g): g is Habit => g.type === 'habit');
const miles = () => activeGoals().filter((g): g is Milestone => g.type === 'milestone');
const stripLead = (s: string) => s.replace(/^(i am|i'm|a|an)\s+/i, '').trim();
const msUnit = (m: Milestone) => (m.unit ? ' ' + esc(m.unit) : '');
const msPct = (m: Milestone) => (m.target > 0 ? Math.min(1, m.current / m.target) : m.steps.length ? m.steps.filter(s => s.done).length / m.steps.length : 0);
let openPlan = new Set<string>();

interface Draft { icon: string; title: string; rem: boolean; time: string; period: 'day' | 'week' | 'date'; target: string; unit: string; sched: 'daily' | 'days'; days: number[]; times: number; deadline: string; steps: string[]; stick: boolean; identity: string; tiny: string; anchor: string; obstacle: string; plan: string }
const blank = (first: boolean): Draft => ({ icon: 'heart', title: '', rem: false, time: '08:00', period: 'day', target: '', unit: '', sched: 'daily', days: [1, 3, 5], times: 3, deadline: '', steps: ['', '', ''], stick: first, identity: '', tiny: '', anchor: '', obstacle: '', plan: '' });

// ---------- Habits tab ----------
function habitSub(h: Habit, st: ReturnType<typeof habitStats>): string {
  const base = h.target ? `${num(st.valueToday)}/${num(h.target)}${h.unit ? ' ' + h.unit : ''}` : h.schedule.kind === 'weekly' ? `${st.weekDone}/${st.weekTarget} this week` : h.anchor ? `After ${h.anchor}${h.time ? ' · ' + h.time : ''}` : h.time ? `Daily · ${h.time}` : 'Daily';
  return base + (st.current > 1 ? ` · 🔥 ${st.current}${st.unit === 'week' ? 'w' : ''}` : '');
}
export function habitPill(h: Habit): string {
  const st = habitStats(get(), h, now()), done = st.doneToday;
  const act = done ? icon('check', 22) : h.target ? pct(st.progress) : '<span class="circ"></span>';
  const note = !done && st.neverTwice ? `<div class="pnote">Never miss twice: <button class="link" data-a="tiny" data-id="${h.id}">do the tiny version</button></div>` : !done && openPlan.has(h.id) && h.woop.obstacle ? `<div class="pnote">If ${esc(h.woop.obstacle)}, then ${esc(h.woop.plan)}.</div>` : '';
  return `<div class="hpill ${done ? 'done' : ''}" style="--p:${st.progress}"><div class="fill"></div>
    <button class="main" data-a="open-detail" data-id="${h.id}"><span class="hi" style="width:38px;height:38px;border-radius:12px;background:var(--soft);color:var(--link);display:grid;place-items:center">${icon(h.icon, 22, h.area)}</span><span class="grow" style="min-width:0"><div class="ttl ell">${esc(h.title)}</div><div class="sub ell">${esc(habitSub(h, st))}</div></span></button>
    <button class="act" data-a="${done ? 'undo' : h.target ? 'add' : 'toggle'}" data-id="${h.id}" aria-label="${done ? 'Undo' : h.target ? 'Add amount' : 'Mark done'}: ${esc(h.title)}">${act}</button></div>${note}`;
}
function milestonePill(m: Milestone): string {
  const p = msPct(m), done = p >= 1;
  return `<div class="hpill ${done ? 'done' : ''}" style="--p:${p}"><div class="fill"></div><button class="main" data-a="open-detail" data-id="${m.id}"><span class="hi" style="width:38px;height:38px;border-radius:12px;background:var(--soft);color:var(--link);display:grid;place-items:center">${icon(m.icon, 22, m.area)}</span><span class="grow" style="min-width:0"><div class="ttl ell">${esc(m.title)}</div><div class="sub ell">${m.target > 0 ? `${num(m.current)}/${num(m.target)}${msUnit(m)} · ` : ''}due ${fmtShort(m.deadline)}</div></span></button><button class="act" data-a="open-detail" data-id="${m.id}">${done ? icon('check', 22) : pct(p)}</button></div>`;
}
export function viewHabits(): string {
  const s = get(), t = now(), hs = activeHabits(), ms = miles();
  const sts = hs.map(h => ({ h, st: habitStats(s, h, t) })), due = sts.filter(x => x.st.dueToday || x.st.doneToday);
  const avg = due.length ? due.reduce((a, x) => a + x.st.progress, 0) / due.length : 0, open = due.filter(x => !x.st.doneToday).length;
  const showDone = s.settings.showCompleted !== false;
  const list = due.filter(x => showDone || !x.st.doneToday).sort((a, b) => Number(a.st.doneToday) - Number(b.st.doneToday)).map(x => habitPill(x.h)).join('');
  const rest = sts.filter(x => !x.st.dueToday && !x.st.doneToday);
  const full = activeGoals().length >= MAX_ACTIVE;
  return `<div class="topbar"><div><p class="eyebrow">Daily routines</p><h1>Habits & goals</h1></div><button class="iconbtn" data-a="open-prefs" aria-label="Preferences">${icon('sliders', 24)}</button></div>
  ${due.length ? `<div class="card summary">${ring(avg, 64, 7, pct(avg))}<div><b>${open === 0 ? 'All habits done today' : `${open} habit${open > 1 ? 's' : ''} left today`}</b><p>${open === 0 ? 'You voted for your future self. Rest easy.' : 'Unfinished loops stay on your mind. Close them.'}</p></div></div>` : ''}
  ${list}${rest.length ? `<p class="muted center small" style="margin-top:10px">${rest.map(x => esc(x.h.title)).join(', ')}: not scheduled today. Rest is part of the plan.</p>` : ''}
  ${ms.length ? `<p class="sect">Goals with a finish line</p>${ms.map(milestonePill).join('')}` : ''}
  ${!hs.length && !ms.length ? `<div class="empty"><div class="big">${icon('repeat', 30)}</div><h2>Build habits that stick</h2><p>Small daily actions with a trigger and a tiny version. Start with one.</p></div>` : ''}
  <button class="btn block" data-a="new-habit" ${full ? 'disabled' : ''}>${icon('plus', 18)} New habit or goal</button>${full ? `<p class="muted center small">${MAX_ACTIVE} active at once. Finish or archive one to add another.</p>` : ''}`;
}

// ---------- sheets ----------
function newSheet(sh: { d: Draft }): string {
  const d = sh.d, isDate = d.period === 'date', per = d.period === 'week' ? 'session' : 'day';
  const body = `
  <p class="sec">Select an icon</p><div class="icons">${ICON_NAMES.map(n => `<button type="button" class="ic ${d.icon === n ? 'on' : ''}" data-a="h-icon" data-v="${n}" aria-label="${n}">${icon(n, 24)}</button>`).join('')}</div>
  <p class="sec">Describe your goal</p>${input('title', d.title, 'Title', 'class="big-in" maxlength="60" enterkeyhint="done"')}
  <div class="group"><div class="grow-row"><span>Reminders</span>${toggle(d.rem, 'data-a="h-rem"', 'Reminders')}</div>${d.rem ? `<div class="grow-row"><span>Time</span><input type="time" data-field="time" value="${esc(d.time)}" style="width:140px"/></div>` : ''}</div>
  ${d.rem ? '<p class="hint">After you create it, open the habit and tap “Add reminders to Calendar”. Calendar alerts work even when the app is closed.</p>' : ''}
  <div class="group">
    <div class="grow-row col"><span>Goal period</span><div class="seg">${([['day', 'Day-long'], ['week', 'Weekly'], ['date', 'Until a date']] as const).map(([v, l]) => `<button type="button" class="${d.period === v ? 'on' : ''}" data-a="h-period" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="grow-row col"><span>Goal value${isDate ? '' : ' <small class="muted">(optional)</small>'}</span><div class="two">${input('target', d.target, isDate ? 'Target e.g. 10' : 'Amount e.g. 3000', 'inputmode="decimal"')}${input('unit', d.unit, isDate ? 'Unit e.g. km' : `Unit / ${per}`)}</div></div>
    ${d.period === 'day' ? `<div class="grow-row col"><span>Frequency</span><div class="seg">${([['daily', 'Every day'], ['days', 'Set days']] as const).map(([v, l]) => `<button type="button" class="${d.sched === v ? 'on' : ''}" data-a="h-sched" data-v="${v}">${l}</button>`).join('')}</div>${d.sched === 'days' ? `<div class="chips">${DOW_NAMES.map((n, i) => chip(n, d.days.includes(i), `data-a="h-day" data-v="${i}"`)).join('')}</div>` : ''}</div>` : ''}
    ${d.period === 'week' ? `<div class="grow-row"><span>Frequency</span><div class="stepper"><button type="button" data-a="h-times" data-v="-1" aria-label="Fewer">−</button><b>${d.times}× a week</b><button type="button" data-a="h-times" data-v="1" aria-label="More">＋</button></div></div>` : ''}
    ${isDate ? `<div class="grow-row"><span>Deadline</span><input type="date" data-field="deadline" value="${esc(d.deadline)}" min="${now()}" style="width:170px"/></div>` : ''}
  </div>
  ${isDate ? `<p class="sec">Break it into steps</p><div class="group" style="padding:6px 8px">${d.steps.map((x, i) => `<div class="grow-row" style="border:0;padding:6px 8px">${input('step' + i, x, i === 0 ? 'e.g. Run 2 km without stopping' : 'Optional')}</div>`).join('')}</div>` : ''}
  <button type="button" class="group grow-row tap" data-a="h-stick" aria-expanded="${d.stick}"><span><b>Make it stick</b><br><small class="muted">Cue, tiny version, if-then plan</small></span><span class="muted" style="transform:rotate(${d.stick ? 90 : 0}deg)">${icon('chev', 20)}</span></button>
  ${d.stick ? `<div class="group" style="padding:6px 16px 14px"><label class="field">Who are you becoming?${input('identity', d.identity, 'e.g. a runner')}</label>
    ${!isDate ? `<label class="field">Tiny version, under 2 minutes${input('tiny', d.tiny, 'e.g. Put on my running shoes')}</label><label class="field">After I…${input('anchor', d.anchor, 'pour my morning coffee')}</label><div class="chips">${ANCHORS.map(o => chip(o, false, `data-a="h-chip" data-field="anchor" data-v="${esc(o)}"`)).join('')}</div>` : ''}
    <label class="field">What is most likely to get in the way?${input('obstacle', d.obstacle, 'e.g. I feel too tired')}</label><label class="field">If that happens, I will…${input('plan', d.plan, 'e.g. do just the tiny version')}</label></div>` : ''}`;
  return sheetFrame('New habit or goal', body, `<button class="btn" data-a="h-create">Create</button>`, { right: '<button class="link" data-a="close">Cancel</button>' });
}
function niceStep(t: number): number { const raw = t / 8, mag = 10 ** Math.floor(Math.log10(raw)); return ([1, 2, 2.5, 5, 10].find(x => x * mag >= raw) ?? 10) * mag; }
function createHabit(d: Draft): string | null {
  if (!d.title.trim()) return 'Give your goal a title';
  const target = Number(d.target);
  if (d.target && !(target > 0)) return 'Goal value must be above 0';
  if (d.period === 'date') { if (!(target > 0)) return 'Enter a target number'; if (!d.deadline) return 'Pick a deadline'; }
  if (d.obstacle.trim() && !d.plan.trim()) return 'Add what you will do if that happens';
  if (d.period === 'day' && d.sched === 'days' && !d.days.length) return 'Pick at least one day';
  const base = { id: uid(), identity: d.identity.trim(), area: 'Health', icon: d.icon, created: now(), woop: { wish: d.title.trim(), outcome: '', obstacle: d.obstacle.trim(), plan: d.plan.trim() } };
  let g: Goal;
  if (d.period === 'date') g = { ...base, type: 'milestone', title: d.title.trim(), target, unit: d.unit.trim(), current: 0, deadline: d.deadline, log: [], steps: [{ id: uid(), text: 'Define my goal', done: true, endowed: true }, ...d.steps.filter(x => x.trim()).map(x => ({ id: uid(), text: x.trim(), done: false }))] };
  else {
    const schedule: Schedule = d.period === 'week' ? { kind: 'weekly', times: d.times } : d.sched === 'daily' ? { kind: 'daily' } : { kind: 'days', days: [...d.days].sort() };
    g = { ...base, type: 'habit', title: d.title.trim(), tiny: d.tiny.trim() || 'Just 2 minutes', anchor: d.anchor.trim(), time: d.rem ? d.time || null : null, schedule, ...(target > 0 ? { target, unit: d.unit.trim(), step: niceStep(target) } : {}) };
  }
  ui.sheet = null; mutate(s => { s.goals.push(g); });
  toast(g.type === 'habit' ? "You're set. Today is day 1." : 'Goal created. Step one is already done ✓');
  return null;
}

function detailSheet(id: string): string {
  const g = get().goals.find(x => x.id === id); if (!g) return '';
  const s = get(), t = now();
  const plan = g.woop.obstacle ? `<div class="card"><b>Your if-then plan</b><p>If <b>${esc(g.woop.obstacle)}</b>, then I will <b>${esc(g.woop.plan)}</b>.</p></div>` : '';
  const foot = `<button class="btn ghost" data-a="h-archive" data-id="${g.id}">Archive</button>`;
  const ident = g.identity ? `<p class="muted">Identity: ${esc(g.identity)}</p>` : '';
  if (g.type === 'habit') {
    const st = habitStats(s, g, t), last: string[] = [];
    for (let i = 20; i >= 0; i--) { const d = addDays(t, -i), c = s.checkins[k(g.id, d)]; const done = c && (c.tiny || !g.target || (c.value ?? 0) >= g.target); last.push(`<i class="cell ${done ? 'l4' : c ? 'l2' : s.freezes[k(g.id, d)] ? 'lf' : ''}" title="${fmtShort(d)}"></i>`); }
    const today = st.doneToday ? `<div class="card"><b>Done for today ✓</b><p class="muted">${st.tinyToday ? 'The tiny version counts.' : 'Nice work.'}</p><button class="btn ghost block" data-a="undo" data-id="${g.id}">Undo</button></div>`
      : `<div class="card"><b>Today</b>${g.target ? `<p class="muted">${num(st.valueToday)} of ${num(g.target)}${g.unit ? ' ' + esc(g.unit) : ''}</p>${bar(st.progress)}<div class="row" style="margin-top:8px"><input id="logval" type="number" inputmode="decimal" placeholder="Amount${g.unit ? ' (' + esc(g.unit) + ')' : ''}"/><button class="btn small" data-a="logh" data-id="${g.id}">Add</button></div><button class="btn soft block" data-a="add" data-id="${g.id}">+ ${num(g.step || 1)}${g.unit ? ' ' + esc(g.unit) : ''}</button>` : `<button class="btn block" data-a="toggle" data-id="${g.id}">Mark done</button>`}<button class="btn ghost block" data-a="tiny" data-id="${g.id}">Tiny version: ${esc(g.tiny)}</button></div>`;
    return sheetFrame(esc(g.title), `${today}
      <div class="card summary">${ring(st.formationPct, 72, 8, `<b>${st.total}</b>`)}<div><b>${st.stage}</b><p>${st.total} of ${FORMATION_DAYS} check-ins. Habits feel automatic around day 66 on average, with a wide range. Missing a day doesn't reset that.</p></div></div>
      <div class="stats"><div class="stat"><b>${st.current}</b><span>current ${st.unit} streak</span></div><div class="stat"><b>${st.longest}</b><span>longest</span></div><div class="stat"><b>${st.comebacks}</b><span>comebacks</span></div></div>
      <div class="card"><b>Last 3 weeks</b><div class="strip">${last.join('')}</div></div>
      <div class="card"><b>The plan</b><p>${g.anchor ? `After <b>${esc(g.anchor)}</b>, ` : ''}I will <b>${esc(g.title)}</b>.</p><p class="muted">Tiny version: ${esc(g.tiny)}</p>${ident}</div>${plan}
      <div class="card"><b>Streak freezes</b><p class="muted">${st.freezesLeft} left this month. Use one when life gets in the way, and your streak survives.</p></div>
      <button class="btn ghost block" data-a="shrink" data-id="${g.id}">Make the tiny version even tinier</button>
      <button class="btn ghost block" data-a="h-ics" data-id="${g.id}">Add reminders to Calendar</button>`, foot);
  }
  const p = msPct(g), left = g.target - g.current;
  const total = Math.max(1, diffDays(g.deadline, g.created)), elapsed = Math.min(total, Math.max(0, diffDays(t, g.created)));
  const pace = g.target > 0 ? (p >= elapsed / total ? 'On pace 👍' : 'A bit behind. Shrink the next step or adjust the date.') : '';
  return sheetFrame(esc(g.title), `<div class="card"><div class="row"><b>${num(g.current)} / ${num(g.target)}${msUnit(g)}</b><span class="muted">${pct(p)}</span></div>${bar(p)}<p class="muted">${p >= 1 ? 'Goal reached! 🎉' : p >= 0.75 ? `Almost there: only ${num(left)}${msUnit(g)} to go.` : `${num(left)}${msUnit(g)} to go · ${Math.max(0, diffDays(g.deadline, t))} days left`}</p>${pace ? `<p>${pace}</p>` : ''}</div>
    <div class="card"><b>Log progress</b><div class="row" style="margin-top:8px"><input id="logval" type="number" inputmode="decimal" placeholder="Add amount"/><button class="btn small" data-a="ms-log" data-id="${g.id}">Add</button></div></div>
    <div class="card"><b>Steps</b>${g.steps.map(x => `<button class="steprow ${x.done ? 'on' : ''}" data-a="h-step" data-id="${g.id}" data-step="${x.id}"><span class="box">${x.done ? '✓' : ''}</span>${esc(x.text)}</button>`).join('')}</div>${plan}<div class="card">${ident || '<p class="muted">Every step you finish is progress.</p>'}</div>`, foot);
}
function lapseSheet(id: string, date: string): string {
  const h = get().goals.find(x => x.id === id) as Habit | undefined; if (!h) return '';
  const left = freezesLeft(get(), h, now());
  return sheetFrame('A small slip', `<h2>What got in the way?</h2><p class="muted">No judgment. Naming the obstacle helps you plan around it.</p>
    <div class="chips">${REASONS.map(r => chip(r, false, `data-a="h-reason" data-v="${r}" data-id="${id}" data-date="${date}"`)).join('')}</div>
    <div class="card"><b>Protect your streak</b><p class="muted">${left > 0 ? `You have ${left} freeze${left > 1 ? 's' : ''} left this month.` : 'No freezes left this month.'}</p><button class="btn block" data-a="h-freeze" data-id="${id}" data-date="${date}" ${left ? '' : 'disabled'}>Use a streak freeze</button></div>
    <div class="card"><b>Too big right now?</b><p class="muted">Shrink the habit so the next one is easy.</p><button class="btn ghost block" data-a="shrink" data-id="${id}">Make the tiny version tinier</button></div>`, '', { short: true });
}
export const habitSheets = { 'habit-new': newSheet, detail: (sh: any) => detailSheet(sh.id), lapse: (sh: any) => lapseSheet(sh.id, sh.date) };

// ---------- actions ----------
function celebrate(h: Habit) {
  const st = habitStats(get(), h, now());
  try { navigator.vibrate?.(12); } catch { /* unsupported */ }
  const ms = MILESTONES.includes(st.total) ? ` 🎉 ${st.total} check-ins!` : '';
  if (st.stage === 'Automatic' && st.total === FORMATION_DAYS) return toast('66 check-ins. This is part of who you are now.');
  const who = stripLead(h.identity);
  toast(who ? `Vote cast: you're ${/^[aeiou]/i.test(who) ? 'an' : 'a'} ${who.replace(/^(a|an)\s+/i, '')}.${ms}` : `Done. One more vote for your future self.${ms}`);
}
function checkin(id: string, tiny: boolean) { const h = get().goals.find(g => g.id === id) as Habit; mutate(s => { s.checkins[k(id, now())] = tiny ? { tiny: true } : { tiny: false, value: h.target }; }); celebrate(h); }
function addAmount(id: string, amount: number) {
  const h = get().goals.find(g => g.id === id) as Habit, key = k(id, now()), was = habitStats(get(), h, now()).doneToday;
  mutate(s => { const c = s.checkins[key] ?? { tiny: false, value: 0 }; c.tiny = false; c.value = Math.round(((c.value ?? 0) + amount) * 100) / 100; s.checkins[key] = c; });
  if (!was && habitStats(get(), h, now()).doneToday) celebrate(h); else toast(`+${num(amount)}${h.unit ? ' ' + h.unit : ''} ✓`);
}
reg({
  'new-habit': () => { if (activeGoals().length >= MAX_ACTIVE) return toast(`${MAX_ACTIVE} active at once is the max. Archive one first.`); ui.sheet = { kind: 'habit-new', d: blank(!activeGoals().length) }; ui.sheetStack = []; render(); },
  'h-create': () => { collect(); const err = createHabit(ui.sheet!.d); if (err) toast(err); },
  'h-icon': el => { collect(); ui.sheet!.d.icon = el.dataset.v; render(); },
  'h-rem': () => { collect(); ui.sheet!.d.rem = !ui.sheet!.d.rem; render(); },
  'h-stick': () => { collect(); ui.sheet!.d.stick = !ui.sheet!.d.stick; render(); },
  'h-period': el => { collect(); ui.sheet!.d.period = el.dataset.v; render(); },
  'h-sched': el => { collect(); ui.sheet!.d.sched = el.dataset.v; render(); },
  'h-day': el => { collect(); const d = ui.sheet!.d, n = Number(el.dataset.v); d.days = d.days.includes(n) ? d.days.filter((x: number) => x !== n) : [...d.days, n]; render(); },
  'h-times': el => { collect(); const d = ui.sheet!.d; d.times = Math.min(7, Math.max(1, d.times + Number(el.dataset.v))); render(); },
  'h-chip': el => { const f = document.querySelector<HTMLInputElement>(`.sheet input[data-field="${el.dataset.field}"]`); if (f) f.value = el.dataset.v!; },
  'toggle': el => checkin(el.dataset.id!, false),
  'tiny': el => checkin(el.dataset.id!, true),
  'add': el => { const h = get().goals.find(g => g.id === el.dataset.id) as Habit; addAmount(h.id, h.step || 1); },
  'logh': el => { const n = Number((document.getElementById('logval') as HTMLInputElement).value); if (!(n > 0)) return toast('Enter an amount'); addAmount(el.dataset.id!, n); },
  'undo': el => { mutate(x => { delete x.checkins[k(el.dataset.id!, now())]; }); },
  'open-detail': el => { ui.sheet = { kind: 'detail', id: el.dataset.id! }; ui.sheetStack = []; render(); },
  'open-lapse': el => { ui.sheet = { kind: 'lapse', id: el.dataset.id!, date: el.dataset.date! }; ui.sheetStack = []; render(); },
  'lapse-skip': el => { mutate(x => { x.lapses[k(el.dataset.id!, el.dataset.date!)] = ''; }); },
  'h-reason': el => { mutate(x => { x.lapses[k(el.dataset.id!, el.dataset.date!)] = el.dataset.v!; }); closeSheet(); toast('Noted. Thanks for being honest. Today is a fresh start.'); },
  'h-freeze': el => { const h = get().goals.find(g => g.id === el.dataset.id) as Habit; if (freezesLeft(get(), h, now()) < 1) return; mutate(x => { x.freezes[k(h.id, el.dataset.date!)] = true; x.lapses[k(h.id, el.dataset.date!)] ||= 'Used a freeze'; }); closeSheet(); toast('Streak protected ❄️'); },
  'shrink': el => { const h = get().goals.find(g => g.id === el.dataset.id) as Habit; const v = prompt('Make it even tinier (what is the smallest version you would do on your worst day?)', h.tiny); if (v && v.trim()) { mutate(() => { h.tiny = v.trim(); }); toast('Smaller is smarter. Updated.'); } },
  'h-archive': el => { mutate(s => { s.goals.find(x => x.id === el.dataset.id)!.archived = true; }); closeSheet(); toast('Archived. Space for what matters now.'); },
  'unarchive': el => { if (activeGoals().length >= MAX_ACTIVE) return toast('Archive another goal first.'); mutate(s => { s.goals.find(x => x.id === el.dataset.id)!.archived = false; }); },
  'h-step': el => { const m = get().goals.find(g => g.id === el.dataset.id) as Milestone; const st = m.steps.find(x => x.id === el.dataset.step)!; mutate(() => { st.done = !st.done; }); if (st.done) toast(m.steps.every(x => x.done) ? 'All steps done! 🎉' : 'Step done ✓. Momentum builds.'); },
  'ms-log': el => { const n = Number((document.getElementById('logval') as HTMLInputElement).value); if (!n) return toast('Enter an amount'); const m = get().goals.find(g => g.id === el.dataset.id) as Milestone; mutate(() => { m.current = Math.round((m.current + n) * 100) / 100; m.log.push({ date: now(), value: n }); }); toast(m.current >= m.target ? 'Goal reached! 🎉🎉' : m.current / m.target >= 0.75 ? 'Almost there. Finish line in sight!' : 'Progress logged ✓'); },
  'h-ics': el => { const h = get().goals.find(g => g.id === el.dataset.id) as Habit; saveFile(`${h.title.replace(/\W+/g, '-') || 'habit'}.ics`, 'text/calendar', habitICS(h, now())); },
});
export { keyOf, todayFn, popSheet };
