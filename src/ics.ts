import type { Habit } from './types';
import { parse } from './dates';

const pad = (n: number) => String(n).padStart(2, '0');
const esc = (s: string) => s.replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Recurring calendar event with an alert at the cue time. iOS Calendar delivers this even when the app is closed. */
export function habitICS(h: Habit, today: string): string {
  const [hh, mm] = (h.time || '08:00').split(':').map(Number);
  const d = parse(today);
  const dt = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(hh)}${pad(mm)}00`;
  const rule = h.schedule.kind === 'days' ? `FREQ=WEEKLY;BYDAY=${h.schedule.days.map(x => BYDAY[x]).join(',')}` : 'FREQ=DAILY';
  const desc = `After ${h.anchor}, I will ${h.title}. Tiny version: ${h.tiny}. ${h.woop.obstacle ? `If ${h.woop.obstacle}, then ${h.woop.plan}.` : ''}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stride//Goal Tracker//EN', 'BEGIN:VEVENT',
    `UID:${h.id}@stride.local`, `DTSTAMP:${dt}`, `DTSTART:${dt}`, 'DURATION:PT15M', `RRULE:${rule}`,
    `SUMMARY:${esc(h.title)}`, `DESCRIPTION:${esc(desc)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(h.title)}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
export function download(name: string, mime: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
