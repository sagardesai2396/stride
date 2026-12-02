import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { parseDatePhrase, parseLine, parseList } from './parse';
import { dayCapacity, weekCapacity, weekSummary } from './planning';
import { health } from './projects';
import { activeOn, dayCommitments, daysLeft, deadlineLabel, effortOn, loadOn, nextUp, overdueTasks, rangeText, taskEnd, taskMonth, taskStart } from './window';
import { dayScore } from './analytics';
import { autoFit } from './schedule';
import { emptyState, normalize, type Project, type State, type Task } from '../types';

const T = '2026-12-02'; // Wednesday
let n = 0;
const proj = (o: Partial<Project> = {}): Project => ({ id: 'p1', title: 'Shop', area: 'Business', color: 0, why: '', outcome: '', start: T, deadline: '2027-03-01', status: 'active', created: T, notes: '', blockers: [], ...o });
const task = (o: Partial<Task> = {}): Task => ({ id: 't' + ++n, title: 'x', priority: 'should', estimate: 60, done: false, actual: 0, created: T, projectId: 'p1', ...o });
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
  it('parses a pasted list of 20 lines and reports junk', () => {
    const text = Array.from({ length: 20 }, (_, i) => `Item ${i + 1} - ${i + 5} Dec - ${['high', 'med', 'low'][i % 3]}`).join('\n') + '\n\n   \n- \n';
    const r = parseList(text, T); expect(r).toHaveLength(21); expect(r.filter(x => x.item).length).toBe(20); expect(r[0].item).toMatchObject({ title: 'Item 1', due: '2026-12-05', priority: 'must' }); expect(r[20].item).toBeNull();
  });
});


describe('parseLine: start and end dates', () => {
  const p = (s: string) => parseLine(s, T)!;
  it('reads "A to B" and "from A until B"', () => {
    expect(p('Design logo 10 Dec to 15 Dec high')).toMatchObject({ title: 'Design logo', from: '2026-12-10', due: '2026-12-15', priority: 'must', hadStart: true, hadDate: true });
    expect(p('Design logo from tomorrow by Friday')).toMatchObject({ title: 'Design logo', from: '2026-12-03', due: '2026-12-04' });
    expect(p('Build site from 5 Jan until 20 Jan')).toMatchObject({ title: 'Build site', from: '2027-01-05', due: '2027-01-20' });
    expect(p('Draft 10/12 - 15/12')).toMatchObject({ title: 'Draft', from: '2026-12-10', due: '2026-12-15' });
  });
  it('reads day ranges in one month', () => {
    expect(p('Write copy 10-15 Dec')).toMatchObject({ title: 'Write copy', from: '2026-12-10', due: '2026-12-15' });
    expect(p('Write copy Dec 10-15')).toMatchObject({ title: 'Write copy', from: '2026-12-10', due: '2026-12-15' });
    expect(p('Write copy 10 to 15 Jan')).toMatchObject({ from: '2027-01-10', due: '2027-01-15' });
  });
  it('reads separated segments: title - start - end - priority', () => {
    expect(p('Design logo - 10 Dec - 15 Dec - low')).toMatchObject({ title: 'Design logo', from: '2026-12-10', due: '2026-12-15', priority: 'could' });
    expect(p('Design logo - 10 Dec to 15 Dec')).toMatchObject({ from: '2026-12-10', due: '2026-12-15' });
  });
  it('a single date is the end date and the start stays open', () => {
    const r = p('Call suppliers 20 Dec'); expect(r).toMatchObject({ due: '2026-12-20', hadStart: false }); expect(r.from).toBeUndefined();
    expect(p('Launch website, Jan')).toMatchObject({ dueMonth: '2027-01', hadStart: false });
  });
  it('"from X" alone sets only the start; a month start means its first day', () => {
    expect(p('Start campaign from 10 Dec')).toMatchObject({ title: 'Start campaign', from: '2026-12-10', hadDate: false });
    expect(p('Plan launch from Jan to Mar')).toMatchObject({ from: '2027-01-01', dueMonth: '2027-03' });
  });
  it('flags a start after the end and keeps titles that merely contain "to"', () => {
    expect(p('Task 20 Dec to 10 Dec').error).toBe('Start is after the finish date');
    expect(p('Talk to the printer 15 Dec')).toMatchObject({ title: 'Talk to the printer', due: '2026-12-15', hadStart: false });
    expect(p('Go from A to B')).toMatchObject({ title: 'Go from A to B', hadDate: false });
  });
  it('rejects impossible ranges as text', () => { const r = p('Fix thing 31/2 to 5/3'); expect(r.hadStart).toBe(false); });
});

