import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { autoFit, conflicts, dayItems, freeSlots, layoutColumns, routineOn, snap, toMin, fromMin, fmtClock } from './schedule';
import { estimateRatio, freeMinutes, rollovers, weekCapacity, weekSummary } from './planning';
import { expectedProgress, goalProgress, health, projectProgress } from './projects';
import { balanceByArea, bestHours, dayScore } from './analytics';
import { dayICS } from '../ics';
import { emptyState, normalize, type Block, type Project, type State, type Task } from '../types';

const T = '2026-03-18'; // Wednesday
const proj = (o: Partial<Project> = {}): Project => ({ id: 'p1', title: 'Launch', area: 'Business', color: 0, why: '', outcome: '', start: addDays(T, -30), deadline: addDays(T, 30), status: 'active', created: addDays(T, -30), notes: '', blockers: [], ...o });
let n = 0;
const task = (o: Partial<Task> = {}): Task => ({ id: 't' + ++n, title: 'x', priority: 'should', estimate: 60, done: false, actual: 0, created: T, projectId: 'p1', ...o });
const st = (o: Partial<State> = {}): State => ({ ...emptyState(), ...o });
const sleep: Block = { id: 'b1', label: 'Sleep', kind: 'sleep', start: '23:00', duration: 420, days: [0, 1, 2, 3, 4, 5, 6] };

describe('time helpers', () => {
  it('converts and formats', () => {
    expect(toMin('07:30')).toBe(450); expect(fromMin(450)).toBe('07:30'); expect(fromMin(1500)).toBe('01:00');
    expect(fmtClock('00:05')).toBe('12:05 AM'); expect(fmtClock('13:00')).toBe('1:00 PM'); expect(snap(67)).toBe(60); expect(snap(68)).toBe(75);
  });
});

describe('schedule', () => {
  it('overnight routine spills into the next day', () => {
    const s = st({ blocks: [sleep] });
    const d = routineOn(s, T);
    expect(d.find(i => !i.carry)).toMatchObject({ start: 1380, end: 1440 });
    expect(d.find(i => i.carry)).toMatchObject({ start: 0, end: 360 });
  });
  it('flags a task over sleep or another task but not over a focus window', () => {
    const focus: Block = { id: 'f', label: 'Deep work', kind: 'focus', start: '09:00', duration: 180, days: [3] };
    const s = st({ blocks: [sleep, focus], tasks: [task({ id: 'a', date: T, start: '10:00', duration: 60 }), task({ id: 'b', date: T, start: '23:30', duration: 30 }), task({ id: 'c', date: T, start: '14:00', duration: 60 }), task({ id: 'd', date: T, start: '14:30', duration: 60 })] });
    const bad = conflicts(dayItems(s, T));
    expect(bad.has('t|a')).toBe(false); expect(bad.has('t|b')).toBe(true); expect(bad.has('t|c')).toBe(true); expect(bad.has('t|d')).toBe(true);
  });
  it('finds free slots around busy items', () => {
    const s = st({ tasks: [task({ date: T, start: '09:00', duration: 60 })] });
    const f = freeSlots(dayItems(s, T), 360, 720, 30);
    expect(f).toEqual([{ start: 360, end: 540 }, { start: 600, end: 720 }]);
  });
  it('auto-fit places must-do tasks first, avoids sleep and conflicts', () => {
    const s = st({ blocks: [sleep], tasks: [task({ id: 'c', priority: 'could', date: T, estimate: 30 }), task({ id: 'm', priority: 'must', date: T, estimate: 120 }), task({ id: 'x', date: T, start: '06:00', duration: 60 })] });
    const r = autoFit(s, T, { step: 15, buffer: 0 });
    expect(r.placed.map(p => p.id)).toEqual(['m', 'c']);
    expect(r.placed[0].start).toBe('07:00'); expect(r.placed[1].start).toBe('09:00'); expect(r.unplaced).toEqual([]);
  });
  it('auto-fit puts must-do work in a focus window and reports what cannot fit', () => {
    const focus: Block = { id: 'f', label: 'Deep work', kind: 'focus', start: '09:00', duration: 120, days: [3] };
    const s = st({ blocks: [focus], tasks: [task({ id: 'm', priority: 'must', date: T, estimate: 90 }), task({ id: 'huge', date: T, estimate: 2000 })] });
    const r = autoFit(s, T, { buffer: 0 });
    expect(r.placed[0]).toMatchObject({ id: 'm', start: '09:00' }); expect(r.unplaced).toEqual(['huge']);
  });
  it('auto-fit uses the best hour for must-do tasks', () => {
    const s = st({ tasks: [task({ id: 'm', priority: 'must', date: T, estimate: 60 })] });
    expect(autoFit(s, T, { bestHour: 14 }).placed[0].start).toBe('14:00');
  });
  it('lays out overlapping items in columns', () => {
    const s = st({ tasks: [task({ id: 'a', date: T, start: '10:00', duration: 60 }), task({ id: 'b', date: T, start: '10:30', duration: 60 }), task({ id: 'c', date: T, start: '12:00', duration: 30 })] });
    const l = layoutColumns(dayItems(s, T));
    expect(l['t|a']).toEqual({ col: 0, cols: 2 }); expect(l['t|b']).toEqual({ col: 1, cols: 2 }); expect(l['t|c']).toEqual({ col: 0, cols: 1 });
  });
});

