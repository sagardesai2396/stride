import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { autoPlan, effectiveDue, isPlannable, taskMonth, workDaysBetween } from './autoplan';
import { parseDatePhrase, parseLine, parseList } from './parse';
import { dayCapacity, weekCapacity } from './planning';
import { health } from './projects';
import { emptyState, normalize, type Project, type State, type Task } from '../types';

const T = '2026-12-02'; // Wednesday
let n = 0;
const proj = (o: Partial<Project> = {}): Project => ({ id: 'p1', title: 'Shop', area: 'Business', color: 0, why: '', outcome: '', start: T, deadline: '2027-03-01', status: 'active', created: T, notes: '', blockers: [], ...o });
const task = (o: Partial<Task> = {}): Task => ({ id: 't' + ++n, title: 'x', priority: 'should', estimate: 60, done: false, actual: 0, created: T, projectId: 'p1', auto: true, ...o });
const st = (o: Partial<State> = {}): State => ({ ...emptyState(), projects: [proj()], ...o });

describe('parseDatePhrase', () => {
  const d = (s: string) => parseDatePhrase(s, T);
  it('reads numeric dates day-first', () => { expect(d('15/12')).toEqual({ due: '2026-12-15' }); expect(d('15-12-2026')).toEqual({ due: '2026-12-15' }); expect(d('2/3/27')).toEqual({ due: '2027-03-02' }); expect(d('2027-01-09')).toEqual({ due: '2027-01-09' }); });
  it('rolls a past day to next year', () => { expect(d('10/1')).toEqual({ due: '2027-01-10' }); expect(d('1 Dec')).toEqual({ due: '2027-12-01' }); expect(d('2 Dec')).toEqual({ due: '2026-12-02' }); });
  it('reads names and ordinals', () => { expect(d('15 Dec')).toEqual({ due: '2026-12-15' }); expect(d('Dec 15')).toEqual({ due: '2026-12-15' }); expect(d('15th of December')).toEqual({ due: '2026-12-15' }); expect(d('Jan 5, 2027')).toEqual({ due: '2027-01-05' }); });
  it('reads month-only and relative phrases', () => {
    expect(d('Jan')).toEqual({ dueMonth: '2027-01' }); expect(d('by March')).toEqual({ dueMonth: '2027-03' }); expect(d('December')).toEqual({ dueMonth: '2026-12' }); expect(d('Nov')).toEqual({ dueMonth: '2027-11' });
    expect(d('today')).toEqual({ due: T }); expect(d('tomorrow')).toEqual({ due: '2026-12-03' }); expect(d('end of month')).toEqual({ due: '2026-12-31' }); expect(d('next month')).toEqual({ dueMonth: '2027-01' });
    expect(d('this week')).toEqual({ due: '2026-12-06' }); expect(d('next week')).toEqual({ due: '2026-12-13' }); expect(d('friday')).toEqual({ due: '2026-12-04' }); expect(d('next wed')).toEqual({ due: '2026-12-09' });
  });
  it('rejects impossible and non-dates', () => { expect(d('31/2')).toBeNull(); expect(d('32 Dec')).toBeNull(); expect(d('banana')).toBeNull(); expect(d('')).toBeNull(); expect(d('13/13')).toBeNull(); });
});

