import { openDB, type IDBPDatabase } from 'idb';
import { emptyState, normalize, type State } from './types';

let db: IDBPDatabase | null = null;
let state: State = emptyState();
const listeners: (() => void)[] = [];
const LS = 'stride-state-v1';
let channel: BroadcastChannel | null = null;
const TAB = Math.random().toString(36).slice(2);

/** Health of saving: shown to the user when the browser refuses to store data. */
export const saveStatus = { failed: false, persistent: false, reason: '' };
const saveListeners: (() => void)[] = [];
export const onSaveStatus = (fn: () => void) => { saveListeners.push(fn); };
const setFailed = (failed: boolean, reason = '') => { if (saveStatus.failed !== failed) { saveStatus.failed = failed; saveStatus.reason = reason; saveListeners.forEach(l => l()); } };

async function readSaved(): Promise<State | null> {
  try { if (!db) db = await openDB('stride', 1, { upgrade(d) { d.createObjectStore('kv'); } }); const saved = await db.get('kv', 'state'); if (saved) return normalize(saved); return null; }
  catch { try { const raw = localStorage.getItem(LS); return raw ? normalize(JSON.parse(raw)) : null; } catch { return null; } }
}
export async function load(): Promise<State> {
  const s = await readSaved(); if (s) state = s; bump();
  // ask the browser to keep our data even when the phone is low on space
  try { if (navigator.storage?.persist) saveStatus.persistent = await navigator.storage.persisted?.() || await navigator.storage.persist(); } catch { /* not supported */ }
  try { channel = new BroadcastChannel('stride-sync'); channel.onmessage = async e => { if (e.data?.from !== TAB) { const s2 = await readSaved(); if (s2) { state = s2; bump(); listeners.forEach(l => l()); } } }; } catch { /* not supported */ }
  return state;
}
/** Bump the hidden revision so cached lookups in the engine are rebuilt after any change (not saved, not exported). */
const bump = () => { Object.defineProperty(state, '_rev', { value: ((state as any)._rev ?? 0) + 1, writable: true, configurable: true, enumerable: false }); };
let pending = 0;
const persist = () => {
  let snap: State; try { snap = JSON.parse(JSON.stringify(state)); } catch { setFailed(true, 'Your data could not be read for saving.'); return; }
  const ok = () => { setFailed(false); try { channel?.postMessage({ from: TAB }); } catch { /* ignore */ } };
  if (db) { const n = ++pending; db.put('kv', snap, 'state').then(() => { if (n === pending) ok(); }).catch(e => setFailed(true, e && e.name === 'QuotaExceededError' ? 'Your phone is out of storage space.' : 'The browser refused to save your data.')); }
  else try { localStorage.setItem(LS, JSON.stringify(snap)); ok(); } catch { setFailed(true, 'Saving is blocked in this browser (private mode or no space).'); }
};
export const get = () => state;
export const subscribe = (fn: () => void) => { listeners.push(fn); };
export function mutate(fn: (s: State) => void) { fn(state); bump(); persist(); listeners.forEach(l => l()); }
export function replace(s: State) { state = normalize(s); bump(); persist(); listeners.forEach(l => l()); }
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