describe('task window', () => {
  it('start defaults to created; end is due, month end, project deadline, or the start day', () => {
    const a = task({ from: '2026-12-10', due: '2026-12-15' }), b = task({ dueMonth: '2027-01' }), c = task(), d = task({ projectId: undefined }), e = task({ from: '2026-12-10', due: '2026-12-05' });
    const s = st({ tasks: [a, b, c, d, e] });
    expect([taskStart(a), taskEnd(s, a)]).toEqual(['2026-12-10', '2026-12-15']); expect(taskEnd(s, b)).toBe('2027-01-31'); expect(taskEnd(s, c)).toBe('2027-03-01'); expect(taskEnd(s, d)).toBe(T); expect(taskEnd(s, e)).toBe('2026-12-10');
    expect(taskMonth(s, b)).toBe('2027-01'); expect(rangeText(s, a)).toBe('Dec 10 → Dec 15'); expect(rangeText(s, d)).toBe('Dec 2');
  });
  it('shows a task from its start day until its end day, never before', () => {
    const t = task({ from: '2026-12-05', due: '2026-12-08' }); const s = st({ tasks: [t] }); const on = (d: string) => activeOn(s, d, T).length;
    expect([on('2026-12-02'), on('2026-12-04'), on('2026-12-05'), on('2026-12-07'), on('2026-12-08'), on('2026-12-09')]).toEqual([0, 0, 1, 1, 1, 0]);
  });
  it('overdue tasks show only on today, until done', () => {
    const t = task({ from: '2026-11-20', due: '2026-11-25' }); const s = st({ tasks: [t] });
    expect(activeOn(s, T, T)).toHaveLength(1); expect(activeOn(s, addDays(T, 1), T)).toHaveLength(0); expect(overdueTasks(s, T).map(x => x.id)).toEqual([t.id]);
    expect(overdueTasks(st({ tasks: [{ ...t, done: true, doneDate: T }] }), T)).toHaveLength(0);
  });
  it('finished tasks appear only on the day they were finished; past days are history only', () => {
    const t = task({ from: '2026-11-30', due: '2026-12-10', done: true, doneDate: '2026-12-01' }), open = task({ from: '2026-11-30', due: '2026-12-10' }); const s = st({ tasks: [t, open] });
    expect(activeOn(s, '2026-12-01', T).map(x => x.id)).toEqual([t.id]); expect(activeOn(s, T, T).map(x => x.id)).toEqual([open.id]); expect(activeOn(s, '2026-12-03', T).map(x => x.id)).toEqual([open.id]);
  });
  it('pinned days show even outside the window; dropped tasks and paused or archived projects are hidden', () => {
    const pin = task({ from: '2026-12-20', due: '2026-12-25', date: '2026-12-05', start: '10:00' }); expect(activeOn(st({ tasks: [pin] }), '2026-12-05', T)).toHaveLength(1);
    expect(activeOn(st({ tasks: [task({ dropped: true })] }), T, T)).toHaveLength(0);
    expect(activeOn(st({ projects: [proj({ status: 'paused' })], tasks: [task()] }), T, T)).toHaveLength(0); expect(activeOn(st({ projects: [proj({ archived: true })], tasks: [task()] }), T, T)).toHaveLength(0);
    expect(activeOn(st({ projects: [], tasks: [task({ projectId: undefined, from: T, due: T })] }), T, T)).toHaveLength(1);
  });
  it('nextUp is the soonest task that has not started', () => {
    const a = task({ title: 'later', from: '2026-12-20' }), b = task({ title: 'soon', from: '2026-12-07' }), c = task({ from: T });
    expect(nextUp(st({ tasks: [a, b, c] }), T)?.title).toBe('soon'); expect(nextUp(st({ tasks: [c] }), T)).toBeUndefined();
  });
});

