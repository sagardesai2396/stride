import { addDays, addMonths, dow, isValidYMD, keyOf, MONTH_NAMES, monthEnd, monthOf, monthStart, parse } from '../dates';
import type { Priority } from '../types';

export interface Parsed { title: string; from?: string; due?: string; dueMonth?: string; priority: Priority; hadDate: boolean; hadStart: boolean; hadPriority: boolean; error?: string }

const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const monIdx = (w: string) => MONTH_NAMES.indexOf(w.slice(0, 3).toLowerCase());
const PRIO_WORDS: Record<string, Priority> = { high: 'must', h: 'must', urgent: 'must', important: 'must', must: 'must', p1: 'must', medium: 'should', med: 'should', m: 'should', normal: 'should', should: 'should', p2: 'should', low: 'could', l: 'could', could: 'could', p3: 'could' };

type DateRes = { due?: string; dueMonth?: string } | null;

/** Year for a day/month typed without a year: this year, or next year if that day has already passed. */
function inferDate(d: number, m: number, y: number | undefined, today: string): string | null {
  const ty = Number(today.slice(0, 4));
  if (y !== undefined) { if (y < 100) y += 2000; return isValidYMD(y, m, d) ? keyOf(new Date(y, m - 1, d, 12)) : null; }
  for (let yy = ty; yy <= ty + 8; yy++) { // up to 8 years ahead so 29 Feb finds the next leap year
    if (!isValidYMD(yy, m, d)) continue;
    const k = keyOf(new Date(yy, m - 1, d, 12));
    if (k >= today) return k;
  }
  return null;
}
function inferMonth(m: number, y: number | undefined, today: string): string {
  const ty = Number(today.slice(0, 4)), tm = Number(today.slice(5, 7));
  const yy = y !== undefined ? (y < 100 ? y + 2000 : y) : m >= tm ? ty : ty + 1;
  return `${yy}-${String(m).padStart(2, '0')}`;
}

