import { today as todayFn } from '../dates';
import { icon } from '../icons';
import { get } from '../store';
import type { Project } from '../types';
import type { Status } from '../engine/projects';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const num = (n: number) => String(Math.round(n * 100) / 100);
export const pct = (p: number) => `${Math.round(p * 100)}%`;
export const now = () => todayFn();
export { icon };

export type Tab = 'today' | 'plan' | 'projects' | 'habits' | 'insights';
export type Sheet = { kind: string; [k: string]: any };
export const ui = {
  tab: 'today' as Tab, planMode: 'week' as 'month' | 'week' | 'day', planDate: '' as string, dayView: 'list' as 'timeline' | 'list',
  sheet: null as Sheet | null, tlScroll: -1, sheetStack: [] as Sheet[], refocus: '', prioOpen: '', expanded: new Set<string>(),
};
export const AREAS = ['Business', 'Health', 'Study', 'Personal', 'Money', 'Family'];
export const AREA_ICON: Record<string, string> = { Business: 'flag', Health: 'heart', Study: 'book', Personal: 'star', Money: 'coin', Family: 'heart' };

let renderFn: () => void = () => {};
export const setRender = (f: () => void) => { renderFn = f; };
export const render = () => renderFn();
export const openSheet = (s: Sheet) => { ui.sheet = s; render(); };
export const closeSheet = () => { ui.sheet = null; ui.sheetStack = []; render(); };
/** Open a sheet on top of the current one; closing it returns to the previous sheet. */
export const pushSheet = (s: Sheet) => { if (ui.sheet) ui.sheetStack.push(ui.sheet); ui.sheet = s; render(); };
export const popSheet = () => { ui.sheet = ui.sheetStack.pop() ?? null; render(); };
export const flags = { anim: false };

let toastTimer: number | undefined;
export function toast(msg: string) {
  const el = document.getElementById('toast'); if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => el.classList.remove('show'), 3200);
}

export type Handler = (el: HTMLElement, e: Event) => void;
export const H: Record<string, Handler> = {};
export const reg = (h: Record<string, Handler>) => Object.assign(H, h);

// ---------- helpers ----------
export const projColor = (idx: number) => `var(--pc${((idx % 8) + 8) % 8})`;
export const proj = (id?: string): Project | undefined => (id ? get().projects.find(p => p.id === id) : undefined);
export const activeProjects = () => get().projects.filter(p => !p.archived && p.status !== 'done');
export const nextColor = () => { const used = get().projects.map(p => p.color); for (let i = 0; i < 8; i++) if (!used.includes(i)) return i; return get().projects.length % 8; };
export const uidOf = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- components ----------
export const ring = (p: number, size = 56, stroke = 6, inner = '', color = '') => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg" stroke-width="${stroke}" fill="none"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" ${color ? `style="stroke:${color}"` : ''} stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, Math.max(0, p)))}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><span>${inner}</span></div>`;
};
export const bar = (p: number, o: { color?: string; tick?: number; tone?: 'ok' | 'warn' | 'bad' } = {}) =>
  `<div class="bar ${o.tone ?? ''}" ${o.color ? `style="--c:${o.color}"` : ''}><i style="width:${Math.round(Math.min(1, Math.max(0, p)) * 100)}%"></i>${o.tick != null ? `<span class="tick" style="left:calc(${Math.round(o.tick * 100)}% - 1px)"></span>` : ''}</div>`;
export const toggle = (on: boolean, attrs: string, label: string) => `<button type="button" class="toggle ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${attrs}><i></i></button>`;
export const input = (field: string, v: string | number, ph: string, extra = '') => `<input data-field="${field}" value="${esc(v)}" placeholder="${esc(ph)}" ${extra}/>`;
export const textarea = (field: string, v: string, ph: string) => `<textarea data-field="${field}" placeholder="${esc(ph)}">${esc(v)}</textarea>`;
export const chip = (label: string, on: boolean, attrs: string, color?: string) => `<button type="button" class="chip ${color ? 'dot' : ''} ${on ? 'on' : ''}" ${color ? `style="--c:${color}"` : ''} ${attrs}>${esc(label)}</button>`;

const STATUS_ICON: Record<Status, string> = { complete: 'check', on_track: 'check', at_risk: 'warn', behind: 'flag', not_started: 'clock', paused: 'clock' };
export const badge = (status: Status, label: string) => `<span class="badge ${status}">${icon(STATUS_ICON[status], 14)}${esc(label)}</span>`;
export const PRIO_LABEL: Record<string, string> = { must: 'High', should: 'Medium', could: 'Low' };
export const prioTag = (p: string) => `<span class="tag ${p}">${PRIO_LABEL[p] ?? p}</span>`;
/** Small flag + word showing priority; used in work lists. */
export const prioFlag = (p: string) => `<span class="pr ${p}">${icon('flag', 12)}${PRIO_LABEL[p] ?? p}</span>`;
/** Tappable priority flag: opens the High / Medium / Low switch under the row. */
export const prioButton = (id: string, p: string, open: boolean) => `<button type="button" class="pr pbtn ${p} ${open ? 'open' : ''}" data-a="prio-open" data-id="${id}" aria-expanded="${open}" aria-label="Priority: ${PRIO_LABEL[p] ?? p}. Tap to change">${icon('flag', 12)}${PRIO_LABEL[p] ?? p}</button>`;

export function sheetFrame(title: string, body: string, footer = '', o: { left?: string; right?: string; short?: boolean } = {}) {
  const left = o.left ?? (ui.sheetStack.length ? `<button class="link" data-a="sheet-back" aria-label="Back">${icon('left', 18)}</button>` : '<span></span>');
  const right = o.right ?? '<button class="link" data-a="close">Close</button>';
  return `<div class="sheet-wrap ${flags.anim ? 'anim' : ''} ${o.short ? 'short' : ''}"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title.replace(/<[^>]*>/g, ''))}" tabindex="-1"><div class="sheet-head"><div class="l">${left}</div><b>${title}</b><div class="r">${right}</div></div><div class="sheet-body" tabindex="0">${body}</div>${footer ? `<div class="sheet-foot">${footer}</div>` : ''}</div></div>`;
}

/** Read every [data-field] in the open sheet into sheet.d so a re-render doesn't lose typing. */
export function collect() {
  const d = ui.sheet?.d; if (!d) return;
  document.querySelectorAll<HTMLInputElement>('.sheet input[data-field], .sheet textarea[data-field], .sheet select[data-field]').forEach(el => {
    const f = el.dataset.field!, v = el.value.trim();
    if (f.startsWith('step') && Array.isArray(d.steps)) d.steps[Number(f.slice(4))] = v; else d[f] = v;
  });
}
export const dataOf = (el: HTMLElement) => el.dataset;

/** Long lists show the first rows and a "Show N more" button (keeps the screen quick and readable). */
export const CAP = { today: 15, week: 6, weekCont: 4, month: 25 };
export const moreBtn = (key: string, hidden: number) => `<button class="btn small ghost" style="margin:8px 0 2px" data-a="show-more" data-key="${esc(key)}">Show ${hidden} more</button>`;
/** Change handlers for inputs that save as you type or on blur: <input data-change="name">. */
export const CH: Record<string, (el: HTMLInputElement) => void> = {};
export const regChange = (h: Record<string, (el: HTMLInputElement) => void>) => Object.assign(CH, h);
