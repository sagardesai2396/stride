import { addDays, addMonths, fmtDay, fmtMonth, monthEnd, monthOf, monthsBetween, fmtShort } from '../dates';
import { addWork, newTask } from '../actions';
import { health, projectProgress, projectTasks } from '../engine/projects';
import { taskEnd } from '../engine/window';
import { parseLine, parseList, PRIORITY_LABEL } from '../engine/parse';
import { get, mutate, uid } from '../store';
import type { Priority, Project } from '../types';
import { AREAS, CAP, moreBtn, badge, bar, chip, closeSheet, collect, esc, icon, input, nextColor, now, pct, popSheet, projColor, pushSheet, reg, regChange, render, ring, sheetFrame, textarea, toast, ui } from '../ui/core';
import { phaseMonths, TEMPLATES } from '../templates';
import { rangeChip, rangePicker, monthGroups, monthHeader, workRow } from '../ui/work';

interface PD { template: string; title: string; area: string; color: number; why: string; outcome: string; deadline: string; more: boolean }
export const projectDraft = (): PD => ({ template: 'blank', title: '', area: 'Business', color: nextColor(), why: '', outcome: '', deadline: addDays(now(), 90), more: false });
const wlDraft = () => ({ title: '', from: '', due: '', dueMonth: '', priority: 'should' as Priority, pick: false, details: false });
export const openProject = (id: string) => { ui.sheet = { kind: 'pdetail', id, d: wlDraft() }; ui.sheetStack = []; ui.refocus = '#wl-title'; render(); };

// ---------- new / edit project ----------
function projectSheet(sh: { id?: string; d: PD }): string {
  const d = sh.d, edit = !!sh.id, more = d.more || edit;
  const body = `
  <label class="field">Project name${input('title', d.title, 'e.g. Launch my online store', 'maxlength="80" enterkeyhint="done"')}</label>
  <label class="field">Final deadline<input type="date" data-field="deadline" value="${esc(d.deadline)}" min="${edit ? '' : now()}"/></label>
  ${edit ? '' : `<p class="hint" style="margin-top:10px">Next you will write the work to be done, each with a date. Stride then builds your month, week and daily to-do.</p>`}
  ${edit ? '' : `<button type="button" class="link" data-a="p-more">${d.more ? 'Hide options' : 'More options (template, why, colour)'}</button>`}
  ${more ? `${edit ? '' : `<p class="field">Start from a template</p><div class="templates">${TEMPLATES.map(t => `<button type="button" class="tpl ${d.template === t.id ? 'on' : ''}" data-a="p-tpl" data-v="${t.id}"><b>${t.name}</b><span>${t.blurb}</span></button>`).join('')}</div>`}
  <p class="field">Life area</p><div class="chips">${AREAS.map(a => chip(a, d.area === a, `data-a="p-area" data-v="${a}"`)).join('')}</div>
  <label class="field">What does success look like?${textarea('outcome', d.outcome, 'e.g. 10 paying customers and $2,000 monthly revenue')}</label>
  <label class="field">Why does this matter to you?${textarea('why', d.why, 'The reason you will remember on hard days')}</label>
  <p class="field">Colour</p><div class="colors">${Array.from({ length: 8 }, (_, i) => `<button type="button" class="cdot ${d.color === i ? 'on' : ''}" style="--c:${projColor(i)}" data-a="p-color" data-v="${i}" aria-label="Colour ${i + 1}"></button>`).join('')}</div>` : ''}`;
  return sheetFrame(edit ? 'Edit project' : 'New project', body, `<button class="btn" data-a="p-save">${edit ? 'Save' : 'Create project'}</button>`, { right: '<button class="link" data-a="close">Cancel</button>' });
}
function createProject(d: PD): string | null {
  if (!d.title.trim()) return 'Give the project a name';
  if (!d.deadline || d.deadline <= now()) return 'Pick a deadline in the future';
  const tpl = TEMPLATES.find(t => t.id === d.template) ?? TEMPLATES[TEMPLATES.length - 1];
  const p: Project = { id: uid(), title: d.title.trim(), area: d.area, color: d.color, why: d.why.trim(), outcome: d.outcome.trim(), start: now(), deadline: d.deadline, status: 'active', created: now(), notes: '', blockers: [] };
  const months = monthsBetween(now(), d.deadline) + 1;
  const phases = phaseMonths(tpl.phases, months).map(ph => newTask({ title: ph.title, projectId: p.id, priority: 'should', estimate: 180, from: ph.index === 0 ? now() : monthOf(addMonths(now(), ph.index)) + '-01', dueMonth: monthOf(addMonths(now(), ph.index)) }));
  const starters = tpl.starters.map(st => newTask({ title: st.title, projectId: p.id, priority: st.priority ?? 'should', estimate: st.estimate, from: now(), due: addDays(now(), 3) }));
  // endowed progress: creating the project is already one finished step
  const first = newTask({ title: 'Create the project and set the deadline', projectId: p.id, estimate: 15, done: true, doneDate: now(), doneHour: new Date().getHours(), actual: 10, priority: 'must' });
  const seed = [...phases, ...starters];
  mutate(s => { s.projects.push(p); s.tasks.push(...(seed.length ? [first, ...seed] : [])); });   // a blank project starts empty, so it never shows as already complete
  openProject(p.id); toast('Project created. Now write the work to be done.');
  return null;
}

