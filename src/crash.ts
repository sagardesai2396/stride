import { get } from './store';
import { saveFile } from './ics';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
let shown = false;
/** Last-resort screen: something broke. Never leave a blank page, and always offer a way to rescue the data. */
export function showCrash(err: unknown) {
  if (shown) return; shown = true;
  const msg = err instanceof Error ? err.message : String(err);
  try { console.error('Stride crashed:', err); } catch { /* ignore */ }
  const app = document.getElementById('app'); if (!app) return;
  app.innerHTML = `<div class="onboard" role="alert"><div class="logo" style="background:#d64b4b">!</div><h1>Something went wrong</h1><p class="lead">Your data is still saved on this phone. Save a backup first, then reload.</p>
    <button class="btn block" id="crash-backup">Save a backup of my data</button><button class="btn ghost block" id="crash-reload">Reload the app</button>
    <p class="muted small" style="margin-top:14px;word-break:break-word">${esc(msg).slice(0, 200)}</p></div>`;
  document.getElementById('crash-backup')?.addEventListener('click', () => { void saveFile('stride-rescue-backup.json', 'application/json', JSON.stringify(get(), null, 2)); });
  document.getElementById('crash-reload')?.addEventListener('click', () => location.reload());
}
