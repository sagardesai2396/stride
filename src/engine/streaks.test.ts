import { describe, expect, it } from 'vitest';
import { habitStats, openLapses, FREEZES_PER_MONTH } from './streaks';
import { addDays } from '../dates';
import { emptyState, type Habit, type State } from '../types';

const T = '2026-03-18'; // a Wednesday
const mk = (over: Partial<Habit> = {}): Habit => ({
  id: 'h1', type: 'habit', title: 'Run', identity: 'a runner', area: 'Health', created: addDays(T, -30),
  woop: { wish: '', outcome: '', obstacle: '', plan: '' }, schedule: { kind: 'daily' }, anchor: 'coffee', time: null, tiny: 'shoes on', ...over,
});
const withDone = (h: Habit, days: number[], extra: Partial<State> = {}): State => {
  const s = emptyState(); s.goals = [h];
  for (const n of days) s.checkins[`${h.id}|${addDays(T, -n)}`] = { tiny: false };
  return Object.assign(s, extra);
};

describe('daily streaks', () => {
  it('counts consecutive days including today', () => {
    expect(habitStats(withDone(mk(), [0, 1, 2]), mk(), T).current).toBe(3);
  });
  it('an unfinished today does not break the streak', () => {
    const st = habitStats(withDone(mk(), [1, 2, 3]), mk(), T);
    expect(st.current).toBe(3); expect(st.doneToday).toBe(false);
  });
  it('one miss resets run but keeps longest; next day is a comeback', () => {
    const h = mk(); const s = withDone(h, [0, 2, 3, 4, 5]); // missed day -1
    const st = habitStats(s, h, T);
    expect(st.current).toBe(1); expect(st.longest).toBe(4); expect(st.comebacks).toBe(2);
  });
  it('a freeze bridges a missed day without counting it', () => {
    const h = mk(); const s = withDone(h, [0, 2, 3]); s.freezes[`h1|${addDays(T, -1)}`] = true;
    expect(habitStats(s, h, T).current).toBe(3);
  });
  it('flags never-miss-twice when yesterday was missed and today is open', () => {
    const h = mk(); const s = withDone(h, [2, 3]);
    expect(habitStats(s, h, T).neverTwice).toBe(true);
    s.checkins[`h1|${T}`] = { tiny: true };
    expect(habitStats(s, h, T).neverTwice).toBe(false);
  });
  it('tiny check-ins count as done', () => {
    const h = mk(); const s = withDone(h, [1]); s.checkins[`h1|${T}`] = { tiny: true };
    const st = habitStats(s, h, T); expect(st.current).toBe(2); expect(st.tinyToday).toBe(true);
  });
  it('freeze allowance is per-month', () => {
    const h = mk(); const s = withDone(h, []);
    s.freezes[`h1|${addDays(T, -1)}`] = true;
    expect(habitStats(s, h, T).freezesLeft).toBe(FREEZES_PER_MONTH - 1);
  });
});

describe('specific days', () => {
  it('skips unscheduled days', () => {
    // Mon/Wed/Fri habit. T is Wed. Done Wed, Mon(-2), Fri(-5); Sun/Tue/Thu/Sat ignored.
    const h = mk({ schedule: { kind: 'days', days: [1, 3, 5] } });
    expect(habitStats(withDone(h, [0, 2, 5]), h, T).current).toBe(3);
  });
});

describe('weekly flex', () => {
  it('streak counts weeks that hit the target; current week stays open', () => {
    const h = mk({ schedule: { kind: 'weekly', times: 2 }, created: '2026-02-23' }); // Monday
    const s = emptyState(); s.goals = [h];
    for (const d of ['2026-02-23', '2026-02-25', '2026-03-02', '2026-03-04', '2026-03-09', '2026-03-11']) s.checkins[`h1|${d}`] = { tiny: false };
    const st = habitStats(s, h, T); // week of 03-16 has 0 so far -> open
    expect(st.current).toBe(3); expect(st.unit).toBe('week'); expect(st.dueToday).toBe(true);
  });
  it('a short past week resets the run', () => {
    const h = mk({ schedule: { kind: 'weekly', times: 2 }, created: '2026-02-23' });
    const s = emptyState(); s.goals = [h];
    for (const d of ['2026-02-23', '2026-02-25', '2026-03-02']) s.checkins[`h1|${d}`] = { tiny: false };
    expect(habitStats(s, h, T).current).toBe(0);
  });
});

describe('lapses', () => {
  it('finds recent missed scheduled days and respects acknowledgements', () => {
    const h = mk(); const s = withDone(h, [0, 3]);
    expect(openLapses(s, h, T)).toEqual([addDays(T, -1), addDays(T, -2)]);
    s.lapses[`h1|${addDays(T, -1)}`] = 'Too tired';
    expect(openLapses(s, h, T)).toEqual([addDays(T, -2)]);
  });
});

describe('formation', () => {
  it('progresses to Automatic at 66 completions', () => {
    const h = mk({ created: addDays(T, -100) });
    const s = withDone(h, Array.from({ length: 66 }, (_, i) => i));
    const st = habitStats(s, h, T); expect(st.stage).toBe('Automatic'); expect(st.formationPct).toBe(1);
  });
});

describe('amount goals (e.g. 3000 ml)', () => {
  const water = () => mk({ id: 'w', target: 3000, unit: 'ml', step: 250 });
  it('partial amount is progress, not a completion', () => {
    const h = water(); const s = emptyState(); s.goals = [h];
    s.checkins[`w|${T}`] = { tiny: false, value: 1500 };
    const st = habitStats(s, h, T);
    expect(st.progress).toBe(0.5); expect(st.doneToday).toBe(false); expect(st.total).toBe(0); expect(st.valueToday).toBe(1500);
  });
  it('reaching the target completes the day and extends the streak', () => {
    const h = water(); const s = emptyState(); s.goals = [h];
    s.checkins[`w|${addDays(T, -1)}`] = { tiny: false, value: 3000 };
    s.checkins[`w|${T}`] = { tiny: false, value: 3200 };
    const st = habitStats(s, h, T);
    expect(st.progress).toBe(1); expect(st.doneToday).toBe(true); expect(st.current).toBe(2);
  });
  it('a partial day breaks the streak like a miss', () => {
    const h = water(); const s = emptyState(); s.goals = [h];
    s.checkins[`w|${addDays(T, -2)}`] = { tiny: false, value: 3000 };
    s.checkins[`w|${addDays(T, -1)}`] = { tiny: false, value: 500 };
    expect(habitStats(s, h, T).current).toBe(0);
  });
  it('the tiny version counts as a full win even with an amount target', () => {
    const h = water(); const s = emptyState(); s.goals = [h];
    s.checkins[`w|${T}`] = { tiny: true };
    expect(habitStats(s, h, T).doneToday).toBe(true);
  });
});
