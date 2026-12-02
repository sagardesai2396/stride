/**
 * Drag to reorder rows inside a group. Uses pointer events (the browser's own drag and drop does not work on iPhone touch).
 * Markup: a container [data-sort-group="<key>"] holding rows [data-sort-id="<task id>"], each with a handle [data-sort-handle].
 * A drag never leaves its group. The list is only re-rendered by the caller after the drop (onSort), not during the drag.
 */
type OnSort = (group: string, ids: string[]) => void;
interface State { group: HTMLElement; row: HTMLElement; handle: HTMLElement; rows: HTMLElement[]; startY: number; startIdx: number; idx: number; rowTop: number; h: number; moved: boolean; pointerId: number; raf: number; lastY: number; scroll0: number }

const live = document.createElement('div'); live.className = 'sr'; live.setAttribute('aria-live', 'polite'); live.id = 'sort-live';
let st: State | null = null;
let onSort: OnSort = () => {};
const THRESH = 6, EDGE = 80;

const rowsOf = (g: HTMLElement) => [...g.querySelectorAll<HTMLElement>(':scope > [data-sort-id]')];
const idsOf = (g: HTMLElement) => rowsOf(g).map(r => r.dataset.sortId!);
const announce = (msg: string) => { if (!live.isConnected) document.body.appendChild(live); live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 20); };

function place(i: number) {
  if (!st) return; st.idx = i;
  st.rows.forEach((r, k) => {
    if (r === st!.row) return;
    const shift = st!.startIdx < i && k > st!.startIdx && k <= i ? -st!.h : st!.startIdx > i && k >= i && k < st!.startIdx ? st!.h : 0;
    r.style.transform = shift ? `translateY(${shift}px)` : '';
  });
}
function frame() {
  if (!st) return; const s = st;
  // edge auto-scroll
  const vh = window.innerHeight; let dy = 0;
  if (s.lastY < EDGE) dy = -Math.ceil((EDGE - s.lastY) / 6); else if (s.lastY > vh - EDGE) dy = Math.ceil((s.lastY - (vh - EDGE)) / 6);
  if (dy) window.scrollBy(0, dy);
  const offset = (s.lastY - s.startY) + (window.scrollY - s.scroll0);
  // clamp the lifted row to its group
  const first = s.rows[0], last = s.rows[s.rows.length - 1];
  const minOff = (first.offsetTop - s.row.offsetTop), maxOff = (last.offsetTop + last.offsetHeight - s.row.offsetTop - s.row.offsetHeight);
  const off = Math.min(maxOff, Math.max(minOff, offset));
  s.row.style.transform = `translateY(${off}px) scale(1.02)`;
  // which slot are we over: swap when the lifted row's leading edge passes the other row's midpoint
  const top = s.row.offsetTop + off, bottom = top + s.row.offsetHeight; let idx = s.startIdx;
  s.rows.forEach((r, k) => {
    if (r === s.row) return; const mid = r.offsetTop + r.offsetHeight / 2;
    if (k > s.startIdx && bottom > mid) idx = Math.max(idx, k);
    if (k < s.startIdx && top < mid) idx = Math.min(idx, k);
  });
  if (idx !== s.idx) place(idx);
  s.raf = requestAnimationFrame(frame);
}
function begin(e: PointerEvent, handle: HTMLElement) {
  const row = handle.closest<HTMLElement>('[data-sort-id]'), group = row?.closest<HTMLElement>('[data-sort-group]');
  if (!row || !group) return;
  const rows = rowsOf(group); if (rows.length < 2) return;
  e.preventDefault(); handle.setPointerCapture(e.pointerId);
  const startIdx = rows.indexOf(row), gap = rows.length > 1 ? Math.abs((rows[Math.min(startIdx + 1, rows.length - 1)].offsetTop) - (rows[Math.max(startIdx - 1, 0)].offsetTop)) / (startIdx === 0 || startIdx === rows.length - 1 ? 1 : 2) : row.offsetHeight;
  st = { group, row, handle, rows, startY: e.clientY, startIdx, idx: startIdx, rowTop: row.offsetTop, h: Math.round(gap) || row.offsetHeight, moved: false, pointerId: e.pointerId, raf: 0, lastY: e.clientY, scroll0: window.scrollY };
}
function move(e: PointerEvent) {
  if (!st || e.pointerId !== st.pointerId) return; st.lastY = e.clientY;
  if (!st.moved && Math.abs(e.clientY - st.startY) > THRESH) { st.moved = true; st.row.classList.add('dragging'); st.group.classList.add('sorting'); st.rows.forEach(r => { if (r !== st!.row) r.classList.add('sliding'); }); st.raf = requestAnimationFrame(frame); try { navigator.vibrate?.(8); } catch { /* unsupported on iOS */ } }
}
function cleanup() {
  if (!st) return; cancelAnimationFrame(st.raf);
  st.rows.forEach(r => { r.style.transform = ''; r.classList.remove('dragging', 'sliding'); }); st.group.classList.remove('sorting'); st = null;
}
function end(e: PointerEvent, cancel = false) {
  if (!st || e.pointerId !== st.pointerId) return; const s = st;
  if (!s.moved || cancel) { cleanup(); return; }
  const ids = s.rows.map(r => r.dataset.sortId!); const [m] = ids.splice(s.startIdx, 1); ids.splice(s.idx, 0, m);
  const group = s.group.dataset.sortGroup!, changed = s.idx !== s.startIdx; cleanup();
  if (changed) { announce(`Moved to position ${ids.indexOf(m) + 1} of ${ids.length}`); onSort(group, ids); }
}

/** Keyboard: focus a handle and press Up or Down. */
function key(e: KeyboardEvent) {
  const h = (e.target as HTMLElement).closest<HTMLElement>('[data-sort-handle]'); if (!h || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  const row = h.closest<HTMLElement>('[data-sort-id]')!, group = row.closest<HTMLElement>('[data-sort-group]')!, ids = idsOf(group), i = ids.indexOf(row.dataset.sortId!), j = e.key === 'ArrowUp' ? i - 1 : i + 1;
  e.preventDefault(); if (j < 0 || j >= ids.length) { announce(j < 0 ? 'Already first' : 'Already last'); return; }
  const id = row.dataset.sortId!; ids.splice(i, 1); ids.splice(j, 0, id); announce(`Moved to position ${j + 1} of ${ids.length}`);
  onSort(group.dataset.sortGroup!, ids);
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-sort-id="${id}"] [data-sort-handle]`)?.focus());
}

export function initSortable(handler: OnSort) {
  onSort = handler; document.body.appendChild(live);
  document.addEventListener('pointerdown', e => { const h = (e.target as HTMLElement).closest<HTMLElement>('[data-sort-handle]'); if (h && e.isPrimary && (e.button === 0 || e.pointerType === 'touch')) begin(e, h); });
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', e => end(e)); document.addEventListener('pointercancel', e => end(e, true));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && st) { cleanup(); return; } key(e); });
  document.addEventListener('contextmenu', e => { if (st) e.preventDefault(); });
  window.addEventListener('blur', () => cleanup());
}
/** True right after a drag finished, so the click that follows is ignored. */
export const dragging = () => !!st?.moved;