// ---------- project screen: add bar + work list ----------
function addBar(p: Project, d: any): string {
  return `<div class="card addbar">
    <label class="sr" for="wl-title">What needs to be done?</label>
    <input id="wl-title" data-field="title" value="${esc(d.title)}" placeholder="What needs to be done?" maxlength="120" enterkeyhint="done" autocomplete="off"/>
    <div class="row wrap" style="margin-top:10px;gap:8px">
      <button type="button" class="chip on" data-a="wl-datepick" aria-expanded="${d.pick}">${icon('calendar', 14)} ${esc(rangeChip(d, p))}</button>
      <div class="seg prio" role="group" aria-label="Priority">${(['must', 'should', 'could'] as Priority[]).map(x => `<button type="button" class="${d.priority === x ? 'on ' + x : ''}" data-a="wl-prio" data-v="${x}">${PRIORITY_LABEL[x]}</button>`).join('')}</div>
      <button type="button" class="btn small" data-a="wl-add" style="margin-left:auto">${icon('plus', 16)} Add</button>
    </div>
    ${d.pick ? `<div class="pick">${rangePicker(d, p)}</div>` : ''}
    <p class="hint" style="margin-top:8px">Tip: type it all at once, like <i>Design logo 10 Dec to 15 Dec high</i>.</p>
  </div>`;
}
function detailSheet(sh: { id: string; d: any }): string {
  const s = get(), p = s.projects.find(x => x.id === sh.id); if (!p) return sheetFrame('Project', '<p class="muted">Not found.</p>');
  const d = sh.d, h = health(s, p, now()), c = projColor(p.color), all = projectTasks(s, p.id);
  const tone = h.status === 'on_track' || h.status === 'complete' ? 'ok' : h.status === 'at_risk' ? 'warn' : h.status === 'behind' ? 'bad' : undefined;
  const open = all.filter(t => !t.done), late = open.filter(t => taskEnd(s, t) < now());
  const groups = monthGroups(s, all);
  const parts = [['Pace', h.parts.pace, 'Progress vs time used'], ['Consistency', h.parts.consistency, 'Weeks with finished work'], ['Deadlines kept', h.parts.accuracy, 'Work finished by its date'], ['Momentum', h.parts.momentum, 'Last 7 days vs before']] as const;
  const details = d.details ? `
    ${p.outcome || p.why ? `<div class="card">${p.outcome ? `<div class="eyebrow">Success means</div><p>${esc(p.outcome)}</p>` : ''}${p.why ? `<div class="eyebrow" style="margin-top:8px">Why it matters</div><p>${esc(p.why)}</p>` : ''}</div>` : ''}
    <div class="card"><b>Success score breakdown</b>${parts.map(([n, v, t]) => `<div class="part" title="${t}"><span>${n}</span>${bar(v / 100, { color: c })}<b>${v}</b></div>`).join('')}
      <p class="hint" style="margin-top:8px">Score = 40% pace + 25% consistency + 20% deadlines kept + 15% momentum. Not enough data counts as neutral (70). On track 75+, at risk 50–74, behind below 50.</p></div>
    <p class="sect">Blockers</p><div class="card">${p.blockers.map(b => `<div class="task ${b.resolved ? 'done' : ''}"><button class="tbtn" data-a="b-toggle" data-id="${p.id}" data-bid="${b.id}" aria-label="Toggle resolved"><span class="check ${b.resolved ? 'on' : ''}">${b.resolved ? icon('check', 15) : ''}</span></button><div class="tmain"><div class="ttl">${esc(b.text)}</div><div class="meta">${fmtDay(b.date)}</div></div></div>`).join('') || '<p class="muted small">Anything stopping progress? Writing it down is the first step to removing it.</p>'}
      <div class="row" style="margin-top:8px"><input id="blk-in" placeholder="What is blocking you?" maxlength="120"/><button class="btn small" data-a="b-add" data-id="${p.id}">Add</button></div></div>
    <p class="sect">Notes</p><textarea data-change="p-notes" data-id="${p.id}" placeholder="Decisions, links, ideas">${esc(p.notes)}</textarea>
    <div class="row wrap" style="margin-top:14px"><button class="btn ghost small" data-a="p-edit" data-id="${p.id}">Edit project</button><button class="btn ghost small" data-a="p-status" data-id="${p.id}" data-v="${p.status === 'paused' ? 'active' : 'paused'}">${p.status === 'paused' ? 'Resume' : 'Pause'}</button><button class="btn ghost small" data-a="p-status" data-id="${p.id}" data-v="${p.status === 'done' ? 'active' : 'done'}">${p.status === 'done' ? 'Reopen' : 'Mark complete'}</button><button class="btn danger small" data-a="p-archive" data-id="${p.id}">Archive</button></div>` : '';
  const body = `
  <div class="card"><div class="row gap">${ring(h.progress, 64, 8, `<b>${Math.round(h.progress * 100)}%</b>`, c)}<div class="grow">${badge(h.status, h.label)}<p class="sub" style="margin-top:6px">${h.tasksDone} of ${h.tasksTotal} done · ${h.daysLeft >= 0 ? `${h.daysLeft} days left` : `${-h.daysLeft} days overdue`}</p><p class="sub">Final deadline ${fmtDay(p.deadline)}</p></div></div>
    ${bar(h.progress, { color: c, tick: h.expected, tone })}<p class="sub">The line marks where you should be today (${pct(h.expected)}).</p></div>
  ${p.status === 'active' ? addBar(p, d) : `<div class="note">This project is ${p.status === 'done' ? 'complete' : 'paused'}. Reopen it to add or plan work.</div>`}
  <div class="row" style="margin:2px 2px 0"><button class="link" data-a="paste-open" data-id="${p.id}">${icon('list', 14)} Paste a list</button></div>
  ${late.length ? `<div class="card banner bad"><div class="ico">${icon('warn', 18)}</div><div class="grow"><b>${late.length} item${late.length > 1 ? 's are' : ' is'} overdue</b><p>Open ${late.length > 1 ? 'them' : 'it'} to change the finish date, or finish ${late.length > 1 ? 'them' : 'it'} today.</p></div></div>` : ''}
  <p class="sect">Work to do${all.length ? ` <span class="muted" style="text-transform:none;letter-spacing:0">${all.length} item${all.length > 1 ? 's' : ''}</span>` : ''}</p>
  ${groups.length ? groups.map(g => { const key = `mg:${p.id}:${g.month}`, cap = ui.expanded.has(key) ? Infinity : CAP.month, shown = g.tasks.slice(0, cap); return `<div class="card mgroup">${monthHeader(g)}${shown.map(workRow).join('')}${g.tasks.length > shown.length ? moreBtn(key, g.tasks.length - shown.length) : ''}</div>`; }).join('') : `<div class="card flat center"><p class="muted">Nothing yet. Type your first piece of work above, with a date. Everything you add is grouped by month and planned day by day.</p></div>`}
  <button class="btn ghost block" data-a="pd-details" aria-expanded="${!!d.details}">${d.details ? 'Hide details' : 'Details and settings'}</button>${details}`;
  return sheetFrame(`<span class="ptitle"><i class="pdot" style="--c:${c}"></i><span class="ell">${esc(p.title)}</span></span>`, body);
}

