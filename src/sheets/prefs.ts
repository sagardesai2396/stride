import { SCIENCE } from '../science';
import { saveFile } from '../ics';
import { get, mutate, replace } from '../store';
import { emptyState } from '../types';
import { activeProjects, closeSheet, esc, icon, input, now, pushSheet, reg, regChange, render, sheetFrame, toast, toggle, ui } from '../ui/core';
import { diffDays, DOW_NAMES, keyOf } from '../dates';

const pref = (k: 'showCompleted' | 'nudges') => get().settings[k] !== false;
export const backupAge = (): number | null => { const b = get().settings.lastBackup; return b ? diffDays(now(), b) : null; };

function prefsSheet(): string {
  const s = get(), arch = s.goals.filter(g => g.archived), archP = s.projects.filter(p => p.archived), age = backupAge();
  return sheetFrame('Preferences', `
  <div class="group">
    <div class="grow-row"><span>Your name</span><input aria-label="Your name" data-change="pref-name" value="${esc(s.settings.name)}" placeholder="Optional" autocomplete="given-name" style="width:160px;text-align:right"/></div>
    <div class="grow-row"><span>Day starts</span><input aria-label="Day starts" type="time" data-change="pref-dayStart" value="${esc(s.settings.dayStart)}" style="width:160px"/></div>
    <div class="grow-row"><span>Day ends</span><input aria-label="Day ends" type="time" data-change="pref-dayEnd" value="${esc(s.settings.dayEnd)}" style="width:160px"/></div>
    <div class="grow-row col"><span>Work days <small class="muted">(when Stride plans work)</small></span><div class="chips" style="margin:0">${DOW_NAMES.map((n, i) => `<button type="button" class="chip ${s.settings.workDays.includes(i) ? 'on' : ''}" data-a="pref-wd" data-v="${i}">${n}</button>`).join('')}</div></div>
    <div class="grow-row col"><span>Planned work per day <small class="muted">(weekly capacity)</small></span><div class="seg">${[180, 240, 360, 480].map(m => `<button type="button" class="${s.settings.dailyBudget === m ? 'on' : ''}" data-a="pref-budget" data-v="${m}">${m / 60}h</button>`).join('')}</div></div>
  </div>
  <div class="group"><button class="grow-row tap" data-a="open-routine"><span class="row" style="gap:12px">${icon('moon', 20)}<span><b style="font-weight:600">Daily routine</b><br><small class="muted">Sleep, meals, deep-work windows</small></span></span><span class="muted">${icon('chev', 18)}</span></button></div>
  <div class="group">
    <div class="grow-row"><span>Show completed habits</span>${toggle(pref('showCompleted'), 'data-a="pref" data-pref="showCompleted"', 'Show completed habits')}</div>
    <div class="grow-row"><span>Gentle nudges <small class="muted"><br>Fresh start, review and plan prompts</small></span>${toggle(pref('nudges'), 'data-a="pref" data-pref="nudges"', 'Gentle nudges')}</div>
  </div>
  <div class="group"><button class="grow-row tap" data-a="open-science"><span>The science behind Stride</span><span class="muted">${icon('chev', 18)}</span></button></div>
  ${arch.length || archP.length ? `<p class="sect">Archived</p><div class="group">${archP.map(p => `<div class="grow-row"><span>${esc(p.title)} <small class="muted">project</small></span><button class="link" data-a="unarchive-project" data-id="${p.id}">Restore</button></div>`).join('')}${arch.map(g => `<div class="grow-row"><span>${esc(g.title)}</span><button class="link" data-a="unarchive" data-id="${g.id}">Restore</button></div>`).join('')}</div>` : ''}
  <p class="sect">Your data</p>
  <p class="muted small">Everything stays on this iPhone. No account, no tracking. ${age == null ? 'You have not made a backup yet.' : age === 0 ? 'Last backup: today.' : `Last backup: ${age} day${age > 1 ? 's' : ''} ago.`} Back up often: deleting the app or clearing Safari data erases it.</p>
  <button class="btn block" data-a="export">Export backup (JSON)</button>
  <label class="btn ghost block filebtn">Import backup<input type="file" accept="application/json" data-a="import" hidden/></label>
  <button class="btn danger block" data-a="reset">Erase everything</button>
  <p class="muted center small">Stride · works offline · add to Home Screen for the full-screen app</p>`, '', { short: true });
}
function scienceSheet(): string {
  return sheetFrame('The science', `<p class="muted">Stride is built on published research and practitioner methods. Where the evidence is practitioner experience rather than controlled trials, it says so.</p>${SCIENCE.map(x => `<div class="card"><b>${x.title}</b><span class="muted small"> · ${x.who}</span><p>${x.what}</p><p class="how">In Stride: ${x.how}</p></div>`).join('')}`);
}
export const prefSheets = { prefs: prefsSheet, science: scienceSheet };

/** Save a backup file (share sheet on phones). Counts as backed up only once the file really went somewhere. */
export async function exportBackup(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const r = await saveFile(`stride-backup-${keyOf(new Date())}.json`, 'application/json', JSON.stringify(get(), null, 2));
  if (r !== 'cancelled') mutate(s => { s.settings.lastBackup = now(); });
  return r;
}
reg({
  'open-prefs': () => { ui.sheet = { kind: 'prefs' }; ui.sheetStack = []; render(); },
  'open-science': () => pushSheet({ kind: 'science' }),
  'pref': el => { const key = el.dataset.pref as 'showCompleted' | 'nudges'; mutate(x => { x.settings[key] = x.settings[key] === false; }); },
  'pref-wd': el => { const n = Number(el.dataset.v), cur = get().settings.workDays; const next = cur.includes(n) ? cur.filter(x => x !== n) : [...cur, n].sort(); if (!next.length) return toast('Keep at least one work day'); mutate(x => { x.settings.workDays = next; }); },
  'pref-budget': el => { mutate(x => { x.settings.dailyBudget = Number(el.dataset.v); }); },
  'unarchive-project': el => { mutate(s => { s.projects.find(p => p.id === el.dataset.id)!.archived = false; }); },
  'export': async () => { const r = await exportBackup(); toast(r === 'cancelled' ? 'Backup cancelled' : r === 'shared' ? 'Backup ready. Save it to Files or Drive.' : 'Backup saved to your Downloads'); },
  'reset': () => { if (confirm('Erase all goals, projects, tasks and history on this device? This cannot be undone.')) { replace(emptyState()); closeSheet(); } },
});
regChange({
  'pref-name': el => { mutate(x => { x.settings.name = el.value.trim(); }); },
  'pref-dayStart': el => { if (el.value && el.value < get().settings.dayEnd) mutate(x => { x.settings.dayStart = el.value; }); else { toast('Day must start before it ends'); render(); } },
  'pref-dayEnd': el => { if (el.value && el.value > get().settings.dayStart) mutate(x => { x.settings.dayEnd = el.value; }); else { toast('Day must end after it starts'); render(); } },
});
export { activeProjects, input };
