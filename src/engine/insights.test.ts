import { describe, expect, it } from 'vitest';
import { dayRate, weekRate } from './insights';
import { emptyState, type Habit } from '../types';

const T = '2026-03-18';
const h = (id: string, over: Partial<Habit> = {}): Habit => ({
  id, type: 'habit', title: id, identity: '', area: 'Health', created: '2026-03-01',
  woop: { wish: '', outcome: '', obstacle: '', plan: '' }, schedule: { kind: 'daily' }, anchor: '', time: null, tiny: 't', ...over,
});

describe('combined progress', () => {
  it('averages full and partial goals for a day', () => {
    const a = h('a'), w = h('w', { target: 3000, unit: 'ml' });
    const s = emptyState(); s.goals = [a, w];
    s.checkins[`a|${T}`] = { tiny: false };
    s.checkins[`w|${T}`] = { tiny: false, value: 1500 };
    expect(dayRate(s, T)).toBe(0.75);
  });
  it('is null when nothing is due', () => {
    expect(dayRate(emptyState(), T)).toBeNull();
  });
  it('week rate includes partial progress', () => {
    const w = h('w', { target: 100, unit: 'x', created: '2026-03-18' });
    const s = emptyState(); s.goals = [w];
    s.checkins[`w|${T}`] = { tiny: false, value: 50 };
    expect(weekRate(s, T).pct).toBe(0.5);
  });
});