// ---------- paste a list ----------
function pasteSheet(sh: { projectId: string; d: { text: string; rows: any[] | null } }): string {
  const p = get().projects.find(x => x.id === sh.projectId)!, rows = sh.d.rows, good = rows ? rows.filter(r => r.item && !r.item.error) : [];
  const startOf = (i: any) => i.from ? fmtShort(i.from) : 'Today';
  const endOf = (i: any) => i.due ? fmtShort(i.due) : i.dueMonth ? 'end of ' + fmtMonth(i.dueMonth + '-01').split(' ')[0] : `${fmtShort(p.deadline)} (project end)`;
  const body = `<p class="muted">One item per line, with a start and an end date if you like:</p>
    <div class="note" style="margin-top:6px"><code>Design logo 10 Dec to 15 Dec high</code><br><code>Build site 5 Jan - 20 Jan</code><br><code>Call suppliers 20/12 !low</code><br><code>Launch website, Jan</code></div>
    <p class="hint" style="margin-top:6px">A single date is the finish date, and the item starts today. Dates are read day first (15/12 is 15 December). A month on its own means "by the end of that month". No date means the project deadline.</p>
    <label class="field">Your list${textarea('text', sh.d.text, 'Type or paste your work here, one item per line')}</label>
    <button class="btn soft block" data-a="paste-preview">Preview</button>
    ${rows ? `<p class="sect">What I understood</p>${rows.length ? `<div class="card">${rows.map(r => r.item && !r.item.error ? `<div class="task"><div class="tmain"><div class="ttl">${esc(r.item.title)}</div><div class="meta"><span class="pr ${r.item.priority}">${icon('flag', 12)}${PRIORITY_LABEL[r.item.priority as Priority]}</span><span class="range">${icon('calendar', 12)}${esc(startOf(r.item))} → ${esc(endOf(r.item))}</span></div></div></div>` : `<div class="task"><div class="tmain"><div class="ttl muted">${esc(r.raw)}</div><div class="meta"><span class="tag bad">Skipped: ${r.item ? esc(r.item.error) : 'no task name'}</span></div></div></div>`).join('')}</div>` : '<p class="muted center">Nothing to add yet.</p>'}` : ''}`;
  return sheetFrame('Paste a list', body, `<button class="btn" data-a="paste-add" ${good.length ? '' : 'disabled'}>${good.length ? `Add ${good.length} item${good.length > 1 ? 's' : ''}` : 'Add items'}</button>`);
}
export const projectSheets = { project: projectSheet, pdetail: detailSheet, paste: pasteSheet };

