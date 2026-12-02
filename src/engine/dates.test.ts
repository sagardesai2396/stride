import { describe, expect, it } from 'vitest';
import { addDays, addMonths, daysInMonth, diffDays, dow, keyOf, monthEnd, parse, weekStart } from '../dates';
import { parseDatePhrase, parseLine } from './parse';
import { deadlineLabel, taskEnd } from './window';
import { emptyState, type Task } from '../types';

const task = (o: Partial<Task>): Task => ({ id: 'a', title: 'x', priority: 'should', estimate: 60, done: false, actual: 0, created: '2026-01-01', ...o });

describe('calendar edge cases (run these under several TZ values)', () => {
  it('month ends, leap years and year change', () => {
    expect(monthEnd('2028-02-10')).toBe('2028-02-29'); expect(monthEnd('2027-02-10')).toBe('2027-02-28'); expect(monthEnd('2026-12-01')).toBe('2026-12-31'); expect(daysInMonth('2100-02-01')).toBe(28); expect(daysInMonth('2000-02-01')).toBe(29);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01'); expect(addDays('2028-02-28', 1)).toBe('2028-02-29'); expect(addDays('2027-02-28', 1)).toBe('2027-03-01'); expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01'); expect(addMonths('2026-01-31', 1)).toBe('2026-02-01'); expect(addMonths('2026-03-01', -1)).toBe('2026-02-01');
  });
  it('day arithmetic is exact across every daylight-saving change in the year', () => {
    for (let i = 0; i < 366; i++) { const d = addDays('2026-01-01', i); expect(addDays(d, 1)).not.toBe(d); expect(diffDays(addDays(d, 1), d)).toBe(1); expect(diffDays(addDays(d, 7), d)).toBe(7); expect(keyOf(parse(d))).toBe(d); }
    expect(diffDays('2027-03-01', '2026-03-01')).toBe(365); expect(diffDays('2028-03-01', '2027-03-01')).toBe(366);
  });
  it('weekday and week start (Monday) are right around the year change', () => {
    expect(dow('2026-12-02')).toBe(3); expect(weekStart('2026-12-02')).toBe('2026-11-30'); expect(weekStart('2027-01-03')).toBe('2026-12-28'); expect(weekStart('2027-01-04')).toBe('2027-01-04'); expect(weekStart('2028-02-29')).toBe('2028-02-28');
  });
  it('29 February: valid in a leap year, rolls to the next leap year otherwise', () => {
    expect(parseDatePhrase('29 Feb', '2027-02-10')).toEqual({ due: '2028-02-29' }); expect(parseDatePhrase('29 Feb', '2028-01-10')).toEqual({ due: '2028-02-29' }); expect(parseDatePhrase('29 Feb', '2028-03-10')).toEqual({ due: '2032-02-29' }); expect(parseDatePhrase('29/2/2027', '2027-01-01')).toBeNull(); expect(parseDatePhrase('29/2/2028', '2027-01-01')).toEqual({ due: '2028-02-29' });
  });
  it('year change: "Jan" typed on 31 Dec means next January, "Dec 5" typed on 6 Dec means next year', () => {
    expect(parseDatePhrase('Jan', '2026-12-31')).toEqual({ dueMonth: '2027-01' }); expect(parseDatePhrase('5 Dec', '2026-12-06')).toEqual({ due: '2027-12-05' }); expect(parseDatePhrase('end of month', '2026-12-31')).toEqual({ due: '2026-12-31' });
    expect(parseDatePhrase('tomorrow', '2026-12-31')).toEqual({ due: '2027-01-01' }); expect(parseDatePhrase('friday', '2026-12-31')).toEqual({ due: '2027-01-01' });
  });
  it('days left are calendar days, across a daylight-saving change', () => {
    const s = emptyState(); const t = task({ from: '2026-03-01', due: '2026-03-09' });
    for (const today of ['2026-03-06', '2026-03-07', '2026-03-08']) expect(deadlineLabel(s, t, today).days).toBe(diffDays('2026-03-09', today));
    expect(deadlineLabel(s, t, '2026-03-07').left).toBe('2 days left'); expect(deadlineLabel(s, t, '2026-10-31').left).toBe('236 days overdue'); expect(taskEnd(s, task({ from: '2026-03-10', due: '2026-03-01' }))).toBe('2026-03-10');
  });
  it('one-line input with unusual spacing, case and unicode still parses', () => {
    expect(parseLine('  DESIGN   LOGO   15   DEC   HIGH  ', '2026-12-02')).toMatchObject({ title: 'DESIGN LOGO', due: '2026-12-15', priority: 'must' });
    expect(parseLine('ગુજરાતી કામ 15 Dec', '2026-12-02')).toMatchObject({ title: 'ગુજરાતી કામ', due: '2026-12-15' });
    expect(parseLine('Ship 🚀 launch kit 20/12 !!!', '2026-12-02')).toMatchObject({ title: 'Ship 🚀 launch kit', due: '2026-12-20', priority: 'must' });
    expect(parseLine('Fix it tomorrow', '2026-12-02')).toMatchObject({ due: '2026-12-03' });
  });
});
