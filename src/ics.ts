import { addDays, parse } from './dates';
import { dayItems, fromMin, toMin } from './engine/schedule';
import type { Habit, State } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
const esc = (s: string) => s.replace(/[\\,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const stamp = (date: string, mins: number) => { const d = parse(date); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(Math.floor(mins / 60) % 24)}${pad(mins % 60)}00`; };
const wrap = (events: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stride//Goal Tracker//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].join('\r\n');
const alarm = (text: string, minsBefore: number) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(text)}`, `TRIGGER:-PT${minsBefore}M`, 'END:VALARM'];

interface Ev { uid: string; date: string; start: number; mins: number; title: string; desc?: string; rrule?: string; alarms?: number[] }
function vevent(e: Ev): string[] {
  const end = e.start + e.mins;
  return ['BEGIN:VEVENT', `UID:${e.uid}@stride.local`, `DTSTAMP:${stamp(e.date, e.start)}`, `DTSTART:${stamp(e.date, e.start)}`,
    `DTEND:${end >= 1440 ? stamp(addDays(e.date, 1), end - 1440) : stamp(e.date, end)}`,
    ...(e.rrule ? [`RRULE:${e.rrule}`] : []), `SUMMARY:${esc(e.title)}`, ...(e.desc ? [`DESCRIPTION:${esc(e.desc)}`] : []),
    ...(e.alarms ?? [0]).flatMap(a => alarm(e.title, a)), 'END:VEVENT'];
}

/** Recurring calendar event with an alert at the cue time for one habit. */
export function habitICS(h: Habit, today: string): string {
  const desc = `After ${h.anchor}, I will ${h.title}. Tiny version: ${h.tiny}. ${h.woop.obstacle ? `If ${h.woop.obstacle}, then ${h.woop.plan}.` : ''}`;
  const rrule = h.schedule.kind === 'days' ? `FREQ=WEEKLY;BYDAY=${h.schedule.days.map(x => BYDAY[x]).join(',')}` : 'FREQ=DAILY';
  return wrap(vevent({ uid: h.id, date: today, start: toMin(h.time || '08:00'), mins: 15, title: h.title, desc, rrule, alarms: [0] }));
}

/** The day's timed tasks, habits and routine blocks as calendar events with alerts (10 min before and at start). */
export function dayICS(s: State, date: string): { text: string; count: number } {
  const evs: string[] = []; let count = 0;
  for (const i of dayItems(s, date)) {
    if (i.carry || (i.kind === 'routine' && i.block?.kind === 'sleep')) continue;
    const mins = i.end - i.start; if (mins <= 0) continue;
    const label = i.kind === 'task' && i.task?.projectId ? `${i.title} (${s.projects.find(p => p.id === i.task!.projectId)?.title ?? ''})` : i.title;
    evs.push(...vevent({ uid: `${i.key.replace(/\|/g, '-')}-${date}`, date, start: i.start, mins, title: label, desc: i.task?.notes, alarms: i.kind === 'task' ? [10, 0] : [0] }));
    count++;
  }
  return { text: wrap(evs), count };
}
/** A whole week of timed tasks as events. */
export function weekICS(s: State, weekStartKey: string): { text: string; count: number } {
  const parts: string[] = []; let count = 0;
  for (let i = 0; i < 7; i++) {
    const d = dayICS(s, addDays(weekStartKey, i)); count += d.count;
    parts.push(...d.text.split('\r\n').filter(l => !['BEGIN:VCALENDAR', 'END:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stride//Goal Tracker//EN', 'CALSCALE:GREGORIAN'].includes(l)));
  }
  return { text: wrap(parts), count };
}
export function download(name: string, mime: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const isStandalone = () => { try { return matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; } };
const isTouch = () => (navigator.maxTouchPoints ?? 0) > 0;
export type SaveResult = 'shared' | 'downloaded' | 'cancelled';
/**
 * Save a text file. On phones (and in an installed Home Screen app, where a hidden download link is often ignored) the share sheet
 * is used so the file can go to Files, Calendar, WhatsApp, Drive. Falls back to a normal download everywhere else.
 */
export async function saveFile(name: string, mime: string, text: string): Promise<SaveResult> {
  try {
    const file = new File([text], name, { type: mime });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if ((isStandalone() || isTouch()) && typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: name }); return 'shared'; }
      catch (e: any) { if (e && e.name === 'AbortError') return 'cancelled'; /* otherwise fall through to download */ }
    }
  } catch { /* File constructor unsupported: use download */ }
  download(name, mime, text); return 'downloaded';
}
export { fromMin };
