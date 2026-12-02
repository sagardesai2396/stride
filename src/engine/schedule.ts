import { addDays, dow } from '../dates';
import type { Block, Habit, Priority, State, Task } from '../types';
import { isDone as habitDone, isScheduled } from './streaks';
import { activeOn, byUrgency } from './window';
import { today as realToday } from '../dates';

export const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
export const fromMin = (n: number) => { const v = ((Math.round(n) % 1440) + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };
export const fmtClock = (t: string | number) => {
  const m = typeof t === 'number' ? t : toMin(t); const h = Math.floor(m / 60) % 24, mm = m % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(mm).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};
export const fmtDur = (min: number) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`);
export const snap = (m: number, step = 15) => Math.round(m / step) * step;
export const taskDur = (t: Pick<Task, 'duration' | 'estimate'>) => t.duration ?? (t.estimate || 30);

export type ItemKind = 'task' | 'routine' | 'habit';
export interface Item { key: string; kind: ItemKind; id: string; title: string; start: number; end: number; done?: boolean; task?: Task; block?: Block; habit?: Habit; carry?: boolean }

/** Routine blocks on a day, including the part of an overnight block (e.g. sleep) that spills in from yesterday. */
export function routineOn(s: State, date: string): Item[] {
  const out: Item[] = []; const d = dow(date), prevDate = addDays(date, -1), pd = dow(prevDate);
  for (const b of s.blocks) {
    const st = toMin(b.start), en = st + b.duration;
    if (b.date ? b.date === date : b.days.includes(d)) out.push({ key: `r|${b.id}|${date}`, kind: 'routine', id: b.id, title: b.label, start: st, end: Math.min(en, 1440), block: b });
    if ((b.date ? b.date === prevDate : b.days.includes(pd)) && en > 1440) out.push({ key: `r|${b.id}|${date}|c`, kind: 'routine', id: b.id, title: b.label, start: 0, end: en - 1440, block: b, carry: true });
  }
  return out;
}
export function taskItems(s: State, date: string): Item[] {
  return s.tasks.filter(t => t.date === date && t.start && !t.dropped).map(t => {
    const st = toMin(t.start!);
    return { key: `t|${t.id}`, kind: 'task' as const, id: t.id, title: t.title, start: st, end: Math.min(1440, st + taskDur(t)), done: t.done, task: t };
  });
}
export function habitItems(s: State, date: string): Item[] {
  return s.goals.filter((g): g is Habit => g.type === 'habit' && !g.archived && !!g.time && date >= g.created && isScheduled(g, date)).map(h => {
    const st = toMin(h.time!);
    return { key: `h|${h.id}`, kind: 'habit' as const, id: h.id, title: h.title, start: st, end: Math.min(1440, st + 15), done: habitDone(s, h, date), habit: h };
  });
}
export const dayItems = (s: State, date: string): Item[] =>
  [...routineOn(s, date), ...habitItems(s, date), ...taskItems(s, date)].sort((a, b) => a.start - b.start || a.end - b.end);

const isFocusWindow = (i: Item) => i.kind === 'routine' && i.block?.kind === 'focus';
const overlap = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

/** Keys of items that clash: a task over sleep/meals/habits, or two timed things at once. */
export function conflicts(items: Item[]): Set<string> {
  const bad = new Set<string>();
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (!overlap(a, b) || (a.kind === 'routine' && b.kind === 'routine')) continue;
    if (isFocusWindow(a) || isFocusWindow(b)) continue;
    if (a.kind === 'task' || b.kind === 'task') { bad.add(a.key); bad.add(b.key); }
  }
  return bad;
}

/** Free gaps in [from,to) that are not covered by busy items (focus windows count as free). */
export function freeSlots(items: Item[], from: number, to: number, minLen = 15): { start: number; end: number }[] {
  const busy = items.filter(i => !isFocusWindow(i)).map(i => ({ start: Math.max(from, i.start), end: Math.min(to, i.end) }))
    .filter(i => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: { start: number; end: number }[] = []; let cur = from;
  for (const b of busy) { if (b.start - cur >= minLen) out.push({ start: cur, end: b.start }); cur = Math.max(cur, b.end); }
  if (to - cur >= minLen) out.push({ start: cur, end: to });
  return out;
}

const PRI: Record<Priority, number> = { must: 0, should: 1, could: 2 };
export interface FitResult { placed: { id: string; start: string; duration: number }[]; unplaced: string[] }

/** Put the day's open tasks (nearest end date first) into free time. High-priority work prefers focus windows and your best hour. */
export function autoFit(s: State, date: string, o: { step?: number; buffer?: number; bestHour?: number | null; today?: string } = {}): FitResult {
  const step = o.step ?? 15, buffer = o.buffer ?? 5;
  const from = toMin(s.settings.dayStart), to = toMin(s.settings.dayEnd);
  const todo = activeOn(s, date, o.today ?? realToday()).filter(t => !t.start && !t.done)
    .sort((a, b) => byUrgency(s)(a, b) || PRI[a.priority] - PRI[b.priority] || taskDur(b) - taskDur(a));
  const items = dayItems(s, date); const focus = items.filter(isFocusWindow);
  const placed: FitResult['placed'] = []; const unplaced: string[] = [];
  for (const t of todo) {
    const dur = snap(taskDur(t), 5) || 30;
    const cands: number[] = [];
    for (const g of freeSlots(items, from, to, dur)) for (let st = Math.ceil(g.start / step) * step; st + dur <= g.end; st += step) cands.push(st);
    if (!cands.length) { unplaced.push(t.id); continue; }
    let pool = cands;
    if (t.priority === 'must' && focus.length) { const inF = cands.filter(c => focus.some(f => c >= f.start && c + dur <= f.end)); if (inF.length) pool = inF; }
    const target = t.priority === 'must' && o.bestHour != null ? o.bestHour * 60 : -Infinity;
    const pick = pool.reduce((best, c) => (Math.abs(c - target) < Math.abs(best - target) ? c : best), pool[0]);
    placed.push({ id: t.id, start: fromMin(pick), duration: dur });
    items.push({ key: 'p|' + t.id, kind: 'task', id: t.id, title: t.title, start: pick, end: Math.min(1440, pick + dur + buffer) });
  }
  return { placed, unplaced };
}

/** Lay out overlapping items side by side: returns column index and column count per key. */
export function layoutColumns(items: Item[]): Record<string, { col: number; cols: number }> {
  const res: Record<string, { col: number; cols: number }> = {};
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  let group: Item[] = [], gEnd = -1;
  const flush = () => {
    const colEnds: number[] = []; const asg: [Item, number][] = [];
    for (const it of group) {
      let c = colEnds.findIndex(e => e <= it.start); if (c < 0) { c = colEnds.length; colEnds.push(0); }
      colEnds[c] = it.end; asg.push([it, c]);
    }
    for (const [it, c] of asg) res[it.key] = { col: c, cols: colEnds.length };
    group = [];
  };
  for (const it of sorted) { if (group.length && it.start >= gEnd) { flush(); gEnd = -1; } group.push(it); gEnd = Math.max(gEnd, it.end); }
  if (group.length) flush();
  return res;
}
