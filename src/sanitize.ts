import { isValidYMD, today } from './dates';
import type { ActiveSession, Block, BlockKind, Energy, Goal, MonthGoal, MonthReview, Priority, Project, Review, Session, Settings, State, Step, Task } from './types';

// Everything that comes from storage or a backup file is untrusted: check types, whitelist values, clamp numbers, drop broken records.
const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown, max = 400, def = ''): string => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v).slice(0, max) : def);
const idOf = (v: unknown): string | null => { const s = str(v, 64); return /^[\w.-]{1,64}$/.test(s) ? s : null; };
export const num = (v: unknown, def: number, min = -1e9, max = 1e9): number => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
const int = (v: unknown, def: number, min: number, max: number) => Math.round(num(v, def, min, max));
export const bool = (v: unknown, def = false) => (typeof v === 'boolean' ? v : def);
const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : def);
export const date = (v: unknown): string | undefined => { if (typeof v !== 'string') return undefined; const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); return m && isValidYMD(+m[1], +m[2], +m[3]) ? v : undefined; };
const month = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : undefined);
const time = (v: unknown): string | undefined => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined);
const days = (v: unknown) => [...new Set(arr(v).map(x => int(x, -1, -1, 6)).filter(x => x >= 0))].sort();

const PRIOS = ['must', 'should', 'could'] as const, BLOCKS = ['sleep', 'meal', 'exercise', 'commute', 'break', 'focus', 'other'] as const;
const STATUS = ['active', 'paused', 'done'] as const;

function uniq<T extends { id: string }>(xs: (T | null)[]): T[] { const seen = new Set<string>(); const out: T[] = []; for (const x of xs) if (x && !seen.has(x.id)) { seen.add(x.id); out.push(x); } return out; }

export function task(r: any): Task | null {
  if (!isObj(r)) return null; const id = idOf(r.id); if (!id) return null;
  const created = date(r.created) ?? today(), t: Task = { id, title: str(r.title, 200, 'Untitled'), priority: oneOf(r.priority, PRIOS, 'should') as Priority, estimate: int(r.estimate, 60, 0, 1440 * 7), done: bool(r.done), actual: int(r.actual, 0, 0, 1e6), created };
  const pid = idOf(r.projectId); if (pid) t.projectId = pid; const gid = idOf(r.goalId); if (gid) t.goalId = gid;
  const from = date(r.from), due = date(r.due), dm = month(r.dueMonth), pin = date(r.date), st = time(r.start);
  if (from) t.from = from; if (due) t.due = due; else if (dm) t.dueMonth = dm; if (pin) t.date = pin;
  if (st) { t.start = st; t.duration = int(r.duration, t.estimate || 30, 5, 1440); }
  const dd = date(r.doneDate); if (t.done && dd) t.doneDate = dd; if (t.done && r.doneHour != null) t.doneHour = int(r.doneHour, 12, 0, 23);
  const notes = str(r.notes, 4000); if (notes) t.notes = notes; if (bool(r.dropped)) t.dropped = true; if (r.rolled != null) t.rolled = int(r.rolled, 0, 0, 1000); if (r.rank != null) t.rank = int(r.rank, 1, 0, 1e6);
  return t;
}
export function project(r: any): Project | null {
  if (!isObj(r)) return null; const id = idOf(r.id); if (!id) return null;
  const created = date(r.created) ?? today(), start = date(r.start) ?? created;
  const p: Project = { id, title: str(r.title, 120, 'Untitled project'), area: str(r.area, 40, 'Business'), color: ((int(r.color, 0, -1e6, 1e6) % 8) + 8) % 8, why: str(r.why, 1000), outcome: str(r.outcome, 1000), start, deadline: date(r.deadline) ?? start, status: oneOf(r.status, STATUS, 'active'), created, notes: str(r.notes, 8000),
    blockers: uniq(arr(r.blockers).map(b => (isObj(b) && idOf(b.id) ? { id: idOf(b.id)!, text: str(b.text, 300), date: date(b.date) ?? created, ...(bool(b.resolved) ? { resolved: true } : {}) } : null))) };
  if (bool(r.archived)) p.archived = true; return p;
}
function step(r: any): Step | null { return isObj(r) && idOf(r.id) ? { id: idOf(r.id)!, text: str(r.text, 200), done: bool(r.done), ...(bool(r.endowed) ? { endowed: true } : {}) } : null; }
export function goal(r: any): Goal | null {
  if (!isObj(r)) return null; const id = idOf(r.id); if (!id || (r.type !== 'habit' && r.type !== 'milestone')) return null;
  const w = isObj(r.woop) ? r.woop : {}, base = { id, title: str(r.title, 120, 'Untitled'), identity: str(r.identity, 120), area: str(r.area, 40, 'Health'), created: date(r.created) ?? today(), woop: { wish: str(w.wish, 200), outcome: str(w.outcome, 200), obstacle: str(w.obstacle, 200), plan: str(w.plan, 200) }, ...(bool(r.archived) ? { archived: true } : {}), ...(typeof r.icon === 'string' && /^[a-z]{2,12}$/.test(r.icon) ? { icon: r.icon } : {}) };
  if (r.type === 'milestone') return { ...base, type: 'milestone', target: num(r.target, 0, 0, 1e12), unit: str(r.unit, 20), current: num(r.current, 0, -1e12, 1e12), deadline: date(r.deadline) ?? base.created, steps: arr(r.steps).map(step).filter((x): x is Step => !!x), log: arr(r.log).filter(isObj).map(l => ({ date: date(l.date) ?? base.created, value: num(l.value, 0, -1e12, 1e12) })) };
  const sc = isObj(r.schedule) ? r.schedule : {}, schedule = sc.kind === 'weekly' ? { kind: 'weekly' as const, times: int(sc.times, 3, 1, 7) } : sc.kind === 'days' && days(sc.days).length ? { kind: 'days' as const, days: days(sc.days) } : { kind: 'daily' as const };
  const h: Goal = { ...base, type: 'habit', schedule, anchor: str(r.anchor, 160), time: time(r.time) ?? null, tiny: str(r.tiny, 160, 'Just 2 minutes') };
  if (r.target != null && num(r.target, 0) > 0) { h.target = num(r.target, 0, 0, 1e9); h.unit = str(r.unit, 20); h.step = num(r.step, 1, 0.001, 1e9); } return h;
}
const block = (r: any): Block | null => { if (!isObj(r) || !idOf(r.id)) return null; const b: Block = { id: idOf(r.id)!, label: str(r.label, 60, 'Block'), kind: oneOf(r.kind, BLOCKS, 'other') as BlockKind, start: time(r.start) ?? '09:00', duration: int(r.duration, 60, 5, 1440), days: days(r.days) }; const d = date(r.date); if (d) b.date = d; else if (!b.days.length) b.days = [0, 1, 2, 3, 4, 5, 6]; return b; };
const session = (r: any): Session | null => (isObj(r) && idOf(r.id) && idOf(r.taskId) ? { id: idOf(r.id)!, taskId: idOf(r.taskId)!, start: num(r.start, 0, 0, 4e12), end: num(r.end, 0, 0, 4e12), minutes: int(r.minutes, 1, 0, 1440) } : null);
const energy = (r: any): Energy | null => (isObj(r) && date(r.date) ? { date: date(r.date)!, hour: int(r.hour, 12, 0, 23), level: int(r.level, 3, 1, 5) } : null);
const review = (r: any): Review | null => (isObj(r) && date(r.week) ? { week: date(r.week)!, win: str(r.win, 500), blocker: str(r.blocker, 500), tweak: str(r.tweak, 500), ...(r.next != null ? { next: str(r.next, 500) } : {}) } : null);
const mreview = (r: any): MonthReview | null => (isObj(r) && month(r.month) ? { month: month(r.month)!, win: str(r.win, 500), lesson: str(r.lesson, 500), focus: str(r.focus, 500) } : null);
const monthGoal = (r: any): MonthGoal | null => (isObj(r) && idOf(r.id) && month(r.month) ? { id: idOf(r.id)!, projectId: idOf(r.projectId) ?? '', month: month(r.month)!, title: str(r.title, 200) } : null);

