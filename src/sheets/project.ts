import { addDays, addMonths, fmtDay, fmtMonth, monthOf, monthsBetween, monthStart, diffDays } from '../dates';
import { addTask, newTask } from '../actions';
import { goalProgress, goalsOf, health, projectTasks } from '../engine/projects';
import { get, mutate, uid } from '../store';
import type { MonthGoal, Project } from '../types';
import { AREAS, badge, bar, chip, closeSheet, collect, esc, icon, input, nextColor, now, num, pct, popSheet, projColor, pushSheet, reg, regChange, render, ring, sheetFrame, textarea, toast, ui } from '../ui/core';
import { phaseMonths, TEMPLATES } from '../templates';
import { taskRow } from '../ui/tasks';

interface PD { template: string; title: string; area: string; color: number; why: string; outcome: string; deadline: string }
export const projectDraft = (): PD => ({ template: 'blank', title: '', area: 'Business', color: nextColor(), why: '', outcome: '', deadline: addDays(now(), 90) });

function newProjectSheet(sh: { id?: string; d: PD }): string {
  const d = sh.d, edit = !!sh.id;
  const body = `
  ${edit ? '' : `<p class="field">Start from a template</p><div class="templates">${TEMPLATES.map(t => `<button type="button" class="tpl ${d.template === t.id ? 'on' : ''}" data-a="p-tpl" data-v="${t.id}"><b>${t.name}</b><span>${t.blurb}</span></button>`).join('')}</div>`}
  <label class="field">Project name${input('title', d.title, 'e.g. Launch my online store', 'maxlength="80"')}</label>
  <p class="field">Life area</p><div class="chips">${AREAS.map(a => chip(a, d.area === a, `data-a="p-area" data-v="${a}"`)).join('')}</div>
  <label class="field">What does success look like? (be specific and measurable)${textarea('outcome', d.outcome, 'e.g. 10 paying customers and $2,000 monthly revenue')}</label>
  <label class="field">Why does this matter to you?${textarea('why', d.why, 'The reason you will remember on hard days')}</label>
  <label class="field">Deadline<input type="date" data-field="deadline" value="${esc(d.deadline)}" min="${now()}"/></label>
  <p class="field">Colour</p><div class="colors">${Array.from({ length: 8 }, (_, i) => `<button type="button" class="cdot ${d.color === i ? 'on' : ''}" style="--c:${projColor(i)}" data-a="p-color" data-v="${i}" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
  ${edit ? '' : '<p class="hint">A template adds suggested monthly goals and a few starter tasks. You can change everything.</p>'}`;
  return sheetFrame(edit ? 'Edit project' : 'New project', body, `<button class="btn" data-a="p-save">${edit ? 'Save' : 'Create project'}</button>`, { right: '<button class="link" data-a="close">Cancel</button>' });
}

function createProject(d: PD): string | null {
  if (!d.title.trim()) return 'Give the project a name';
  if (!d.deadline || d.deadline <= now()) return 'Pick a deadline in the future';
  const tpl = TEMPLATES.find(t => t.id === d.template) ?? TEMPLATES[TEMPLATES.length - 1];
  const p: Project = { id: uid(), title: d.title.trim(), area: d.area, color: d.color, why: d.why.trim(), outcome: d.outcome.trim(), start: now(), deadline: d.deadline, status: 'active', created: now(), notes: '', blockers: [] };
  const months = monthsBetween(now(), d.deadline) + 1, goals: MonthGoal[] = phaseMonths(tpl.phases, months).map(ph => ({ id: uid(), projectId: p.id, month: monthOf(addMonths(now(), ph.index)), title: ph.title }));
  mutate(s => { s.projects.push(p); s.monthGoals.push(...goals); });
  // endowed progress: planning the project is already one finished task
  mutate(s => { s.tasks.push(newTask({ title: 'Define the project and set the goal', projectId: p.id, goalId: goals[0]?.id, estimate: 15, done: true, doneDate: now(), doneHour: new Date().getHours(), actual: 10, priority: 'must' })); });
  const wk = addDays(now(), -((new Date().getDay() + 6) % 7));
  for (const st of tpl.starters) addTask({ title: st.title, projectId: p.id, goalId: goals[0]?.id, estimate: st.estimate, priority: st.priority ?? 'should', weekOf: wk });
  ui.sheet = { kind: 'pdetail', id: p.id }; ui.sheetStack = []; render();
  toast('Project created. Step one is already done ✓');
  return null;
}

function goalSheet(sh: { projectId: string; d: { title: string; month: string } }): string {
  const p = get().projects.find(x => x.id === sh.projectId)!, last = monthsBetween(now(), p.deadline);
  const months = Array.from({ length: Math.min(8, Math.max(1, last + 1)) }, (_, i) => monthStart(addMonths(now(), i)));
  return sheetFrame('Monthly goal', `<p class="muted">What one outcome should be true by the end of the month for <b>${esc(p.title)}</b>? Pick the result, not the activity.</p>
    <label class="field">Goal${input('title', sh.d.title, 'e.g. Interview 10 customers', 'maxlength="100"')}</label>
    <p class="field">Month</p><div class="chips">${months.map(m => chip(fmtMonth(m), monthOf(m) === sh.d.month, `data-a="g-month" data-v="${monthOf(m)}"`)).join('')}</div>`, `<button class="btn" data-a="g-save">Add goal</button>`, { right: '<button class="link" data-a="close">Cancel</button>' });
}

function detailSheet(id: string): string {
  const s = get(), p = s.projects.find(x => x.id === id); if (!p) return sheetFrame('Project', '<p class="muted">Not found.</p>');
  const h = health(s, p, now()), c = projColor(p.color);
  const tone = h.status === 'on_track' || h.status === 'complete' ? 'ok' : h.status === 'at_risk' ? 'warn' : h.status === 'behind' ? 'bad' : undefined;
  const parts = [['Pace', h.parts.pace, false, 'Progress vs time used'], ['Consistency', h.parts.consistency, h.neutral.consistency, 'Weeks with finished work'], ['Plan accuracy', h.parts.accuracy, h.neutral.accuracy, 'Planned days kept'], ['Momentum', h.parts.momentum, h.neutral.momentum, 'Last 7 days vs before']] as const;
  const all = projectTasks(s, p.id); const goals = goalsOf(s, p.id).sort((a, b) => (a.month < b.month ? -1 : 1));
  const goalHtml = goals.map(g => {
    const ts = all.filter(t => t.goalId === g.id), gp = goalProgress(s, g);
    return `<div class="card"><div class="row"><div class="grow"><div class="eyebrow">${fmtMonth(g.month + '-01')}</div><div class="title">${esc(g.title)}</div></div><button class="iconbtn" data-a="g-del" data-id="${g.id}" aria-label="Delete goal">${icon('trash', 18)}</button></div>
      ${gp != null ? `${bar(gp, { color: c })}<p class="sub">${pct(gp)} · ${ts.filter(t => t.done).length}/${ts.length} tasks</p>` : '<p class="sub">No tasks yet. Break this goal into steps.</p>'}
      ${ts.map(t => taskRow(t, { project: false })).join('')}<button class="btn small soft" data-a="task-new" data-project="${p.id}" data-goal="${g.id}">${icon('plus', 16)} Add task</button></div>`;
  }).join('');
  const loose = all.filter(t => !t.goalId);
  const body = `
  <div class="card"><div class="row gap">${ring(h.status === 'not_started' ? 0 : h.score / 100, 74, 8, `<b>${h.status === 'not_started' ? '–' : h.score}</b>`, c)}<div class="grow">${badge(h.status, h.label)}<p class="sub" style="margin-top:6px">${h.tasksDone}/${h.tasksTotal} tasks · ${h.daysLeft >= 0 ? `${h.daysLeft} days left` : `${-h.daysLeft} days overdue`} · due ${fmtDay(p.deadline)}</p></div></div>
    ${bar(h.progress, { color: c, tick: h.expected, tone })}<p class="sub">${pct(h.progress)} done · the line marks where you should be today (${pct(h.expected)}).</p></div>
  ${p.outcome ? `<div class="card"><div class="eyebrow">Success means</div><p>${esc(p.outcome)}</p>${p.why ? `<div class="eyebrow" style="margin-top:8px">Why it matters</div><p>${esc(p.why)}</p>` : ''}</div>` : ''}
  <div class="card"><b>Success score breakdown</b>${parts.map(([n, v, neu, d]) => `<div class="part" title="${d}"><span>${n}</span>${bar(v / 100, { color: c })}<b>${v}</b></div>`).join('')}
    <p class="hint" style="margin-top:8px">Score = 40% pace + 25% consistency + 20% plan accuracy + 15% momentum. Not enough data counts as neutral (70). On track 75+, at risk 50–74, behind below 50.</p></div>
  <p class="sect">Monthly goals <button class="link" data-a="g-new" data-project="${p.id}">${icon('plus', 14)} Add goal</button></p>
  ${goalHtml || '<div class="card flat center"><p class="muted">No monthly goals yet. Pick 1–3 outcomes for this month.</p></div>'}
  ${loose.length ? `<p class="sect">Other tasks</p><div class="card">${loose.map(t => taskRow(t, { project: false })).join('')}</div>` : ''}
  <button class="btn soft block" data-a="task-new" data-project="${p.id}">${icon('plus', 16)} Add task</button>
  <p class="sect">Blockers</p><div class="card">${p.blockers.map(b => `<div class="task ${b.resolved ? 'done' : ''}"><button class="tbtn" data-a="b-toggle" data-id="${p.id}" data-bid="${b.id}" aria-label="Toggle resolved"><span class="check ${b.resolved ? 'on' : ''}">${b.resolved ? icon('check', 15) : ''}</span></button><div class="tmain"><div class="ttl">${esc(b.text)}</div><div class="meta">${fmtDay(b.date)}</div></div></div>`).join('') || '<p class="muted small">Anything stopping progress? Writing it down is the first step to removing it.</p>'}
    <div class="row" style="margin-top:8px"><input id="blk-in" placeholder="What is blocking you?" maxlength="120"/><button class="btn small" data-a="b-add" data-id="${p.id}">Add</button></div></div>
  <p class="sect">Notes</p>${`<textarea data-change="p-notes" data-id="${p.id}" placeholder="Decisions, links, ideas">${esc(p.notes)}</textarea>`}
  <div class="row wrap" style="margin-top:14px"><button class="btn ghost small" data-a="p-edit" data-id="${p.id}">Edit</button><button class="btn ghost small" data-a="p-status" data-id="${p.id}" data-v="${p.status === 'paused' ? 'active' : 'paused'}">${p.status === 'paused' ? 'Resume' : 'Pause'}</button><button class="btn ghost small" data-a="p-status" data-id="${p.id}" data-v="${p.status === 'done' ? 'active' : 'done'}">${p.status === 'done' ? 'Reopen' : 'Mark complete'}</button><button class="btn danger small" data-a="p-archive" data-id="${p.id}">Archive</button></div>`;
  return sheetFrame(`<span class="row" style="justify-content:center;gap:8px"><i class="pdot" style="--c:${c}"></i>${esc(p.title)}</span>`, body);
}

export const projectSheets = { project: newProjectSheet, pdetail: (sh: any) => detailSheet(sh.id), mgoal: goalSheet };

reg({
  'new-project': () => { ui.sheet = { kind: 'project', d: projectDraft() }; ui.sheetStack = []; render(); },
  'p-tpl': el => { collect(); const d = ui.sheet!.d, t = TEMPLATES.find(x => x.id === el.dataset.v)!; d.template = t.id; d.area = t.area; render(); },
  'p-area': el => { collect(); ui.sheet!.d.area = el.dataset.v; render(); },
  'p-color': el => { collect(); ui.sheet!.d.color = Number(el.dataset.v); render(); },
  'p-save': () => {
    collect(); const sh = ui.sheet!;
    if (sh.id) {
      const d = sh.d; if (!d.title.trim()) return toast('Give the project a name'); if (!d.deadline) return toast('Pick a deadline');
      mutate(s => { const p = s.projects.find(x => x.id === sh.id)!; Object.assign(p, { title: d.title.trim(), area: d.area, color: d.color, why: d.why.trim(), outcome: d.outcome.trim(), deadline: d.deadline }); });
      popSheet(); toast('Project updated'); return;
    }
    const err = createProject(sh.d); if (err) toast(err);
  },
  'open-project': el => { ui.sheet = { kind: 'pdetail', id: el.dataset.id! }; ui.sheetStack = []; render(); },
  'p-edit': el => { const p = get().projects.find(x => x.id === el.dataset.id)!; pushSheet({ kind: 'project', id: p.id, d: { template: 'blank', title: p.title, area: p.area, color: p.color, why: p.why, outcome: p.outcome, deadline: p.deadline } }); },
  'p-status': el => { mutate(s => { s.projects.find(x => x.id === el.dataset.id)!.status = el.dataset.v as Project['status']; }); toast(el.dataset.v === 'done' ? 'Project marked complete 🎉' : el.dataset.v === 'paused' ? 'Project paused' : 'Back on'); },
  'p-archive': el => { if (!confirm('Archive this project? Its tasks stay in your history.')) return; mutate(s => { s.projects.find(x => x.id === el.dataset.id)!.archived = true; }); closeSheet(); toast('Archived'); },
  'g-new': el => pushSheet({ kind: 'mgoal', projectId: el.dataset.project!, d: { title: '', month: el.dataset.month || monthOf(now()) } }),
  'g-month': el => { collect(); ui.sheet!.d.month = el.dataset.v; render(); },
  'g-save': () => { collect(); const sh = ui.sheet!; if (!sh.d.title) return toast('Describe the goal'); mutate(s => { s.monthGoals.push({ id: uid(), projectId: sh.projectId, month: sh.d.month, title: sh.d.title }); }); popSheet(); toast('Goal added. Now add the tasks that get it done.'); },
  'g-del': el => { if (!confirm('Delete this monthly goal? Its tasks stay but are unlinked.')) return; mutate(s => { s.monthGoals = s.monthGoals.filter(g => g.id !== el.dataset.id); s.tasks.forEach(t => { if (t.goalId === el.dataset.id) delete t.goalId; }); }); },
  'b-add': el => { const i = document.getElementById('blk-in') as HTMLInputElement; if (!i.value.trim()) return toast('Describe the blocker'); mutate(s => { s.projects.find(x => x.id === el.dataset.id)!.blockers.push({ id: uid(), text: i.value.trim(), date: now() }); }); },
  'b-toggle': el => { mutate(s => { const b = s.projects.find(x => x.id === el.dataset.id)!.blockers.find(y => y.id === el.dataset.bid)!; b.resolved = !b.resolved; }); },
});
regChange({ 'p-notes': el => { mutate(s => { const p = s.projects.find(x => x.id === el.dataset.id); if (p) p.notes = el.value; }); } });
export { diffDays, num };
