import './styles.css';
import { addDays, setToday } from './dates';
import { get, load, mutate, onSaveStatus, saveStatus, subscribe } from './store';
import { init, render as renderApp } from './app';
import { showCrash } from './crash';

const safeRender = () => { try { renderApp(); } catch (e) { showCrash(e); } };

/** Slim bars above the app: save problems, and "new version ready". */
function bar(id: string, html: string, tone: 'bad' | 'ok') {
  let el = document.getElementById(id);
  if (!html) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = id; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.className = `topnote ${tone}`; el.innerHTML = html;
}
const saveBar = () => bar('savebar', saveStatus.failed ? `<span><b>Not saved.</b> ${saveStatus.reason} Save a backup now so nothing is lost.</span><button class="link" id="savebar-backup">Back up</button>` : '', 'bad');
onSaveStatus(() => { saveBar(); document.getElementById('savebar-backup')?.addEventListener('click', () => document.querySelector<HTMLElement>('[data-a=open-prefs]')?.click()); });

(async () => {
  window.addEventListener('error', e => { if (e.error) showCrash(e.error); });
  window.addEventListener('unhandledrejection', e => { if (e.reason instanceof Error && !/ResizeObserver|AbortError/.test(e.reason.message)) showCrash(e.reason); });
  await load();
  init(); subscribe(safeRender); safeRender();
  // Debug hooks for tests / power users (local only)
  (window as any).__stride = { get, mutate, setToday, addDays, render: safeRender };
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) bar('updatebar', `<span><b>A new version is ready.</b></span><button class="link" id="updatebar-go">Reload</button>`, 'ok'), document.getElementById('updatebar-go')?.addEventListener('click', () => location.reload()); });
    navigator.serviceWorker.register('./sw.js').then(r => { r.update().catch(() => {}); }).catch(() => {});
  }
  // Re-render when the app returns to the foreground (e.g. the next morning); also pick up the new day
  document.addEventListener('visibilitychange', () => { if (!document.hidden) safeRender(); });
  let day = new Date().getDate(); setInterval(() => { const d = new Date().getDate(); if (d !== day) { day = d; safeRender(); } }, 30000);
})();
