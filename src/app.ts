import { addDays, today as todayFn } from './dates';
import { get, mutate, replace } from './store';
import { icon } from './icons';
import { CH, H, closeSheet, collect, esc, flags, now, popSheet, render as _r, setRender, toast, ui, type Tab } from './ui/core';
import { initTimeline, keepTimelineScroll, wasDragging } from './ui/timeline';
import { initSortable } from './ui/sortable';
import { setRanks } from './actions';
import { taskSheets } from './sheets/task';
import { projectSheets } from './sheets/project';
import { routineSheets } from './sheets/routine';
import { reviewSheets } from './sheets/review';
import { prefSheets } from './sheets/prefs';
import { habitSheets, viewHabits } from './views/habits';
import { viewToday, tickTimer } from './views/today';
import { viewPlan } from './views/plan';
import { viewProjects } from './views/projects';
import { viewInsights } from './views/insights';

const SHEETS: Record<string, (sh: any) => string> = { ...taskSheets, ...projectSheets, ...routineSheets, ...reviewSheets, ...prefSheets, ...habitSheets } as any;
const TABS: [Tab, string, string][] = [['today', 'sun', 'Today'], ['plan', 'calendar', 'Plan'], ['projects', 'folder', 'Projects'], ['habits', 'repeat', 'Habits'], ['insights', 'chart', 'Insights']];
const root = () => document.getElementById('app')!;
let lastSheetKey = '';
let hadSheet = false, opener: string | null = null, lastClick: string | null = null;
/** A selector that finds the same control again after the screen is redrawn (controls are identified by their data attributes). */
function selectorOf(el: Element | null): string | null {
  if (!el || !(el instanceof HTMLElement)) return null; const a = el.dataset.a, tag = el.tagName.toLowerCase();
  if (!a) return el.id ? `#${CSS.escape(el.id)}` : el.dataset.field ? `${tag}[data-field="${el.dataset.field}"]` : null;
  let q = `${tag}[data-a="${a}"]`; for (const k of ['id', 'date', 'v', 'week', 'month', 'key', 'project', 'step', 'bid']) if (el.dataset[k]) q += `[data-${k}="${CSS.escape(el.dataset[k]!)}"]`; return q;
}

function onboarding(): string {
  const s = get().settings;
  return `<div class="onboard"><div class="logo">${icon('flag', 32)}</div><h1>Stride</h1><p class="lead">Turn big goals into a monthly, weekly and daily plan, and track whether you're really on track.</p>
  <ul class="points"><li><b>Plan top-down.</b> Project → month → week → today's 24-hour schedule.</li><li><b>See your success score.</b> Know if each project is on track, at risk or behind.</li><li><b>Build habits that stick.</b> Tiny versions, if-then plans, forgiving streaks.</li></ul>
  <label class="field">What should we call you?<input id="obname" placeholder="Optional" autocomplete="given-name"/></label>
  <div class="two"><label class="field">Day starts<input id="obstart" type="time" value="${esc(s.dayStart)}"/></label><label class="field">Day ends<input id="obend" type="time" value="${esc(s.dayEnd)}"/></label></div>
  <button class="btn block" data-a="begin">Let's begin</button><p class="muted small center">Private: everything stays on your phone.</p></div>`;
}