describe('capacity and rollover', () => {
  it('available time excludes sleep and meals, scaled by focus factor', () => {
    const lunch: Block = { id: 'l', label: 'Lunch', kind: 'meal', start: '13:00', duration: 60, days: [3] };
    const s = st({ blocks: [sleep, lunch] });
    expect(freeMinutes(s, T)).toBe(17 * 60 - 60 - 0);   // 06:00-23:00 minus lunch (sleep starts at 23:00)
    const w = weekCapacity(s, '2026-03-16');
    expect(w.available).toBe(7 * 360);                 // every day is capped by the 6h daily work budget
    const small = weekCapacity(st({ blocks: [lunch], settings: { ...emptyState().settings, dailyBudget: 1000 } }), '2026-03-16');
    expect(small.available).toBe(6 * 714 + 672);       // without the cap: 17h x 0.7 per day, Wednesday minus lunch
  });
  it('flags overload when planned work exceeds capacity', () => {
    const s = st({ tasks: Array.from({ length: 50 }, () => task({ date: T, estimate: 120 })) });
    const w = weekCapacity(s, '2026-03-16');
    expect(w.overloaded).toBe(true); expect(w.planned).toBe(6000); expect(w.ratio).toBeGreaterThan(1);
  });
  it('lists unfinished past tasks for rollover and ignores dropped/done', () => {
    const s = st({ tasks: [task({ id: 'a', date: addDays(T, -1) }), task({ id: 'b', date: addDays(T, -2), done: true }), task({ id: 'c', date: addDays(T, -3), dropped: true }), task({ id: 'd', date: T })] });
    expect(rollovers(s, T).map(t => t.id)).toEqual(['a']);
  });
  it('estimate ratio needs 3 tracked tasks', () => {
    const mk = (a: number) => task({ done: true, estimate: 60, actual: a });
    expect(estimateRatio(st({ tasks: [mk(90), mk(90)] }))).toBeNull();
    expect(estimateRatio(st({ tasks: [mk(90), mk(90), mk(60)] }))).toEqual({ ratio: 1.33, n: 3 });
  });
  it('week summary counts planned vs done', () => {
    const s = st({ tasks: [task({ date: T, done: true, actual: 50 }), task({ date: T }), task({ date: '2026-03-25' })] });
    const w = weekSummary(s, '2026-03-16');
    expect(w).toMatchObject({ planned: 2, done: 1, plannedMin: 120, doneMin: 50 });
  });
});

