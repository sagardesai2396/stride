import { addDays, diffDays, dow, monthOf, weekStart } from '../dates';
import type { Habit, State } from '../types';

export const FREEZES_PER_MONTH = 2;
export const FORMATION_DAYS = 66; // Lally et al. 2009: median ~66 days to automaticity
const MAX_LOOKBACK = 800;

const k = (id: string, d: string) => `${id}|${d}`;

/** 0..1 progress of a habit on a day. A tiny win or a plain check-in counts as complete. */
export function dayProgress(s: State, h: Habit, d: string): number {
  const c = s.checkins[k(h.id, d)];
  if (!c) return 0;
  if (c.tiny) return 1;
  if (h.target && h.target > 0) return Math.min(1, Math.max(0, (c.value ?? 0) / h.target));
  return 1;
}
export const isDone = (s: State, h: Habit, d: string) => dayProgress(s, h, d) >= 1;
export const isFrozen = (s: State, h: Habit, d: string) => !!s.freezes[k(h.id, d)];

export function isScheduled(h: Habit, d: string): boolean {
  if (h.schedule.kind === 'daily') return true;
  if (h.schedule.kind === 'days') return h.schedule.days.includes(dow(d));
  return false; // weekly-flex habits have no fixed days
}

export function weekCount(s: State, h: Habit, d: string): number {
  const ws = weekStart(d);
  let n = 0;
  for (let i = 0; i < 7; i++) if (isDone(s, h, addDays(ws, i))) n++;
  return n;
}

export type Stage = 'Starting' | 'Building' | 'Forming' | 'Automatic';
export interface HabitStats {
  current: number; longest: number; total: number; comebacks: number;
  unit: 'day' | 'week';
  doneToday: boolean; tinyToday: boolean; dueToday: boolean;
  progress: number; valueToday: number;       // today's 0..1 progress and logged amount
  formationPct: number; stage: Stage; freezesLeft: number;
  neverTwice: boolean;            // missed the last scheduled day and not done today yet
  weekDone: number; weekTarget: number;
}

export const stageFor = (total: number): Stage =>
  total >= FORMATION_DAYS ? 'Automatic' : total >= 30 ? 'Forming' : total >= 10 ? 'Building' : 'Starting';

export function freezesLeft(s: State, h: Habit, d: string): number {
  const m = monthOf(d);
  const used = Object.keys(s.freezes).filter(x => x.startsWith(h.id + '|') && monthOf(x.split('|')[1]) === m).length;
  return Math.max(0, FREEZES_PER_MONTH - used);
}

export function habitStats(s: State, h: Habit, today: string): HabitStats {
  const start = diffDays(today, h.created) > MAX_LOOKBACK ? addDays(today, -MAX_LOOKBACK) : h.created;
  let run = 0, longest = 0, comebacks = 0, prevMissed = false;
  const total = Object.keys(s.checkins).filter(x => x.startsWith(h.id + '|') && isDone(s, h, x.slice(h.id.length + 1))).length;
  const weekly = h.schedule.kind === 'weekly';
  const times = h.schedule.kind === 'weekly' ? h.schedule.times : 0;
  let neverTwice = false;

  if (!weekly) {
    let lastScheduledMissed = false;
    for (let d = start; d <= today; d = addDays(d, 1)) {
      if (!isScheduled(h, d)) continue;
      if (isDone(s, h, d)) {
        run++; longest = Math.max(longest, run);
        if (prevMissed) comebacks++;
        prevMissed = false; lastScheduledMissed = false;
      } else if (isFrozen(s, h, d)) {
        lastScheduledMissed = false; // bridge: neither counts nor breaks
      } else if (d === today) {
        // still open today: does not break anything
      } else {
        run = 0; prevMissed = true; lastScheduledMissed = true;
      }
    }
    neverTwice = lastScheduledMissed && !isDone(s, h, today);
  } else {
    for (let w = weekStart(start); w <= weekStart(today); w = addDays(w, 7)) {
      let n = 0;
      for (let i = 0; i < 7; i++) if (isDone(s, h, addDays(w, i))) n++;
      if (n >= times) { run++; longest = Math.max(longest, run); if (prevMissed) comebacks++; prevMissed = false; }
      else if (w === weekStart(today)) { /* current week still open */ }
      else { run = 0; prevMissed = true; }
    }
  }

  const doneToday = isDone(s, h, today);
  const wk = weekCount(s, h, today);
  const dueToday = weekly ? wk < times : isScheduled(h, today);
  return {
    current: run, longest, total, comebacks, unit: weekly ? 'week' : 'day',
    doneToday, tinyToday: !!s.checkins[k(h.id, today)]?.tiny, dueToday,
    progress: dayProgress(s, h, today), valueToday: s.checkins[k(h.id, today)]?.value ?? 0,
    formationPct: Math.min(1, total / FORMATION_DAYS), stage: stageFor(total),
    freezesLeft: freezesLeft(s, h, today), neverTwice,
    weekDone: wk, weekTarget: times,
  };
}

/** Recent scheduled days (excluding today) that were missed and not yet acknowledged. */
export function openLapses(s: State, h: Habit, today: string, within = 3): string[] {
  if (h.schedule.kind === 'weekly') return [];
  const out: string[] = [];
  for (let i = 1; i <= within; i++) {
    const d = addDays(today, -i);
    if (d < h.created) break;
    if (isScheduled(h, d) && !isDone(s, h, d) && !isFrozen(s, h, d) && s.lapses[k(h.id, d)] === undefined) out.push(d);
  }
  return out;
}

export const MILESTONES = [3, 7, 14, 21, 30, 50, 66, 100, 200, 365];
