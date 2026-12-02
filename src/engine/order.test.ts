import { describe, expect, it } from 'vitest';
import { applyRanks, byToday, byUrgency, hasManualOrder } from './window';
import { emptyState, type State, type Task } from '../types';

const T = '2026-12-02';
let n = 0;
const task = (o: Partial<Task> = {}): Task => ({ id: 't' + ++n, title: 'x', priority: 'should', estimate: 60, done: false, actual: 0, created: T, from: T, due: '2026-12-20', ...o });
const st = (tasks: Task[]): State => ({ ...emptyState(), tasks });
const order = (s: State, ts: Task[]) => [...ts].sort(byToday(s)).map(t => t.title);

describe('Today order', () => {
  it('without manual order it is nearest finish date, then High > Medium > Low', () => {
    const a = task({ title: 'a', due: '2026-12-10', priority: 'could' }), b = task({ title: 'b', due: '2026-12-10', priority: 'must' }), c = task({ title: 'c', due: '2026-12-05', priority: 'could' }), d = task({ title: 'd', due: '2026-12-10', priority: 'should' });
    expect(order(st([a, b, c, d]), [a, b, c, d])).toEqual(['c', 'b', 'd', 'a']);
  });
  it('ranked tasks come first, in rank order, whatever their priority or date', () => {
    const a = task({ title: 'a', priority: 'must', due: '2026-12-03' }), b = task({ title: 'b', priority: 'could', due: '2026-12-30', rank: 1 }), c = task({ title: 'c', priority: 'should', due: '2026-12-10', rank: 2 });
    expect(order(st([a, b, c]), [a, b, c])).toEqual(['b', 'c', 'a']);
  });
  it('unranked newcomers follow the ranked ones in urgency order', () => {
    const r1 = task({ title: 'r1', rank: 1, due: '2026-12-30' }), r2 = task({ title: 'r2', rank: 2, due: '2026-12-30' }), n1 = task({ title: 'n1', due: '2026-12-08', priority: 'could' }), n2 = task({ title: 'n2', due: '2026-12-08', priority: 'must' });
    expect(order(st([n1, r2, n2, r1]), [n1, r2, n2, r1])).toEqual(['r1', 'r2', 'n2', 'n1']);
  });
  it('is a consistent order for every permutation of a mixed group', () => {
    const ts = [task({ title: 'a', rank: 3 }), task({ title: 'b', rank: 1 }), task({ title: 'c', due: '2026-12-04' }), task({ title: 'd', due: '2026-12-09', priority: 'must' }), task({ title: 'e' })];
    const s = st(ts), want = order(s, ts), perms = [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [2, 0, 4, 1, 3], [1, 3, 0, 4, 2]];
    for (const p of perms) expect(order(s, p.map(i => ts[i]))).toEqual(want);
    expect(want.slice(0, 2)).toEqual(['b', 'a']);
  });
  it('equal ranks fall back to urgency instead of flipping', () => {
    const a = task({ title: 'a', rank: 1, priority: 'could' }), b = task({ title: 'b', rank: 1, priority: 'must' });
    expect(order(st([a, b]), [a, b])).toEqual(['b', 'a']); expect(order(st([b, a]), [b, a])).toEqual(['b', 'a']);
  });
  it('changing priority re-sorts an unranked group', () => {
    const a = task({ title: 'a', priority: 'should' }), b = task({ title: 'b', priority: 'should' }); const s = st([a, b]);
    expect(order(s, [a, b])).toEqual(['a', 'b']); b.priority = 'must'; expect(order(s, [a, b])).toEqual(['b', 'a']);
  });
  it('but keeps a hand-made position when the group has a manual order', () => {
    const a = task({ title: 'a', rank: 1 }), b = task({ title: 'b', rank: 2 }); const s = st([a, b]);
    b.priority = 'must'; expect(order(s, [a, b])).toEqual(['a', 'b']);
  });
  it('applyRanks numbers a group from 1 and detects manual order', () => {
    expect(applyRanks(['x', 'y', 'z'])).toEqual({ x: 1, y: 2, z: 3 }); expect(applyRanks([])).toEqual({});
    expect(hasManualOrder([task(), task()])).toBe(false); expect(hasManualOrder([task(), task({ rank: 2 })])).toBe(true);
  });
  it('byUrgency itself is unchanged: nearest end first, then priority, then bigger', () => {
    const s = st([]), a = task({ due: '2026-12-05', estimate: 30 }), b = task({ due: '2026-12-05', estimate: 90 });
    expect([a, b].sort(byUrgency(s))[0]).toBe(b);
  });
});