describe('project progress and health', () => {
  it('weights progress by estimate and rolls up to goals', () => {
    const s = st({ projects: [proj()], monthGoals: [{ id: 'g1', projectId: 'p1', month: '2026-03', title: 'MVP' }],
      tasks: [task({ goalId: 'g1', estimate: 180, done: true, doneDate: T }), task({ goalId: 'g1', estimate: 60 })] });
    expect(projectProgress(s, s.projects[0])).toBe(0.75); expect(goalProgress(s, s.monthGoals[0])).toBe(0.75);
    expect(projectProgress(st({ projects: [proj()] }), proj())).toBeNull();
  });
  it('expected progress follows the calendar', () => {
    expect(expectedProgress(proj(), T)).toBe(0.5); expect(expectedProgress(proj(), addDays(T, -60))).toBe(0); expect(expectedProgress(proj(), addDays(T, 90))).toBe(1);
  });
  it('not started without tasks', () => { expect(health(st({ projects: [proj()] }), proj(), T).status).toBe('not_started'); });
  it('on track when ahead of pace with steady, on-time work', () => {
    const ts: Task[] = [];
    for (let w = 0; w < 4; w++) ts.push(task({ estimate: 120, done: true, date: addDays(T, -w * 7 - 1), doneDate: addDays(T, -w * 7 - 1) }));
    ts.push(task({ estimate: 120, date: addDays(T, 5) }), task({ estimate: 120, date: addDays(T, 9) }));
    const h = health(st({ projects: [proj()], tasks: ts }), proj(), T);
    expect(h.status).toBe('on_track'); expect(h.score).toBeGreaterThanOrEqual(75); expect(h.parts.pace).toBe(100);
  });
  it('behind when little is done and planned days were missed', () => {
    const ts = [task({ estimate: 60, done: true, doneDate: addDays(T, -25), date: addDays(T, -25) }), ...Array.from({ length: 6 }, (_, i) => task({ estimate: 120, date: addDays(T, -i - 1) }))];
    const h = health(st({ projects: [proj({ start: addDays(T, -30), deadline: addDays(T, 10) })], tasks: ts }), proj({ start: addDays(T, -30), deadline: addDays(T, 10) }), T);
    expect(h.status).toBe('behind'); expect(h.score).toBeLessThan(50);
  });
  it('past deadline and unfinished is behind; finished is complete', () => {
    const p = proj({ deadline: addDays(T, -2) });
    expect(health(st({ projects: [p], tasks: [task({ estimate: 60 })] }), p, T).status).toBe('behind');
    expect(health(st({ projects: [p], tasks: [task({ estimate: 60, done: true, doneDate: T })] }), p, T).status).toBe('complete');
  });
  it('a new project gets neutral consistency, accuracy and momentum', () => {
    const p = proj({ start: addDays(T, -2) });
    const h = health(st({ projects: [p], tasks: [task({ date: T })] }), p, T);
    expect(h.neutral).toMatchObject({ consistency: true, accuracy: true, momentum: true }); expect(h.parts.consistency).toBe(70);
  });
});

describe('analytics', () => {
  it('day score mixes tasks and habits', () => {
    const s = st({ tasks: [task({ date: T, estimate: 45, done: true, doneDate: T }), task({ date: T, estimate: 45 })] });
    expect(dayScore(s, T)).toBe(0.5); expect(dayScore(st(), T)).toBeNull();
  });
  it('balance sums minutes per life area', () => {
    const s = st({ projects: [proj(), proj({ id: 'p2', area: 'Health' })], tasks: [task({ done: true, doneDate: T, actual: 50 }), task({ projectId: 'p2', done: true, doneDate: T, estimate: 30 })] });
    expect(balanceByArea(s, T)).toEqual({ Business: 50, Health: 30 });
  });
  it('best hour needs enough data', () => {
    expect(bestHours(st()).hour).toBe(-1);
    const ts = Array.from({ length: 5 }, () => task({ done: true, doneHour: 10, doneDate: T }));
    expect(bestHours(st({ tasks: ts })).hour).toBe(10);
  });
});

describe('calendar export', () => {
  it('writes events with alarms and skips sleep', () => {
    const s = st({ blocks: [sleep], tasks: [task({ title: 'Write, plan', date: T, start: '09:00', duration: 90, projectId: undefined })] });
    const { text, count } = dayICS(s, T);
    expect(count).toBe(1); expect(text).toContain('BEGIN:VEVENT'); expect(text).toContain('DTSTART:20260318T090000'); expect(text).toContain('DTEND:20260318T103000');
    expect(text).toContain('SUMMARY:Write\\, plan'); expect(text).toContain('TRIGGER:-PT10M'); expect(text).not.toContain('Sleep');
    expect(text.split('\r\n').length).toBeGreaterThan(8);
  });
  it('an event ending at midnight ends on the next day', () => {
    const s = st({ tasks: [task({ date: T, start: '23:00', duration: 60, projectId: undefined })] });
    expect(dayICS(s, T).text).toContain('DTEND:20260319T000000');
  });
});

describe('migration', () => {
  it('fills new keys from an old save without losing data', () => {
    const old = { goals: [{ id: 'h' }], checkins: { 'h|2026-01-01': { tiny: false } }, freezes: {}, lapses: {}, reviews: [], dismissed: {}, settings: { name: 'Sam', onboarded: true } };
    const s = normalize(old);
    expect(s.goals).toHaveLength(1); expect(s.settings.name).toBe('Sam'); expect(s.settings.dayStart).toBe('06:00');
    expect(s.projects).toEqual([]); expect(s.dayPlans).toEqual({}); expect(s.active).toBeNull(); expect(s.version).toBe(3);
  });
  it('survives null and garbage', () => { expect(normalize(null).tasks).toEqual([]); expect(normalize({ tasks: 'x' }).tasks).toEqual([]); });
});