const KEY = /^[\w.-]{1,64}\|\d{4}-\d{2}-\d{2}$/;
function rec<T>(v: unknown, f: (x: any) => T | undefined, keyOk: (k: string) => boolean = () => true): Record<string, T> {
  const out: Record<string, T> = {}; if (!isObj(v)) return out;
  for (const k of Object.keys(v)) { if (k === '__proto__' || !keyOk(k)) continue; const x = f(v[k]); if (x !== undefined) out[k] = x; }
  return out;
}
export function settings(r: any, d: Settings): Settings {
  const s = isObj(r) ? r : {}; const ds = time(s.dayStart) ?? d.dayStart, de = time(s.dayEnd) ?? d.dayEnd, ok = ds < de;
  const wd = days(s.workDays);
  return { name: str(s.name, 60), onboarded: bool(s.onboarded), showCompleted: bool(s.showCompleted, true), nudges: bool(s.nudges, true), dayStart: ok ? ds : d.dayStart, dayEnd: ok ? de : d.dayEnd, focusFactor: num(s.focusFactor, d.focusFactor, 0.3, 1), dailyBudget: int(s.dailyBudget, d.dailyBudget, 30, 1440), workDays: wd.length ? wd : d.workDays, ...(date(s.lastBackup) ? { lastBackup: date(s.lastBackup)! } : {}) };
}
export function active(r: any): ActiveSession | null { return isObj(r) && idOf(r.taskId) ? { taskId: idOf(r.taskId)!, start: num(r.start, Date.now(), 0, 4e12), target: int(r.target, 25, 1, 1440) } : null; }

/** Rebuild a whole state from untrusted data. Never throws. */
export function sanitizeState(raw: any, d: State): Omit<State, 'version'> {
  const r = isObj(raw) ? raw : {};
  return {
    goals: uniq(arr(r.goals).map(goal)), projects: uniq(arr(r.projects).map(project)), monthGoals: uniq(arr(r.monthGoals).map(monthGoal)), tasks: uniq(arr(r.tasks).map(task)), blocks: uniq(arr(r.blocks).map(block)), sessions: uniq(arr(r.sessions).map(session)),
    energy: arr(r.energy).map(energy).filter((x): x is Energy => !!x), reviews: arr(r.reviews).map(review).filter((x): x is Review => !!x), monthReviews: arr(r.monthReviews).map(mreview).filter((x): x is MonthReview => !!x),
    checkins: rec(r.checkins, c => (isObj(c) ? { tiny: bool(c.tiny), ...(c.value != null ? { value: num(c.value, 0, 0, 1e9) } : {}) } : undefined), k => KEY.test(k)),
    freezes: rec(r.freezes, v => (v ? (true as const) : undefined), k => KEY.test(k)), lapses: rec(r.lapses, v => (typeof v === 'string' ? str(v, 60) : undefined), k => KEY.test(k)), dismissed: rec(r.dismissed, v => (v ? (true as const) : undefined), k => /^[\w.:|-]{1,80}$/.test(k)),
    dayPlans: rec(r.dayPlans, v => (isObj(v) ? { top: arr(v.top).map(idOf).filter((x): x is string => !!x).slice(0, 3) } : undefined), k => !!date(k)),
    settings: settings(r.settings, d.settings), active: active(r.active),
  };
}
