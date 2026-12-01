import { openDB, type IDBPDatabase } from 'idb';
import { emptyState, type State } from './types';

let db: IDBPDatabase | null = null;
let state: State = emptyState();
const listeners: (() => void)[] = [];
const LS = 'stride-state-v1';

export async function load(): Promise<State> {
  try {
    db = await openDB('stride', 1, { upgrade(d) { d.createObjectStore('kv'); } });
    const saved = await db.get('kv', 'state');
    if (saved) state = { ...emptyState(), ...saved };
  } catch {
    try { const raw = localStorage.getItem(LS); if (raw) state = { ...emptyState(), ...JSON.parse(raw) }; } catch { /* memory only */ }
  }
  return state;
}
const persist = () => {
  const snap = JSON.parse(JSON.stringify(state));
  if (db) db.put('kv', snap, 'state').catch(() => {});
  else try { localStorage.setItem(LS, JSON.stringify(snap)); } catch { /* ignore */ }
};
export const get = () => state;
export const subscribe = (fn: () => void) => { listeners.push(fn); };
export function mutate(fn: (s: State) => void) { fn(state); persist(); listeners.forEach(l => l()); }
export function replace(s: State) { state = { ...emptyState(), ...s }; persist(); listeners.forEach(l => l()); }
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
