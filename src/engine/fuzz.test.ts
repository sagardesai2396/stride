import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { parseLine, parseList, parseDatePhrase } from './parse';
import { activeOn, byToday, dayCommitments, deadlineLabel, loadOn, taskEnd, taskStart, effortOn } from './window';
import { dayScore } from './analytics';
import { health, projectProgress } from './projects';
import { weekCapacity, weekSummary } from './planning';
import { autoFit, dayItems } from './schedule';
import { emptyState, normalize, type State, type Task } from '../types';

// small deterministic random generator so failures are reproducible
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296; const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const WORDS = ['Design', 'logo', 'call', 'Dec', 'Jan', 'to', 'from', 'by', 'until', '10-15', '15/12', '31/2', '2027-01-09', 'today', 'tomorrow', 'next', 'week', 'month', 'end', 'of', 'high', 'low', 'med', '!', '!!', '!!!', '#high', '(low)', '-', '–', ',', ';', '|', '→', '1', '99', '0', '00', '32', 'Feb', 'February', '29', 'mon', 'friday', 'sat', 'starts', 'starting', 'priority', 'ગુજરાતી', 'हिंदी', '😀', '\u0000', '"><img src=x onerror=alert(1)>', '   ', '\t', 'x'.repeat(200)];
const T = '2026-12-02';

describe('parser never crashes or hangs on random input', () => {
  it('20,000 random lines', () => {
    const t0 = Date.now();
    for (let i = 0; i < 20000; i++) {
      const line = Array.from({ length: 1 + Math.floor(rnd() * 9) }, () => pick(WORDS)).join(rnd() < 0.2 ? '' : ' ');
      const r = parseLine(line, T);
      if (r) { expect(typeof r.title).toBe('string'); expect(r.title.length).toBeGreaterThan(0); if (r.due) expect(r.due).toMatch(/^\d{4}-\d{2}-\d{2}$/); if (r.from) expect(r.from).toMatch(/^\d{4}-\d{2}-\d{2}$/); if (r.dueMonth) expect(r.dueMonth).toMatch(/^\d{4}-\d{2}$/); expect(['must', 'should', 'could']).toContain(r.priority); }
      parseDatePhrase(line, T);
    }
    expect(Date.now() - t0).toBeLessThan(8000);
  });
  it('pathological long inputs finish quickly (no regex blow-up)', () => {
    const t0 = Date.now();
    for (const s of ['a '.repeat(5000), '10 '.repeat(3000) + 'Dec', '- '.repeat(4000), ',' .repeat(5000), 'Dec ' .repeat(2000) + 'to', ' to '.repeat(2000), '!'.repeat(5000), '1/1/'.repeat(2000), 'x'.repeat(100000)]) { parseLine(s, T); parseList(s + '\n' + s, T); }
    expect(Date.now() - t0).toBeLessThan(3000);
  });
  it('dates from the parser are always real calendar days', () => {
    for (let i = 0; i < 3000; i++) { const d = rnd() < .5 ? `${Math.ceil(rnd() * 40)}/${Math.ceil(rnd() * 14)}` : `${Math.ceil(rnd() * 40)} ${pick(['Jan', 'Feb', 'Mar', 'Dec', 'Sept'])}`; const r = parseDatePhrase(d, T); if (r?.due) { const [y, m, dd] = r.due.split('-').map(Number); const x = new Date(y, m - 1, dd, 12); expect([x.getFullYear(), x.getMonth() + 1, x.getDate()]).toEqual([y, m, dd]); } }
  });
});

const mkTask = (i: number): Task => {
  const from = addDays(T, Math.floor(rnd() * 40) - 20), end = addDays(from, Math.floor(rnd() * 30)), done = rnd() < 0.3;
  return { id: 't' + i, title: 'Task ' + i, projectId: rnd() < 0.8 ? 'p' + Math.floor(rnd() * 4) : undefined, priority: pick(['must', 'should', 'could'] as const), estimate: pick([0, 15, 30, 60, 90, 240, 600]), done, actual: 0, created: addDays(from, -3), from, due: rnd() < 0.7 ? end : undefined, dueMonth: rnd() < 0.2 ? '2027-01' : undefined, doneDate: done ? addDays(T, -Math.floor(rnd() * 5)) : undefined, rank: rnd() < 0.2 ? Math.ceil(rnd() * 9) : undefined, dropped: rnd() < 0.05, date: rnd() < 0.1 ? addDays(T, Math.floor(rnd() * 6) - 2) : undefined, start: undefined } as Task;
};
const world = (n: number): State => ({ ...emptyState(), projects: Array.from({ length: 4 }, (_, i) => ({ id: 'p' + i, title: 'P' + i, area: 'Business', color: i, why: '', outcome: '', start: addDays(T, -30), deadline: addDays(T, 60), status: (['active', 'active', 'paused', 'active'] as const)[i], created: addDays(T, -30), notes: '', blockers: [], archived: i === 3 && false })), tasks: Array.from({ length: n }, (_, i) => mkTask(i)) });

