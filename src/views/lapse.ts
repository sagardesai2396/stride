import { addDays, fmtShort } from '../dates';
import { openLapses } from '../engine/streaks';
import { get } from '../store';
import { esc, now } from '../ui/core';
import { activeHabits } from './habits';

/** Gentle cards for habits missed in the last few days. */
export function openLapseCards(): string {
  const s = get(); let out = '';
  for (const h of activeHabits()) {
    const open = openLapses(s, h, now()); if (!open.length) continue;
    const d = open[0], label = d === addDays(now(), -1) ? 'yesterday' : fmtShort(d);
    out += `<div class="card" style="border-left:4px solid var(--warn)"><b>${esc(h.title)} slipped ${label}.</b><p class="muted">Completely normal. One miss barely dents a habit. The aim is to not miss twice.</p><div class="row" style="margin-top:8px"><button class="btn small" data-a="open-lapse" data-id="${h.id}" data-date="${d}">What got in the way?</button><button class="btn small ghost" data-a="lapse-skip" data-id="${h.id}" data-date="${d}">Move on</button></div></div>`;
  }
  return out;
}