reg({
  'new-project': () => { ui.sheet = { kind: 'project', d: projectDraft() }; ui.sheetStack = []; render(); },
  'p-more': () => { ui.sheet!.d.more = !ui.sheet!.d.more; render(); },
  'p-tpl': el => { const d = ui.sheet!.d, t = TEMPLATES.find(x => x.id === el.dataset.v)!; d.template = t.id; d.area = t.area; render(); },
  'p-area': el => { ui.sheet!.d.area = el.dataset.v; render(); },
  'p-color': el => { ui.sheet!.d.color = Number(el.dataset.v); render(); },
  'p-save': () => {
    const sh = ui.sheet!;
    if (sh.id) {
      const d = sh.d; if (!d.title.trim()) return toast('Give the project a name'); if (!d.deadline) return toast('Pick a deadline');
      mutate(s => { const p = s.projects.find(x => x.id === sh.id)!; Object.assign(p, { title: d.title.trim(), area: d.area, color: d.color, why: d.why.trim(), outcome: d.outcome.trim(), deadline: d.deadline }); });
      popSheet(); toast('Project updated'); return;
    }
    const err = createProject(sh.d); if (err) toast(err);
  },
  'open-project': el => openProject(el.dataset.id!),
  'pd-details': () => { ui.sheet!.d.details = !ui.sheet!.d.details; render(); },
  'wl-datepick': () => { ui.sheet!.d.pick = !ui.sheet!.d.pick; render(); },
  'wl-prio': el => { ui.sheet!.d.priority = el.dataset.v; ui.refocus = '#wl-title'; render(); },
  'wl-add': () => {
    const sh = ui.sheet!, d = sh.d; const text = String(d.title || '').trim();
    if (!text) { toast('Type what needs to be done'); ui.refocus = '#wl-title'; render(); return; }
    const p = get().projects.find(x => x.id === sh.id)!;
    const parsed = parseLine(text, now()); if (!parsed) { toast('Type what needs to be done'); return; }
    // dates and priority typed inside the text win over the chips
    const from = parsed.hadStart ? parsed.from : d.from || undefined, due = parsed.hadDate ? parsed.due : d.due || undefined, dueMonth = parsed.hadDate ? parsed.dueMonth : d.dueMonth || undefined;
    const endKey = due ?? (dueMonth ? monthEnd(dueMonth + '-01') : p.deadline);
    if (parsed.error || (from && from > endKey)) { toast('The start date is after the finish date'); return; }
    const [t] = addWork(p.id, [{ title: parsed.title, priority: parsed.hadPriority ? parsed.priority : d.priority, from, due, dueMonth }]);
    sh.d = { ...wlDraft(), details: d.details }; ui.refocus = '#wl-title'; render();
    toast(`Added · ${t.from! > now() ? 'starts ' + fmtDay(t.from!) : 'starts today'} · finish by ${fmtDay(taskEnd(get(), t))}`);
  },
  'paste-open': el => pushSheet({ kind: 'paste', projectId: el.dataset.id!, d: { text: '', rows: null } }),
  'paste-preview': () => { const d = ui.sheet!.d; d.rows = parseList(d.text || '', now()); render(); },
  'paste-add': () => {
    const sh = ui.sheet!, rows = parseList(sh.d.text || '', now()).filter(r => r.item && !r.item.error).map(r => r.item!);
    if (!rows.length) return toast('Nothing to add');
    const made = addWork(sh.projectId, rows.map(i => ({ title: i.title, priority: i.priority, from: i.from, due: i.due, dueMonth: i.dueMonth })));
    popSheet(); toast(`Added ${made.length} item${made.length > 1 ? 's' : ''}. They show on Today from their start dates.`);
  },
  'p-edit': el => { const p = get().projects.find(x => x.id === el.dataset.id)!; pushSheet({ kind: 'project', id: p.id, d: { template: 'blank', title: p.title, area: p.area, color: p.color, why: p.why, outcome: p.outcome, deadline: p.deadline, more: true } }); },
  'p-status': el => { mutate(s => { s.projects.find(x => x.id === el.dataset.id)!.status = el.dataset.v as Project['status']; }); toast(el.dataset.v === 'done' ? 'Project marked complete 🎉' : el.dataset.v === 'paused' ? 'Project paused' : 'Back on'); },
  'p-archive': el => { if (!confirm('Archive this project? Its tasks stay in your history.')) return; mutate(s => { s.projects.find(x => x.id === el.dataset.id)!.archived = true; }); closeSheet(); toast('Archived'); },
  'b-add': el => { const i = document.getElementById('blk-in') as HTMLInputElement; if (!i.value.trim()) return toast('Describe the blocker'); mutate(s => { s.projects.find(x => x.id === el.dataset.id)!.blockers.push({ id: uid(), text: i.value.trim(), date: now() }); }); },
  'b-toggle': el => { mutate(s => { const b = s.projects.find(x => x.id === el.dataset.id)!.blockers.find(y => y.id === el.dataset.bid)!; b.resolved = !b.resolved; }); },
});
regChange({ 'p-notes': el => { mutate(s => { const p = s.projects.find(x => x.id === el.dataset.id); if (p) p.notes = el.value; }); } });
export { collect, projectProgress };