describe('deadline labels', () => {
  const L = (due: string) => { const t = task({ from: '2026-11-01', due }); return deadlineLabel(st({ tasks: [t] }), t, T); };
  it('says how long is left', () => {
    expect(L('2026-12-02')).toMatchObject({ by: 'Finish today', left: 'Due today', tone: 'warn' }); expect(L('2026-12-03')).toMatchObject({ left: '1 day left', tone: 'warn' });
    expect(L('2026-12-05')).toMatchObject({ by: 'Finish by Sat, Dec 5', left: '3 days left', tone: 'warn' }); expect(L('2026-12-20')).toMatchObject({ left: '18 days left', tone: 'muted' });
    expect(L('2026-12-01')).toMatchObject({ left: '1 day overdue', tone: 'bad' }); expect(L('2026-11-28')).toMatchObject({ left: '4 days overdue', tone: 'bad' });
  });
  it('daysLeft counts calendar days', () => { const t = task({ due: '2026-12-09' }); expect(daysLeft(st({ tasks: [t] }), t, T)).toBe(7); });
});

describe('day score and load', () => {
  it('counts what is due or overdue today plus what you finished today', () => {
    const due = task({ from: '2026-11-30', due: T, estimate: 60, done: true, doneDate: T }), open = task({ from: '2026-11-30', due: T, estimate: 60 }), over = task({ from: '2026-11-01', due: '2026-11-20', estimate: 60 }), bonus = task({ from: T, due: '2026-12-30', estimate: 60, done: true, doneDate: T }), future = task({ from: T, due: '2026-12-30' });
    const s = st({ tasks: [due, open, over, bonus, future] }); expect(dayCommitments(s, T, T)).toHaveLength(4); expect(dayScore(s, T, T)).toBe(0.5); expect(dayScore(st(), T, T)).toBeNull();
  });
  it('a task finished late counts as missed on its due day, and early work is not counted again', () => {
    const late = task({ from: '2026-11-30', due: '2026-12-01', done: true, doneDate: '2026-12-02' }), early = task({ from: '2026-11-28', due: '2026-12-05', done: true, doneDate: '2026-11-30' });
    const s = st({ tasks: [late, early] }); expect(dayScore(s, '2026-12-01', T)).toBe(0); expect(dayScore(s, '2026-12-05', T)).toBeNull(); expect(dayScore(s, '2026-11-30', T)).toBe(1);
  });
  it('spreads effort over the work days left, 0 on days off, all of it today when overdue', () => {
    const t = task({ from: T, due: '2026-12-07', estimate: 300 }), s = st({ tasks: [t] });                                // Wed..Mon = 6 days
    expect(effortOn(s, t, T, T)).toBe(50); expect(effortOn(s, t, '2026-12-08', T)).toBe(0);
    const noSun = st({ tasks: [t], settings: { ...emptyState().settings, workDays: [1, 2, 3, 4, 5, 6] } }); expect(effortOn(noSun, t, T, T)).toBe(60); expect(effortOn(noSun, t, '2026-12-06', T)).toBe(0);
    const over = task({ from: '2026-11-01', due: '2026-11-05', estimate: 90 }); expect(effortOn(st({ tasks: [over] }), over, T, T)).toBe(90);
    expect(loadOn(s, T, T)).toBe(50); expect(effortOn(st({ tasks: [{ ...t, done: true }] }), { ...t, done: true }, T, T)).toBe(0);
  });
  it('week capacity compares effort with the days, and respects work days', () => {
    const big = Array.from({ length: 9 }, () => task({ from: T, due: '2026-12-06', estimate: 600 }));
    const w = weekCapacity(st({ tasks: big }), '2026-11-30', T); expect(w.overloaded).toBe(true); expect(w.ratio).toBeGreaterThan(1);
    const ok = weekCapacity(st({ tasks: [task({ from: T, due: '2026-12-06', estimate: 120 })] }), '2026-11-30', T); expect(ok.overloaded).toBe(false); expect(ok.planned).toBe(120); expect(ok.remaining).toBe(1);
    const noSun = st({ settings: { ...emptyState().settings, workDays: [1, 2, 3, 4, 5, 6] } }); expect(dayCapacity(noSun, '2026-12-06')).toBe(0);
  });
  it('week summary counts what was due or finished that week', () => {
    const done = task({ from: '2026-11-30', due: '2026-12-04', done: true, doneDate: '2026-12-03', actual: 50 }), open = task({ from: '2026-11-30', due: '2026-12-05' }), other = task({ from: '2026-12-20', due: '2026-12-30' });
    expect(weekSummary(st({ tasks: [done, open, other] }), '2026-11-30')).toMatchObject({ planned: 2, done: 1, doneMin: 50 });
  });
});

