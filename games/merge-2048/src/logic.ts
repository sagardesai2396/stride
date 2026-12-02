// Pure game rules (no DOM) so they can be unit-tested.
export type Board = number[][]; // SIZE x SIZE, 0 = empty
export type Dir = 'left' | 'right' | 'up' | 'down';
export type Rng = () => number;

export const SIZE = 4;

export interface MoveResult { board: Board; gained: number; moved: boolean }

export const emptyBoard = (size = SIZE): Board =>
  Array.from({ length: size }, () => Array<number>(size).fill(0));

export const cloneBoard = (b: Board): Board => b.map(r => r.slice());

/** Slide one row to the left, merging equal neighbours once per move. */
export function slideRow(row: number[]): { row: number[]; gained: number } {
  const tiles = row.filter(v => v !== 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      const merged = tiles[i] * 2;
      out.push(merged);
      gained += merged;
      i++;
    } else out.push(tiles[i]);
  }
  while (out.length < row.length) out.push(0);
  return { row: out, gained };
}

const reverseRows = (b: Board): Board => b.map(r => r.slice().reverse());
const transpose = (b: Board): Board => b[0].map((_, c) => b.map(r => r[c]));

export function move(board: Board, dir: Dir): MoveResult {
  // Normalise every direction to "slide left", then map back.
  let work = cloneBoard(board);
  if (dir === 'right') work = reverseRows(work);
  if (dir === 'up') work = transpose(work);
  if (dir === 'down') work = reverseRows(transpose(work));

  let gained = 0;
  work = work.map(r => {
    const res = slideRow(r);
    gained += res.gained;
    return res.row;
  });

  if (dir === 'right') work = reverseRows(work);
  if (dir === 'up') work = transpose(work);
  if (dir === 'down') work = transpose(reverseRows(work));

  const moved = work.some((r, y) => r.some((v, x) => v !== board[y][x]));
  return { board: work, gained, moved };
}

export function emptyCells(board: Board): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  board.forEach((r, y) => r.forEach((v, x) => { if (v === 0) cells.push([y, x]); }));
  return cells;
}

/** Add a 2 (90%) or 4 (10%) in a random empty cell. */
export function spawn(board: Board, rng: Rng = Math.random): Board {
  const cells = emptyCells(board);
  if (cells.length === 0) return board;
  const [y, x] = cells[Math.floor(rng() * cells.length)];
  const next = cloneBoard(board);
  next[y][x] = rng() < 0.9 ? 2 : 4;
  return next;
}

export const canMove = (board: Board): boolean =>
  (['left', 'right', 'up', 'down'] as Dir[]).some(d => move(board, d).moved);

export const maxTile = (board: Board): number => Math.max(...board.flat());

export const newGame = (rng: Rng = Math.random): Board => spawn(spawn(emptyBoard(), rng), rng);
