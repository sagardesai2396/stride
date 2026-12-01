import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { coach } from './coach';
import { phaseMonths, TEMPLATES } from '../templates';
import { emptyState, type Project, type Task } from '../types';

const T = '2026-03-18';
const proj = (o: Partial<Project> = {}): Project => ({ id: 'p', title: 'Book', area: 'Personal', color: 0, why: '', outcome: '', start: addDays(T, -40), deadline: addDays(T, 10), status: 'active', created: addDays(T, -40), notes: '', blockers: [], ...o });
const task = (o: Partial<Task>): Task => ({ id: Math.random().toString(36), title: 't', priority: 'must', estimate: 120, done: false, actual: 0, created: T, projectId: 'p', ...o });

describe('coach line', () => {
  it('gives a default tip with no data', () => { expect(coach(emptyState(), T)).toMatch(/top 3/); });
  it('flags a behind project first', () => {
    const s = { ...emptyState(), projects: [proj()], tasks: [task({ done: true, doneDate: addDays(T, -30), date: addDays(T, -30) }), ...Array.from({ length: 5 }, (_, i) => task({ date: addDays(T, -i - 1) }))] };
    expect(coach(s, T)).toContain('Book is behind');
  });
  it('warns about an overloaded week', () => {
    const s = { ...emptyState(), tasks: Array.from({ length: 40 }, () => task({ projectId: undefined, date: T, estimate: 120 })) };
    expect(coach(s, T)).toMatch(/overloaded/);
  });
  it('points out chronic under-estimation', () => {
    const s = { ...emptyState(), tasks: Array.from({ length: 4 }, () => task({ projectId: undefined, done: true, estimate: 60, actual: 100, doneDate: T })) };
    expect(coach(s, T)).toMatch(/1\.67× longer/);
  });
});

describe('templates', () => {
  it('spreads phases across the available months, first to last', () => {
    expect(phaseMonths(['a', 'b', 'c', 'd', 'e'], 5).map(x => x.title)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(phaseMonths(['a', 'b', 'c', 'd', 'e'], 3).map(x => x.title)).toEqual(['a', 'c', 'e']);
    expect(phaseMonths(['a', 'b', 'c'], 1).map(x => x.title)).toEqual(['a']);
    expect(phaseMonths(['a', 'b'], 9).map(x => x.title)).toEqual(['a', 'b']);
    expect(phaseMonths([], 4)).toEqual([]);
  });
  it('every template is well formed', () => {
    for (const t of TEMPLATES) { expect(t.id && t.name && t.area).toBeTruthy(); t.starters.forEach(s => expect(s.estimate).toBeGreaterThan(0)); }
    expect(new Set(TEMPLATES.map(t => t.id)).size).toBe(TEMPLATES.length);
  });
});