describe('auto-fit uses the tasks active that day', () => {
  it('places in-progress tasks, nearest end date first, and skips ones that have not started', () => {
    const soon = task({ title: 'soon', from: '2026-11-30', due: '2026-12-03', estimate: 60 }), later = task({ title: 'later', from: '2026-11-30', due: '2026-12-20', estimate: 60 }), future = task({ title: 'future', from: '2026-12-10', due: '2026-12-20' });
    const r = autoFit(st({ tasks: [later, soon, future] }), T, { buffer: 0, today: T });
    expect(r.placed.map(x => x.id)).toEqual([soon.id, later.id]); expect(r.placed[0].start < r.placed[1].start).toBe(true);
  });
});

describe('deadlines kept uses the end date', () => {
  it('a task done after its end date counts as missed', () => {
    const p = proj({ start: '2026-11-01', deadline: '2027-01-10' });
    const late = task({ from: '2026-11-10', due: '2026-11-20', done: true, doneDate: '2026-12-01' }), ok = task({ from: '2026-11-10', due: '2026-11-25', done: true, doneDate: '2026-11-24' });
    expect(health(st({ projects: [p], tasks: [late, ok] }), p, T).parts.accuracy).toBe(50);
  });
});

describe('migration v4', () => {
  it('turns planned days into start dates and drops the planner fields', () => {
    const old = { version: 3, goals: [], tasks: [
      { id: 'a', title: 'auto', created: '2026-11-01', due: '2026-12-20', date: '2026-12-10', auto: true },
      { id: 'b', title: 'pinned', created: '2026-11-01', due: '2026-12-20', date: '2026-12-05', start: '10:00', duration: 60, locked: true },
      { id: 'c', title: 'dateonly', created: '2026-11-01', date: '2026-12-07' },
      { id: 'd', title: 'plain', created: '2026-11-03', due: '2026-12-25', overflow: true, weekOf: '2026-11-30' },
      { id: 'e', title: 'month', created: '2026-11-03', dueMonth: '2027-01', date: '2026-12-15', auto: true },
      { id: 'f', title: 'odd', created: '2026-11-03', due: '2026-11-02' }],
      settings: { name: 'A', onboarded: true } };
    const s = normalize(old); const by = Object.fromEntries(s.tasks.map(t => [t.id, t as any]));
    expect(by.a).toMatchObject({ from: '2026-12-10', due: '2026-12-20' }); expect(by.a.date).toBeUndefined(); expect(by.a.auto).toBeUndefined();
    expect(by.b).toMatchObject({ from: '2026-12-05', date: '2026-12-05', start: '10:00' }); expect(by.b.locked).toBeUndefined();
    expect(by.c).toMatchObject({ from: '2026-12-07', due: '2026-12-07' }); expect(by.c.date).toBeUndefined();
    expect(by.d).toMatchObject({ from: '2026-11-03', due: '2026-12-25' }); expect(by.d.overflow).toBeUndefined(); expect(by.d.weekOf).toBeUndefined();
    expect(by.e).toMatchObject({ from: '2026-12-15', dueMonth: '2027-01' }); expect(by.e.due).toBeUndefined();
    expect(by.f.from).toBe('2026-11-02'); expect(s.version).toBe(4);
  });
  it('chains from v2: goal months become end months, then start dates', () => {
    const old = { version: 2, goals: [], monthGoals: [{ id: 'g', projectId: 'p', month: '2027-01', title: 'MVP' }], tasks: [{ id: 'a', title: 'x', goalId: 'g', created: '2026-11-01', date: '2026-12-10' }, { id: 'c', title: 'z', created: '2026-11-02' }], settings: { name: 'A', onboarded: true } };
    const s = normalize(old); expect(s.tasks[0]).toMatchObject({ dueMonth: '2027-01', from: '2026-12-10' }); expect(s.tasks[1].from).toBe('2026-11-02');
    expect(s.settings.workDays).toHaveLength(7); expect(normalize({ settings: { workDays: [] } }).settings.workDays).toHaveLength(7); expect(normalize(null).version).toBe(4);
  });
  it('is idempotent on current data', () => { const cur = normalize({ tasks: [{ id: 'a', title: 'x', created: '2026-12-01', from: '2026-12-03', due: '2026-12-09' }] }); expect(normalize(JSON.parse(JSON.stringify(cur))).tasks[0]).toEqual(cur.tasks[0]); });
});
