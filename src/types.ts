export type Schedule =
  | { kind: 'daily' }
  | { kind: 'days'; days: number[] }      // 0=Sun..6=Sat
  | { kind: 'weekly'; times: number };    // N times any day, Mon-Sun week

export interface Woop { wish: string; outcome: string; obstacle: string; plan: string }
export interface Step { id: string; text: string; done: boolean; endowed?: boolean }

interface Base {
  id: string; title: string; identity: string; area: string; created: string;
  woop: Woop; archived?: boolean; icon?: string;
}
export interface Habit extends Base {
  type: 'habit'; schedule: Schedule; anchor: string; time: string | null; tiny: string;
  target?: number; unit?: string; step?: number;   // optional per-day amount, e.g. 3000 ml
}
export interface Milestone extends Base {
  type: 'milestone'; target: number; unit: string; current: number; deadline: string; steps: Step[];
  log: { date: string; value: number }[];
}
export type Goal = Habit | Milestone;

export interface Review { week: string; win: string; blocker: string; tweak: string; next?: string }

// ---------- projects, planning and scheduling ----------
export type Priority = 'must' | 'should' | 'could';
export type BlockKind = 'sleep' | 'meal' | 'exercise' | 'commute' | 'break' | 'focus' | 'other';
export interface Project {
  id: string; title: string; area: string; color: number; why: string; outcome: string;
  start: string; deadline: string; status: 'active' | 'paused' | 'done'; created: string;
  notes: string; blockers: { id: string; text: string; date: string; resolved?: boolean }[]; archived?: boolean;
}
export interface MonthGoal { id: string; projectId: string; month: string; title: string }
export interface Task {
  id: string; title: string; projectId?: string; goalId?: string; priority: Priority;
  estimate: number;               // minutes planned
  rank?: number;                  // your own position inside its Today group (set by dragging)
  from?: string;                  // start date: the task shows on Today from this day until it is done
  due?: string;                   // end date (finish by)
  dueMonth?: string;              // 'YYYY-MM' when only the end month is known
  date?: string;                  // day pinned for a time block
  start?: string; duration?: number;   // time block 'HH:MM' + minutes (on `date`)
  done: boolean; doneDate?: string; doneHour?: number; actual: number;   // actual minutes
  created: string; notes?: string; dropped?: boolean; rolled?: number;
}
export interface Block { id: string; label: string; kind: BlockKind; start: string; duration: number; days: number[]; date?: string }
export interface Session { id: string; taskId: string; start: number; end: number; minutes: number }
export interface ActiveSession { taskId: string; start: number; target: number }
export interface Energy { date: string; hour: number; level: number }
export interface MonthReview { month: string; win: string; lesson: string; focus: string }
export interface Settings {
  name: string; onboarded: boolean; showCompleted?: boolean; nudges?: boolean;
  dayStart: string; dayEnd: string; focusFactor: number; dailyBudget: number; workDays: number[]; lastBackup?: string;
}
export const DB_VERSION = 4;

export interface State {
  goals: Goal[];
  checkins: Record<string, { tiny: boolean; value?: number }>;   // `${goalId}|${date}`
  freezes: Record<string, true>;                  // `${goalId}|${date}`
  lapses: Record<string, string>;                 // `${goalId}|${date}` -> reason ('' = dismissed)
  reviews: Review[];
  dismissed: Record<string, true>;                // banners
  settings: Settings;
  projects: Project[]; monthGoals: MonthGoal[]; tasks: Task[]; blocks: Block[]; sessions: Session[];
  energy: Energy[]; dayPlans: Record<string, { top: string[] }>; monthReviews: MonthReview[];
  active: ActiveSession | null; version: number;
}
export const emptyState = (): State => ({
  goals: [], checkins: {}, freezes: {}, lapses: {}, reviews: [], dismissed: {},
  settings: { name: '', onboarded: false, showCompleted: true, nudges: true, dayStart: '06:00', dayEnd: '23:00', focusFactor: 0.7, dailyBudget: 360, workDays: [0, 1, 2, 3, 4, 5, 6] },
  projects: [], monthGoals: [], tasks: [], blocks: [], sessions: [], energy: [], dayPlans: {}, monthReviews: [],
  active: null, version: DB_VERSION,
});
/** Fill any missing keys (older saves, imports) so the app never meets undefined. */
export function normalize(raw: any): State {
  const e = emptyState(); const s: any = { ...e, ...(raw || {}) };
  s.settings = { ...e.settings, ...(raw?.settings || {}) };
  for (const k of Object.keys(e) as (keyof State)[]) {
    if (Array.isArray(e[k]) && !Array.isArray(s[k])) s[k] = [];
    if (!Array.isArray(e[k]) && typeof e[k] === 'object' && e[k] !== null && (typeof s[k] !== 'object' || s[k] === null)) s[k] = (e as any)[k];
  }
  if (!Array.isArray(s.settings.workDays) || !s.settings.workDays.length) s.settings.workDays = [0, 1, 2, 3, 4, 5, 6];
  // v3: tasks that hang off a monthly goal get that month as their 'complete by' month
  if ((raw?.version ?? 0) < 3) for (const t of s.tasks as any[]) if (!t.due && !t.dueMonth && t.goalId) { const g = s.monthGoals.find((x: any) => x.id === t.goalId); if (g) t.dueMonth = g.month; }
  // v4: every task gets a start date; the old auto-planner fields go away
  if ((raw?.version ?? 0) < 4) for (const t of s.tasks as any[]) {
    if (!t.from) {
      if (t.date) { t.from = t.date; if (!t.due && !t.dueMonth && !t.auto) t.due = t.date; }   // planned day becomes the start; date-only tasks stay one-day tasks
      else t.from = t.created;
    }
    if (t.date && !t.start) delete t.date;                                                      // `date` now only pins a time block
    if (t.due && t.from > t.due) t.from = t.due;
    delete t.auto; delete t.locked; delete t.overflow; delete t.weekOf;
  }
  s.version = DB_VERSION;
  return s as State;
}
