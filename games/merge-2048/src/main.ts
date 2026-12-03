import './styles.css';
import { Board, Dir, SIZE, canMove, cloneBoard, maxTile, move, newGame, spawn } from './logic';
import { ads } from './ads';

interface State { board: Board; score: number; over: boolean }

const BEST_KEY = 'merge2048.best';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const boardEl = $('board'), scoreEl = $('score'), bestEl = $('best');
const overlay = $('overlay'), overlayScore = $('overlay-score');
const intro = $('intro');
const undoBtn = $<HTMLButtonElement>('undo'), overlayUndo = $<HTMLButtonElement>('overlay-undo');

const SEEN_KEY = 'merge2048.seen';
const seenIntro = (): boolean => { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } };
function closeIntro() { intro.hidden = true; try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode */ } }
intro.hidden = seenIntro();

const loadBest = (): number => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };
const saveBest = (n: number) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch { /* private mode */ } };

let state: State = fresh();
let prev: State | null = null;       // one-step undo, unlocked by a rewarded ad
let shown: Board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
let best = loadBest();
let playing = false;                  // portals want gameplayStart/Stop around real play
let busy = false;                     // an ad is on screen

function fresh(): State { return { board: newGame(), score: 0, over: false }; }
const snapshot = (s: State): State => ({ ...s, board: cloneBoard(s.board) });

function tileClass(v: number): string {
  if (v === 0) return 'cell';
  return `cell t${v <= 2048 ? v : 'big'}`;
}

function render() {
  boardEl.innerHTML = '';
  state.board.forEach((row, y) => row.forEach((v, x) => {
    const el = document.createElement('div');
    el.className = tileClass(v) + (v !== 0 && v !== shown[y][x] ? ' pop' : '');
    el.textContent = v ? String(v) : '';
    boardEl.appendChild(el);
  }));
  shown = cloneBoard(state.board);
  scoreEl.textContent = String(state.score);
  bestEl.textContent = String(best);
  const canUndo = prev !== null && !busy;
  undoBtn.disabled = !canUndo;
  overlayUndo.disabled = !canUndo;
  overlayUndo.hidden = prev === null;
  overlay.hidden = !state.over;
  overlayScore.textContent = `Score ${state.score} · Best tile ${maxTile(state.board)}`;
}

function setPlaying(on: boolean) {
  if (on === playing) return;
  playing = on;
  on ? ads.gameplayStart() : ads.gameplayStop();
}

function handleMove(dir: Dir) {
  if (!intro.hidden) closeIntro();     // the first swipe also dismisses the intro
  if (state.over || busy) return;
  const res = move(state.board, dir);
  if (!res.moved) return;
  setPlaying(true);
  prev = snapshot(state);
  state = { board: spawn(res.board), score: state.score + res.gained, over: false };
  if (state.score > best) { best = state.score; saveBest(best); }
  if (!canMove(state.board)) { state.over = true; setPlaying(false); }
  render();
}

async function restart() {
  if (busy) return;
  const wasOver = state.over;
  setPlaying(false);
  if (wasOver) {                       // natural break: the only place we show a forced ad
    busy = true; render();
    await ads.interstitial();
    busy = false;
  }
  state = fresh(); prev = null; shown = shown.map(r => r.map(() => 0));
  render();
}

async function undo() {
  if (!prev || busy) return;
  busy = true; render();
  const earned = await ads.rewarded();
  busy = false;
  if (earned && prev) { state = prev; prev = null; }
  render();
}

// ---- input ----------------------------------------------------------------
const keys: Record<string, Dir> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  a: 'left', d: 'right', w: 'up', s: 'down',
};
window.addEventListener('keydown', e => {
  const dir = keys[e.key];
  if (dir) { e.preventDefault(); handleMove(dir); }
});

let touch: { x: number; y: number } | null = null;
boardEl.addEventListener('touchstart', e => { const t = e.touches[0]; touch = { x: t.clientX, y: t.clientY }; }, { passive: true });
boardEl.addEventListener('touchend', e => {
  if (!touch) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
  touch = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  handleMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
});

$('restart').addEventListener('click', restart);
$('start').addEventListener('click', closeIntro);
$('help').addEventListener('click', () => { intro.hidden = false; });
$('again').addEventListener('click', restart);
undoBtn.addEventListener('click', undo);
overlayUndo.addEventListener('click', undo);

// Pause "gameplay" when the tab is hidden (portals require this).
document.addEventListener('visibilitychange', () => { if (document.hidden) setPlaying(false); });

(async () => {
  try { await ads.init(); } catch { /* run without ads */ }
  render();
  ads.loadingFinished();
})();