describe('parseLine', () => {
  const p = (s: string) => parseLine(s, T)!;
  it('splits title - date - priority', () => { expect(p('Design logo - 15 Dec - high')).toMatchObject({ title: 'Design logo', due: '2026-12-15', priority: 'must', hadDate: true, hadPriority: true }); });
  it('handles commas, month-only and no priority', () => { expect(p('Launch website, Jan')).toMatchObject({ title: 'Launch website', dueMonth: '2027-01', priority: 'should', hadPriority: false }); });
  it('finds a trailing numeric date and !priority', () => { expect(p('Call suppliers 20/12 !low')).toMatchObject({ title: 'Call suppliers', due: '2026-12-20', priority: 'could' }); });
  it('understands by / before phrases and weekdays', () => { expect(p('Write report by Friday')).toMatchObject({ title: 'Write report', due: '2026-12-04' }); expect(p('Send invoice before 10 Jan')).toMatchObject({ title: 'Send invoice', due: '2027-01-10' }); });
  it('finds a trailing date and priority in either order', () => {
    expect(p('Design logo 15 Dec high')).toMatchObject({ title: 'Design logo', due: '2026-12-15', priority: 'must' });
    expect(p('Write product copy tomorrow high')).toMatchObject({ title: 'Write product copy', due: '2026-12-03', priority: 'must' });
    expect(p('Hire editor high 15 Dec')).toMatchObject({ title: 'Hire editor', due: '2026-12-15', priority: 'must' });
    expect(p('Fix bug by friday low')).toMatchObject({ title: 'Fix bug', due: '2026-12-04', priority: 'could' });
  });
  it('reads ! markers and (priority)', () => { expect(p('Fix bug !!!')).toMatchObject({ title: 'Fix bug', priority: 'must' }); expect(p('Fix bug !!')).toMatchObject({ priority: 'should' }); expect(p('Tidy desk (low)')).toMatchObject({ title: 'Tidy desk', priority: 'could' }); expect(p('Pay tax #high')).toMatchObject({ priority: 'must' }); });
  it('does not eat words that are part of the title', () => { expect(p('Call high school principal')).toMatchObject({ title: 'Call high school principal', hadPriority: false }); expect(p('Plan March campaign')).toMatchObject({ title: 'Plan March campaign', hadDate: false }); expect(p('Review low-level design')).toMatchObject({ title: 'Review low-level design' }); });
  it('keeps unmatched segments in the title', () => { expect(p('Design logo - mobile version - 15 Dec')).toMatchObject({ title: 'Design logo - mobile version', due: '2026-12-15' }); });
  it('strips bullets and numbering, returns null for empty', () => { expect(p('- Buy domain tomorrow').title).toBe('Buy domain'); expect(p('3) Buy domain').title).toBe('Buy domain'); expect(parseLine('   ', T)).toBeNull(); expect(parseLine('15 Dec', T)).toBeTruthy(); expect(parseLine('- ', T)).toBeNull(); });
  it('uses the first date only', () => { expect(p('Task - 15 Dec - 20 Dec')).toMatchObject({ due: '2026-12-15', title: 'Task - 20 Dec' }); });
  it('parses a pasted list of 20 lines and reports junk', () => {
    const text = Array.from({ length: 20 }, (_, i) => `Item ${i + 1} - ${i + 5} Dec - ${['high', 'med', 'low'][i % 3]}`).join('\n') + '\n\n   \n- \n';
    const r = parseList(text, T); expect(r).toHaveLength(21); expect(r.filter(x => x.item).length).toBe(20); expect(r[0].item).toMatchObject({ title: 'Item 1', due: '2026-12-05', priority: 'must' }); expect(r[20].item).toBeNull();
  });
});