/** Understand a date phrase. Day-first for numeric dates (15/12 = 15 December). Returns null if it is not a date. */
export function parseDatePhrase(raw: string, today: string): DateRes {
  const t = raw.trim().toLowerCase().replace(/^(?:by|before|until|till|due(?:\s+on)?|on|in|at)\s+/, '').replace(/[.,]$/, '').trim(); let m: RegExpMatchArray | null;
  if (!t) return null;
  if (t === 'today') return { due: today };
  if (t === 'tomorrow' || t === 'tmrw') return { due: addDays(today, 1) };
  if (/^(?:end of (?:the )?month|month end|eom)$/.test(t)) return { due: monthEnd(today) };
  if (/^(?:this week|end of (?:the )?week)$/.test(t)) return { due: addDays(today, 7 - ((dow(today) + 6) % 7) - 1) };
  if (t === 'next week') return { due: addDays(today, 7 - ((dow(today) + 6) % 7) + 6) };
  if (t === 'next month') return { dueMonth: monthOf(addMonths(monthStart(today), 1)) };
  if (t === 'this month') return { dueMonth: monthOf(today) };
  if ((m = t.match(/^(?:next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)$/))) {
    const target = WD.indexOf(m[1].slice(0, 3)); let n = (target - dow(today) + 7) % 7; if (n === 0) n = 7; return { due: addDays(today, n) };
  }
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { const k = isValidYMD(+m[1], +m[2], +m[3]) ? keyOf(new Date(+m[1], +m[2] - 1, +m[3], 12)) : null; return k ? { due: k } : null; }
  if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/))) { const k = inferDate(+m[1], +m[2], m[3] ? +m[3] : undefined, today); return k ? { due: k } : null; }
  if ((m = t.match(new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}(?:,?\\s+(\\d{4}))?$`)))) { const k = inferDate(+m[1], monIdx(m[2]) + 1, m[3] ? +m[3] : undefined, today); return k ? { due: k } : null; }
  if ((m = t.match(new RegExp(`^${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?$`)))) { const k = inferDate(+m[2], monIdx(m[1]) + 1, m[3] ? +m[3] : undefined, today); return k ? { due: k } : null; }
  if ((m = t.match(new RegExp(`^${MON}(?:\\s+(\\d{4}))?$`)))) return { dueMonth: inferMonth(monIdx(m[1]) + 1, m[2] ? +m[2] : undefined, today) };
  return null;
}
export function parsePriorityWord(raw: string): Priority | null {
  const t = raw.trim().toLowerCase().replace(/^[(!#]+|[)]+$/g, '').replace(/\s*priority$/, '').trim();
  if (/^!{3}$|^!{2,}$/.test(raw.trim())) return raw.trim().length >= 3 ? 'must' : 'should';
  if (/^!$/.test(raw.trim())) return 'could';
  return PRIO_WORDS[t] ?? null;
}

const MONNC = MON.replace(/^\(/, '(?:');
const D = `(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONNC}(?:,?\\s+\\d{4})?|${MONNC}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|${MONNC}(?:\\s+\\d{4})?|today|tomorrow|tmrw|end of (?:the )?month|month end|eom|this week|next week|next month|this month|(?:next\\s+)?(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*)`;
const CONNECT = '(?:to|until|till|by|->|→|–|—|-)';
const RANGE = new RegExp(`\\s+(?:from\\s+)?(${D})\\s*${CONNECT}\\s*(${D})$`, 'i');
const DAYS_RANGE_A = new RegExp(`\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|—|to|until|till)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}(?:,?\\s+(\\d{4}))?$`, 'i');   // 10-15 Dec
const DAYS_RANGE_B = new RegExp(`\\s+${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|—|to|until|till)\\s*(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?$`, 'i');   // Dec 10-15
const FROM_ONLY = new RegExp(`\\s+(?:from|starting|starts?|begin(?:ning)?)\\s+(${D})$`, 'i');
const END_TAILS: RegExp[] = [
  /\s+((?:by|before|until|due(?:\s+on)?|on)\s+.+)$/i,
  new RegExp(`\\s+(\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}(?:,?\\s+\\d{4})?)$`, 'i'),
  new RegExp(`\\s+(${MON}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?)$`, 'i'),
  /\s+(\d{4}-\d{1,2}-\d{1,2})$/, /\s+(\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)$/,
  /\s+(today|tomorrow|tmrw|end of (?:the )?month|month end|eom|this week|next week|next month|this month)$/i,
];
const startOf = (r: NonNullable<DateRes>) => r.due ?? (r.dueMonth ? monthStart(r.dueMonth + '-01') : undefined);

/** Parse one typed line: "Design logo - 10 Dec to 15 Dec - high", "Launch site, Jan", "Call suppliers 20/12 !low", "Write copy 10-15 Dec". */
export function parseLine(line: string, today: string): Parsed | null {
  let s = line.trim().replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '').trim();
  if (!s) return null;
  let priority: Priority = 'should', hadPriority = false, hadDate = false, hadStart = false; let from: string | undefined, due: string | undefined, dueMonth: string | undefined;
  const takePriority = (p: Priority) => { if (!hadPriority) { priority = p; hadPriority = true; return true; } return false; };
  const takeEnd = (d: NonNullable<DateRes>) => { if (!hadDate) { due = d.due; dueMonth = d.dueMonth; hadDate = true; return true; } return false; };
  const takeStart = (d: NonNullable<DateRes>) => { const k = startOf(d); if (!hadStart && k) { from = k; hadStart = true; return true; } return false; };

  // 1) explicit markers: (high), !high, #high, !!!
  s = s.replace(/\s*[(\[]\s*(high|medium|med|low|urgent|important|must|should|could|p[123])\s*(?:priority)?\s*[)\]]\s*/gi, (_, w) => { takePriority(PRIO_WORDS[w.toLowerCase()]); return ' '; });
  s = s.replace(/(?:^|\s)[!#](high|medium|med|low|urgent|important|must|should|could|p[123])\b/gi, (_, w) => { takePriority(PRIO_WORDS[w.toLowerCase()]); return ' '; });
  s = s.replace(/(?:^|\s)(!{1,3})(?=\s|$)/g, (_, b) => { takePriority(b.length >= 3 ? 'must' : b.length === 2 ? 'should' : 'could'); return ' '; });

  // 2) separated segments: title - start - end - priority
  const parts = s.split(/\s+[-–—|]\s+|\s*[|;]\s*|,\s+/).map(x => x.trim()).filter(Boolean);
  const keep: string[] = []; let firstSeg: NonNullable<DateRes> | null = null;
  parts.forEach((seg, i) => {
    if (i === 0) { keep.push(seg); return; }
    const pw = PRIO_WORDS[seg.toLowerCase().replace(/\s*priority$/, '')];
    if (pw && takePriority(pw)) return;
    const rm = seg.match(new RegExp(`^(${D})\\s*${CONNECT}\\s*(${D})$`, 'i'));                      // "10 Dec to 15 Dec" inside one segment
    if (rm && !hadDate) { const a = parseDatePhrase(rm[1], today), b = parseDatePhrase(rm[2], today); if (a && b && startOf(a)) { takeStart(a); takeEnd(b); return; } }
    const d = parseDatePhrase(seg, today);
    if (d && !hadDate && takeEnd(d)) { firstSeg = d; return; }
    if (d && hadDate && !hadStart && firstSeg && firstSeg.due && d.due) { from = firstSeg.due; hadStart = true; due = d.due; dueMonth = undefined; return; }   // two dates in a row: start, then end
    keep.push(seg);
  });
  let title = keep.join(' - ');
  // "Draft 10/12 - 15/12": the first date stayed on the title, the second became the end, so the first is the start
  if (hadDate && !hadStart && due) for (const re of END_TAILS.slice(1)) { const mm = title.match(re); if (!mm) continue; const d = parseDatePhrase(mm[1], today); if (d && d.due && d.due <= due && takeStart(d)) { title = title.slice(0, mm.index).trim(); break; } }

  // 3) a range, start, date or priority at the very end of the text, in any order
  for (let round = 0; round < 4; round++) {
    let changed = false, m: RegExpMatchArray | null;
    if (!hadDate && !hadStart) {
      if ((m = title.match(DAYS_RANGE_A))) { const y = m[4] ? +m[4] : undefined, mo = monIdx(m[3]) + 1, a = inferDate(+m[1], mo, y, today), b = inferDate(+m[2], mo, y, today); if (a && b && a <= b) { from = a; due = b; hadStart = hadDate = true; title = title.slice(0, m.index).trim(); changed = true; } }
      else if ((m = title.match(DAYS_RANGE_B))) { const y = m[4] ? +m[4] : undefined, mo = monIdx(m[1]) + 1, a = inferDate(+m[2], mo, y, today), b = inferDate(+m[3], mo, y, today); if (a && b && a <= b) { from = a; due = b; hadStart = hadDate = true; title = title.slice(0, m.index).trim(); changed = true; } }
      if (!changed && (m = title.match(RANGE))) { const a = parseDatePhrase(m[1], today), b = parseDatePhrase(m[2], today); if (a && b && startOf(a) && takeStart(a)) { takeEnd(b); title = title.slice(0, m.index).trim(); changed = true; } }
    }
    if (!changed && !hadStart && (m = title.match(FROM_ONLY))) { const a = parseDatePhrase(m[1], today); if (a && takeStart(a)) { title = title.slice(0, m.index).trim(); changed = true; } }
    if (!changed && !hadDate) for (const re of END_TAILS) { const mm = title.match(re); if (!mm) continue; const d = parseDatePhrase(mm[1], today); if (d && takeEnd(d)) { title = title.slice(0, mm.index).trim(); changed = true; break; } }
    if (!hadPriority) { const pm = title.match(/\s+(high|medium|low|urgent)(?:\s+priority)?$/i); if (pm && title.length > pm[0].length) { takePriority(PRIO_WORDS[pm[1].toLowerCase()]); title = title.slice(0, pm.index).trim(); changed = true; } }
    if (!changed) break;
  }

  title = title.replace(/\s{2,}/g, ' ').replace(/[\s,;:–—-]+$/, '').trim();
  if (!title) return null;
  const end = due ?? (dueMonth ? monthEnd(dueMonth + '-01') : undefined);
  const error = from && end && from > end ? 'Start is after the finish date' : undefined;
  return { title, from, due, dueMonth, priority, hadDate, hadStart, hadPriority, error };
}
export function parseList(text: string, today: string): { raw: string; item: Parsed | null }[] {
  return text.split(/\r?\n/).map(r => r.trim()).filter(Boolean).map(raw => ({ raw, item: parseLine(raw, today) }));
}
export const PRIORITY_LABEL: Record<Priority, string> = { must: 'High', should: 'Medium', could: 'Low' };
export { parse };