function renderApp() {
  const s = get();
  if (!s.settings.onboarded) { root().innerHTML = onboarding(); return; }
  const sb = document.querySelector('.sheet-body')?.scrollTop ?? 0, wy = window.scrollY;
  const prevFocus = document.activeElement && document.activeElement !== document.body ? selectorOf(document.activeElement) : null;
  const sh = ui.sheet, sk = sh ? sh.kind + (sh.id ?? sh.taskId ?? '') : '';
  flags.anim = !!sk && sk !== lastSheetKey; lastSheetKey = sk;
  const main = ui.tab === 'today' ? viewToday() : ui.tab === 'plan' ? viewPlan() : ui.tab === 'projects' ? viewProjects() : ui.tab === 'habits' ? viewHabits() : viewInsights();
  const sheetHtml = sh && SHEETS[sh.kind] ? SHEETS[sh.kind](sh) : '';
  root().innerHTML = `<main class="page" ${sh ? 'inert' : ''}>${main}</main><nav class="tabbar" aria-label="Main" ${sh ? 'inert' : ''}>${TABS.map(([id, ic, lb]) => `<button class="${ui.tab === id ? 'on' : ''}" data-a="tab" data-v="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}>${icon(ic, 24)}${lb}</button>`).join('')}</nav>${sheetHtml.replace('class="sheet-wrap ', 'class="sheet-wrap ')}`;
  const nb = document.querySelector('.sheet-body'); if (nb) nb.scrollTop = sb; else window.scrollTo(0, wy);
  keepTimelineScroll();
  // focus management: into a sheet when it opens, back to its opener when it closes, and back to the same control after a redraw
  const sheetEl = document.querySelector<HTMLElement>('.sheet');
  if (sh && !hadSheet) opener = lastClick;
  if (sh && flags.anim) sheetEl?.focus({ preventScroll: true });
  else if (!sh && hadSheet) { const o = opener && document.querySelector<HTMLElement>(opener); if (o) o.focus({ preventScroll: true }); opener = null; }
  else if (prevFocus && (document.activeElement === document.body || !document.activeElement)) document.querySelector<HTMLElement>(prevFocus)?.focus({ preventScroll: true });
  hadSheet = !!sh;
  if (ui.refocus) { const el = document.querySelector<HTMLElement>(ui.refocus); ui.refocus = ''; if (el) { el.focus(); if (el instanceof HTMLInputElement) { const n = el.value.length; try { el.setSelectionRange(n, n); } catch { /* not supported */ } } } }
}

function onClick(e: Event) {
  if (wasDragging()) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!el || el.tagName === 'INPUT') return;
  const a = el.dataset.a!; if (a !== 'close' && a !== 'sheet-back') lastClick = selectorOf(el);
  if (ui.sheet?.d && a !== 'close' && a !== 'sheet-back') collect();
  const h = H[a]; if (h) { h(el, e); return; }
}
function onChange(e: Event) {
  const el = e.target as HTMLInputElement;
  const c = el.dataset.change; if (c && CH[c]) CH[c](el);
  if (el.dataset.a === 'import' && el.files?.[0]) {
    const f = el.files[0]; if (f.size > 20 * 1024 * 1024) { toast('That file is too large to be a Stride backup'); return; }
    f.text().then(t => { try { const j = JSON.parse(t); if (!j || typeof j !== 'object' || (!Array.isArray(j.goals) && !Array.isArray(j.tasks) && !Array.isArray(j.projects))) throw 0; replace(j); toast('Backup restored'); } catch { toast('That file is not a valid Stride backup'); } });
  }
}

Object.assign(H, {
  begin: () => {
    const v = (id: string) => (document.getElementById(id) as HTMLInputElement)?.value.trim() || '';
    const st = v('obstart') || '06:00', en = v('obend') || '23:00';
    if (st >= en) return toast('Day must end after it starts');
    mutate(x => { x.settings.name = v('obname'); x.settings.onboarded = true; x.settings.dayStart = st; x.settings.dayEnd = en; });
  },
  tab: (el: HTMLElement) => { ui.tab = el.dataset.v as Tab; ui.sheet = null; ui.sheetStack = []; ui.tlScroll = -1; if (ui.tab === 'plan' && !ui.planDate) ui.planDate = now(); window.scrollTo(0, 0); _r(); },
  close: () => closeSheet(),
  'sheet-back': () => popSheet(),
});

export function init() {
  setRender(renderApp);
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && ui.sheet) { closeSheet(); return; }
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && t.matches('.sheet input[data-field="title"]')) { e.preventDefault(); (document.querySelector('.sheet [data-a="t-save"], .sheet [data-a="p-save"], .sheet [data-a="h-create"], .sheet [data-a="wl-add"]') as HTMLElement | null)?.click(); }
  });
  initTimeline();
  initSortable((_group, ids) => setRanks(ids));
  setInterval(tickTimer, 1000);
}
export const render = renderApp;
export { addDays, todayFn };