describe('autoPlan', () => {
  it('places a far-off task no earlier than its lead time, earliest day first', () => {
    const t = task({ due: '2027-02-10', priority: 'should' }); const r = autoPlan(st({ tasks: [t] }), T);
    expect(r.assign[t.id]).toBe('2027-01-31'); expect(r.overflow).toEqual([]);                    // 10 days before the deadline
    const hi = task({ due: '2027-02-10', priority: 'must' }); expect(autoPlan(st({ tasks: [hi] }), T).assign[hi.id]).toBe('2027-01-27'); // 14 days
    const lo = task({ due: '2027-02-10', priority: 'could' }); expect(autoPlan(st({ tasks: [lo] }), T).assign[lo.id]).toBe('2027-02-03'); // 7 days
  });
  it('plans near deadlines for today onwards and never before today or project start', () => {
    const t = task({ due: '2026-12-05' }); expect(autoPlan(st({ tasks: [t] }), T).assign[t.id]).toBe(T);
    const late = st({ projects: [proj({ start: '2026-12-04' })], tasks: [t] }); expect(autoPlan(late, T).assign[t.id]).toBe('2026-12-04');
  });
  it('spreads items evenly, one big item per day when capacity is small', () => {
    const ts = Array.from({ length: 4 }, () => task({ due: '2026-12-08', estimate: 240 }));
    const s = st({ tasks: ts, settings: { ...emptyState().settings, dailyBudget: 240 } }); const r = autoPlan(s, T);
    const days = ts.map(t => r.assign[t.id]).sort(); expect(new Set(days).size).toBe(4); expect(days[0]).toBe(T); expect(r.overflow).toEqual([]);
  });
  it('keeps the deadline day as a buffer unless earlier days are full', () => {
    const a = task({ due: '2026-12-04', estimate: 60 }); expect(autoPlan(st({ tasks: [a] }), T).assign[a.id]).not.toBe('2026-12-04');
    const many = Array.from({ length: 4 }, () => task({ due: '2026-12-04', estimate: 360 }));
    const r = autoPlan(st({ tasks: many }), T); expect(Object.values(r.assign).includes('2026-12-04')).toBe(true); expect(r.overflow.length).toBe(1);
  });
  it('handles priority order: High gets the earlier day when capacity is tight', () => {
    const low = task({ title: 'low', due: '2026-12-04', priority: 'could', estimate: 360 }), high = task({ title: 'high', due: '2026-12-04', priority: 'must', estimate: 360 });
    const r = autoPlan(st({ tasks: [low, high] }), T); expect(r.assign[high.id] <= r.assign[low.id]).toBe(true);
  });
  it('respects work days', () => {
    const noSun = { ...emptyState().settings, workDays: [1, 2, 3, 4, 5, 6] };       // Sunday off
    const t = task({ due: '2026-12-06', estimate: 60 }); const s = st({ tasks: [t], settings: noSun });
    expect(autoPlan(s, T).assign[t.id]).not.toBe('2026-12-06');
    const sundayDue = task({ due: '2026-12-06', estimate: 60 }), onlyMon = { ...emptyState().settings, workDays: [1] };
    expect(autoPlan(st({ tasks: [sundayDue], settings: onlyMon }), T).assign[sundayDue.id]).toBe('2026-12-02');   // no work day before: falls back to the nearest allowed (or today)
    expect(workDaysBetween(s, '2026-12-05', '2026-12-08')).toEqual(['2026-12-05', '2026-12-07', '2026-12-08']);
    expect(dayCapacity(s, '2026-12-06')).toBe(0); expect(weekCapacity(s, '2026-11-30').days[6].available).toBe(0);
  });
  it('month-only deadlines use the end of that month', () => {
    const t = task({ dueMonth: '2026-12', due: undefined }); expect(effectiveDue(st({ tasks: [t] }), t)).toBe('2026-12-31');
    expect(autoPlan(st({ tasks: [t] }), T).assign[t.id]).toBe('2026-12-21');           // Medium: 10 days before
    expect(taskMonth(st({ tasks: [t] }), t)).toBe('2026-12');
  });
  it('work with no date falls back to the project deadline', () => {
    const t = task({ due: undefined }); const s = st({ tasks: [t] }); expect(effectiveDue(s, t)).toBe('2027-03-01'); expect(taskMonth(s, t)).toBe('2027-03');
    expect(effectiveDue(st({ tasks: [task({ projectId: undefined })] }), task({ projectId: undefined }))).toBeNull();
  });
  it('a deadline already past is planned for the next work day and flagged', () => {
    const t = task({ due: '2026-11-20' }); const r = autoPlan(st({ tasks: [t] }), T); expect(r.assign[t.id]).toBe(T); expect(r.overflow).toEqual([t.id]);
  });
  it('never moves done, locked, timed, hand-dated or paused-project tasks', () => {
    const done = task({ due: '2026-12-10', done: true }), locked = task({ due: '2026-12-10', locked: true, date: '2026-12-09' }), timed = task({ due: '2026-12-10', date: '2026-12-09', start: '10:00' });
    const manual = task({ due: '2026-12-10', date: '2026-12-09', auto: false }), free = task({ due: '2026-12-10' });
    const s = st({ tasks: [done, locked, timed, manual, free] }); const r = autoPlan(s, T);
    expect(Object.keys(r.assign)).toEqual([free.id]); expect(isPlannable(s, manual)).toBe(false);
    const paused = st({ projects: [proj({ status: 'paused' })], tasks: [task({ due: '2026-12-10' })] }); expect(Object.keys(autoPlan(paused, T).assign)).toEqual([]);
  });
  it('counts hand-placed work as load', () => {
    const fixed = task({ due: '2026-12-10', date: T, auto: false, estimate: 360 }), t = task({ due: '2026-12-03', estimate: 60 });
    expect(autoPlan(st({ tasks: [fixed, t] }), T).assign[t.id]).not.toBe(T);
  });
  it('is repeatable and `only` leaves others alone', () => {
    const ts = Array.from({ length: 6 }, (_, i) => task({ due: addDays(T, 5 + i), estimate: 90 })); let s = st({ tasks: ts });
    const r1 = autoPlan(s, T); s = { ...s, tasks: s.tasks.map(t => ({ ...t, date: r1.assign[t.id] })) }; const r2 = autoPlan(s, T); expect(r2.assign).toEqual(r1.assign);
    const only = autoPlan(s, T, { only: [ts[0].id] }); expect(Object.keys(only.assign)).toEqual([ts[0].id]); expect(only.assign[ts[0].id]).toBe(r1.assign[ts[0].id]);
  });
});

describe('plan accuracy uses deadlines', () => {
  it('a task done after its deadline counts as missed even if it was re-planned', () => {
    const p = proj({ start: '2026-11-01', deadline: '2027-01-10' });
    const late = task({ due: '2026-11-20', date: '2026-12-01', done: true, doneDate: '2026-12-01' }), ok = task({ due: '2026-11-25', done: true, doneDate: '2026-11-24' });
    const h = health(st({ projects: [p], tasks: [late, ok] }), p, T); expect(h.parts.accuracy).toBe(50);
  });
});

describe('migration v3', () => {
  it('turns monthly goals into complete-by months and adds work days', () => {
    const old = { version: 2, goals: [], monthGoals: [{ id: 'g', projectId: 'p', month: '2027-01', title: 'MVP' }], tasks: [{ id: 'a', title: 'x', goalId: 'g' }, { id: 'b', title: 'y', goalId: 'g', due: '2026-12-20' }, { id: 'c', title: 'z' }], settings: { name: 'A', onboarded: true } };
    const s = normalize(old); expect(s.tasks[0].dueMonth).toBe('2027-01'); expect(s.tasks[1].dueMonth).toBeUndefined(); expect(s.tasks[2].dueMonth).toBeUndefined();
    expect(s.settings.workDays).toEqual([0, 1, 2, 3, 4, 5, 6]); expect(s.version).toBe(3);
    expect(normalize({ settings: { workDays: [] } }).settings.workDays).toHaveLength(7);
  });
});
