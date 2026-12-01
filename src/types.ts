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

export interface Review { week: string; win: string; blocker: string; tweak: string }
export interface State {
  goals: Goal[];
  checkins: Record<string, { tiny: boolean; value?: number }>;   // `${goalId}|${date}`
  freezes: Record<string, true>;                  // `${goalId}|${date}`
  lapses: Record<string, string>;                 // `${goalId}|${date}` -> reason ('' = dismissed)
  reviews: Review[];
  dismissed: Record<string, true>;                // banners
  settings: { name: string; onboarded: boolean; showCompleted?: boolean; nudges?: boolean };
}
export const emptyState = (): State => ({
  goals: [], checkins: {}, freezes: {}, lapses: {}, reviews: [], dismissed: {},
  settings: { name: '', onboarded: false, showCompleted: true, nudges: true },
});
