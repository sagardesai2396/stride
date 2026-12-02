import { weekStart } from '../dates';
import type { State } from '../types';
import { bestHours } from './analytics';
import { insightLine, topBlocker } from './insights';
import { estimateRatio, weekCapacity } from './planning';
import { health } from './projects';
import { fmtClock, fmtDur } from './schedule';

/** One plain-language, actionable observation drawn from planning, time tracking, projects and habits. */
export function coachLine(s: State, today: string): string {
  const live = s.projects.filter(p => !p.archived && p.status === 'active');
  const behind = live.map(p => ({ p, h: health(s, p, today) })).find(x => x.h.status === 'behind');
  if (behind) return `${behind.p.title} is behind. Pick one task today that moves it forward and put it in your top 3.`;
  const cap = weekCapacity(s, weekStart(today), today);
  if (cap.overloaded) return `This week is overloaded by ${fmtDur(cap.planned - cap.available)}. Move or cut something now, because overloaded plans fail quietly.`;
  const er = estimateRatio(s);
  if (er && er.ratio > 1.2) return `Your tasks take ${er.ratio}× longer than you plan. Add ${Math.round((er.ratio - 1) * 100)}% to new estimates.`;
  const bh = bestHours(s);
  if (bh.hour >= 0) return `You do your best work around ${fmtClock(bh.hour * 60)}. Protect that time for your hardest task.`;
  const risk = live.map(p => ({ p, h: health(s, p, today) })).find(x => x.h.status === 'at_risk');
  if (risk) return `${risk.p.title} is at risk. A short focus session on it today would help.`;
  const b = topBlocker(s);
  if (b) return `"${b}" is your most common reason for a miss. Plan for it in your if-then.`;
  return '';
}
export function coach(s: State, today: string): string {
  return coachLine(s, today) || (s.goals.some(g => g.type === 'habit') ? insightLine(s, today) : 'Plan tomorrow tonight and pick a top 3. It is the simplest habit that raises output.');
}