describe('engine invariants on random data', () => {
  it('no NaN, scores in range, finished tasks never listed as open, ordering is total', () => {
    const s = world(400);
    for (let d = -10; d <= 20; d++) {
      const date = addDays(T, d), items = activeOn(s, date, T);
      expect(new Set(items.map(t => t.id)).size).toBe(items.length);                                   // never listed twice
      for (const t of items) { if (t.done) expect(t.doneDate).toBe(date); expect(t.dropped).toBeFalsy(); }
      const sc = dayScore(s, date, T); if (sc != null) { expect(sc).toBeGreaterThanOrEqual(0); expect(sc).toBeLessThanOrEqual(1); }
      for (const c of dayCommitments(s, date, T)) expect(c.task.dropped).toBeFalsy();
      const load = loadOn(s, date, T); expect(Number.isFinite(load)).toBe(true); expect(load).toBeGreaterThanOrEqual(0);
    }
    for (const t of s.tasks) { expect(taskEnd(s, t) >= taskStart(t)).toBe(true); const l = deadlineLabel(s, t, T); expect(l.left.length).toBeGreaterThan(0); expect(Number.isFinite(effortOn(s, t, T, T))).toBe(true); }
    const arr = [...s.tasks].sort(byToday(s)), arr2 = [...s.tasks].reverse().sort(byToday(s));
    expect(arr.map(t => t.id)).toEqual(arr2.map(t => t.id));                                            // deterministic whatever the input order
    for (const p of s.projects) { const h = health(s, p, T); expect(h.score).toBeGreaterThanOrEqual(0); expect(h.score).toBeLessThanOrEqual(100); expect(Number.isFinite(h.progress)).toBe(true); const pr = projectProgress(s, p); if (pr != null) { expect(pr).toBeGreaterThanOrEqual(0); expect(pr).toBeLessThanOrEqual(1); } }
    const w = weekCapacity(s, '2026-11-30', T); expect(Number.isFinite(w.ratio)).toBe(true); const ws = weekSummary(s, '2026-11-30'); expect(ws.done).toBeLessThanOrEqual(ws.planned);
  });
  it('auto-fit never double-books a time and never leaves the waking hours', () => {
    for (let k = 0; k < 40; k++) {
      const s = world(60); s.blocks = [{ id: 'sl', label: 'Sleep', kind: 'sleep', start: '23:00', duration: 420, days: [0, 1, 2, 3, 4, 5, 6] }];
      const r = autoFit(s, T, { today: T, buffer: 0 }); const placed = r.placed.map(p => ({ s: Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3)), e: 0, d: p.duration })); placed.forEach(p => { p.e = p.s + p.d; });
      for (const p of placed) { expect(p.s).toBeGreaterThanOrEqual(6 * 60); expect(p.e).toBeLessThanOrEqual(23 * 60); }
      for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) expect(placed[i].s < placed[j].e && placed[j].s < placed[i].e).toBe(false);
      void dayItems;
    }
  });
});

describe('hostile or damaged saved data', () => {
  it('normalize survives junk without throwing', () => {
    const junk: any[] = [null, undefined, 0, 'x', [], {}, { tasks: 'x', projects: 5, goals: { a: 1 }, settings: 7 }, { tasks: [null, 1, 'a', { id: 1 }, {}], projects: [null, {}], goals: [null, {}, { type: 'habit' }], checkins: [], settings: { workDays: 'x', dayStart: 5 } }];
    for (const j of junk) expect(() => normalize(j)).not.toThrow();
  });
  it('after normalize every record has the fields the app relies on, with safe values', () => {
    const s = normalize({ tasks: [{ id: 'a', title: 5, priority: '"><img onerror=x>', estimate: 'abc', done: 'yes', created: 'never', from: 'soon', due: '2026-99-99' }], projects: [{ id: 'p', title: null, color: '1);x', status: 'bad', deadline: 'x', start: 7 }], blocks: [{ id: 'b', kind: 'evil"', start: 'zz', duration: 'q', days: 'x' }], goals: [{ id: 'g', type: 'nope' }, { id: 'h', type: 'habit', title: 'ok', schedule: { kind: 'zzz' } }] });
    const t = s.tasks[0]; expect(['must', 'should', 'could']).toContain(t.priority); expect(Number.isFinite(t.estimate)).toBe(true); expect(typeof t.title).toBe('string'); expect(typeof t.done).toBe('boolean'); expect(t.created).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(t.from ?? '2026-01-01').toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(t.due === undefined || /^\d{4}-\d{2}-\d{2}$/.test(t.due)).toBe(true);
    const p = s.projects[0]; expect(['active', 'paused', 'done']).toContain(p.status); expect(Number.isInteger(p.color)).toBe(true); expect(typeof p.title).toBe('string');
    for (const b of s.blocks) { expect(['sleep', 'meal', 'exercise', 'commute', 'break', 'focus', 'other']).toContain(b.kind); expect(Array.isArray(b.days)).toBe(true); expect(b.start).toMatch(/^\d{2}:\d{2}$/); expect(Number.isFinite(b.duration)).toBe(true); }
    expect(s.goals.every(g => g.type === 'habit' || g.type === 'milestone')).toBe(true);
  });
});
