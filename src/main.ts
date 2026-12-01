import './styles.css';
import { addDays, setToday } from './dates';
import { get, load, mutate, subscribe } from './store';
import { init, render } from './app';

(async () => {
  await load();
  init(); subscribe(render); render();
  // Debug hooks for tests / power users (local only)
  (window as any).__stride = { get, mutate, setToday, addDays, render };
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
  // Re-render when the app returns to the foreground (e.g. the next morning)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
