import { addDays, DOW_LONG, fmtShort, fmtDay, weekStart } from '../dates';
import { balanceByArea, bestHours, bestWeekdayTasks, dayScore, focusByProject } from '../engine/analytics';
import { weekRate } from '../engine/insights';
import { coach } from '../engine/coach';
import { estimateRatio, weekSummary } from '../engine/planning';
import { health } from '../engine/projects';
import { fmtClock, fmtDur } from '../engine/schedule';
import { get } from '../store';
import { backupAge } from '../sheets/prefs';
import { reviewMonthKey, reviewWeekKey } from '../sheets/review';
import { activeProjects, badge, esc, icon, now, pct, projColor, ring, AREAS } from '../ui/core';
import { energyStrip } from './today';

function heatmap(): string {
  const t = now(), start = addDays(weekStart(t), -7 * 11); let cells = '';
  for (let c = 0; c < 12; c++) {
    cells += '<div class="col">';
    for (let r = 0; r < 7; r++) {
      const d = addDays(start, c * 7 + r); if (d > t) { cells += '<i class="cell future"></i>'; continue; }
      const v = dayScore(get(), d); cells += `<i class="cell ${v == null ? '' : v === 0 ? 'l1' : v < 0.5 ? 'l2' : v < 1 ? 'l3' : 'l4'}" title="${fmtShort(d)}"></i>`;
    }
    cells += '</div>';
  }
  return `<div class="heat">${cells}</div><div class="legend">Less <i class="cell l1"></i><i class="cell l2"></i><i class="cell l3"></i><i class="cell l4"></i> More</div>`;
}

export function viewInsights(): string {
  const s = get(), t = now(), w = weekStart(t), sum = weekSummary(s, w), hr = weekRate(s, t), ps = activeProjects();
  const taskPct = sum.planned ? sum.done / sum.planned : 0;
  const bal = balanceByArea(s, t, 30), balMax = Math.max(1, ...Object.values(bal)), areas = [...new Set([...AREAS, ...Object.keys(bal)])].filter(a => bal[a]);
  const foc = focusByProject(s, t, 30), focMax = Math.max(1, ...foc.map(f => f.min));
  const bh = bestHours(s), er = estimateRatio(s), bw = bestWeekdayTasks(s, t), age = backupAge();
  const hmax = Math.max(1, ...bh.done);
  const wk = reviewWeekKey(), mk = reviewMonthKey();
  const wrDone = s.reviews.some(r => r.week === wk), mrDone = s.monthReviews.some(r => r.month === mk);
  return `<div class="topbar"><div><p class="eyebrow">What's working</p><h1>Insights</h1></div><button class="iconbtn" data-a="open-prefs" aria-label="Preferences">${icon('sliders', 24)}</button></div>
  <div class="card"><div class="row gap">${ring(taskPct, 70, 8, pct(taskPct))}<div class="grow"><b>This week</b><p class="sub">${sum.done}/${sum.planned} tasks · ${fmtDur(sum.doneMin)} finished · ${fmtDur(sum.focusMin)} focused</p><p class="sub">Habits ${pct(hr.pct)} · ${ps.filter(p => health(s, p, t).status === 'on_track').length}/${ps.length} projects on track</p></div></div></div>
  <div class="card insight" style="display:flex;gap:10px;align-items:flex-start"><span style="color:var(--link);margin-top:2px">${icon('bolt', 18)}</span><span>${esc(coach(s, t))}</span></div>
  <div class="row gap" style="margin:10px 0"><button class="btn ${wrDone ? 'ghost' : ''} grow" data-a="open-review" data-week="${wk}">${wrDone ? 'Edit' : 'Do'} weekly review</button><button class="btn ${mrDone ? 'ghost' : 'soft'} grow" data-a="open-mreview" data-month="${mk}">${mrDone ? 'Edit' : 'Do'} monthly review</button></div>
  ${energyStrip()}
  ${ps.length ? `<p class="sect">Project health</p><div class="card">${ps.map(p => { const h = health(s, p, t); return `<button class="row" style="width:100%;padding:8px 0" data-a="open-project" data-id="${p.id}"><i class="pdot" style="--c:${projColor(p.color)}"></i><span class="grow ell">${esc(p.title)}</span><span class="score">${h.status === 'not_started' ? '–' : h.score}</span>${badge(h.status, h.label)}</button>`; }).join('')}</div>` : ''}
  <p class="sect">Last 12 weeks</p><div class="card">${heatmap()}</div>
  ${areas.length ? `<p class="sect">Life balance · last 30 days</p><div class="card">${areas.map(a => `<div class="hbar"><span>${esc(a)}</span><div class="bar"><i style="width:${(bal[a] / balMax) * 100}%"></i></div><span class="right muted small">${fmtDur(bal[a])}</span></div>`).join('')}<p class="hint" style="margin-top:6px">Time on finished tasks (and 15 min per habit check-in). Is it where you want your life to go?</p></div>` : ''}
  <p class="sect">Time and planning</p>
  <div class="card"><b>Estimate accuracy</b>${er ? `<p>You take <b>${er.ratio}×</b> your estimates (${er.n} tracked tasks).</p><p class="sub">${er.ratio > 1.15 ? `Add ${Math.round((er.ratio - 1) * 100)}% to new estimates. Stride suggests it when you plan.` : 'Your planning is realistic. Keep it up.'}</p>` : '<p class="sub">Track 3 tasks with the focus timer to see how long things really take. Most people under-estimate.</p>'}</div>
  ${foc.length ? `<div class="card"><b>Focus time · 30 days</b>${foc.slice(0, 6).map(f => `<div class="hbar"><span class="ell">${esc(f.title)}</span><div class="bar"><i style="width:${(f.min / focMax) * 100}%"></i></div><span class="right muted small">${fmtDur(f.min)}</span></div>`).join('')}</div>` : ''}
  <div class="card"><b>Best hours</b>${bh.hour >= 0 ? `<p>You do your best work around <b>${fmtClock(bh.hour * 60)}</b>.${bw != null ? ` Strongest day: <b>${DOW_LONG[bw].replace(/s$/, '')}</b>.` : ''}</p>` : '<p class="sub">Finish tasks and log your energy a few times. Your best hours show up here.</p>'}
    <div class="hours" aria-hidden="true">${bh.done.map((d, i) => `<i class="${i === bh.hour ? 'best' : ''}" style="height:${Math.max(3, (d / hmax) * 100)}%"></i>`).join('')}</div><div class="hlabels"><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>12a</span></div></div>
  <p class="sect">Your data</p><div class="card"><p class="sub">${age == null ? 'No backup yet.' : age === 0 ? 'Backed up today.' : `Last backup ${age} day${age > 1 ? 's' : ''} ago.`} Your plans live only on this iPhone.</p><button class="btn soft block" data-a="export">Export backup</button></div>
  <button class="btn ghost block" data-a="open-science">The science behind Stride</button>`;
}
export { fmtDay };
