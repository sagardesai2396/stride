import { describe, it, expect } from 'vitest';
import { slideRow, move, spawn, canMove, emptyBoard, newGame, maxTile, emptyCells } from './logic';

describe('slideRow', () => {
  it('merges a pair once', () => expect(slideRow([2, 2, 0, 0])).toEqual({ row: [4, 0, 0, 0], gained: 4 }));
  it('does not chain-merge in one move', () => expect(slideRow([2, 2, 4, 0]).row).toEqual([4, 4, 0, 0]));
  it('merges two pairs separately', () => expect(slideRow([2, 2, 2, 2])).toEqual({ row: [4, 4, 0, 0], gained: 8 }));
  it('closes gaps', () => expect(slideRow([0, 2, 0, 4]).row).toEqual([2, 4, 0, 0]));
  it('leaves unmergeable rows alone', () => expect(slideRow([2, 4, 2, 4])).toEqual({ row: [2, 4, 2, 4], gained: 0 }));
});

describe('move', () => {
  const b = [
    [2, 0, 0, 2],
    [0, 4, 0, 0],
    [0, 0, 0, 0],
    [2, 0, 0, 2],
  ];
  it('left', () => expect(move(b, 'left').board).toEqual([[4, 0, 0, 0], [4, 0, 0, 0], [0, 0, 0, 0], [4, 0, 0, 0]]));
  it('right', () => expect(move(b, 'right').board).toEqual([[0, 0, 0, 4], [0, 0, 0, 4], [0, 0, 0, 0], [0, 0, 0, 4]]));
  it('up merges columns', () => {
    const r = move(b, 'up');
    expect(r.board[0]).toEqual([4, 4, 0, 4]);
    expect(r.gained).toBe(8);
  });
  it('down', () => expect(move(b, 'down').board[3]).toEqual([4, 4, 0, 4]));
  it('reports moved=false when nothing changes', () => {
    const stuck = [[2, 4, 8, 16], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    expect(move(stuck, 'up').moved).toBe(false);
  });
  it('does not mutate input', () => {
    const copy = b.map(r => r.slice());
    move(b, 'left');
    expect(b).toEqual(copy);
  });
});

describe('spawn / game state', () => {
  it('spawns one tile in an empty cell', () => {
    const next = spawn(emptyBoard(), () => 0);
    expect(emptyCells(next)).toHaveLength(15);
    expect(next[0][0]).toBe(2);
  });
  it('spawns a 4 on high rng', () => expect(maxTile(spawn(emptyBoard(), () => 0.95))).toBe(4));
  it('new game has two tiles', () => expect(emptyCells(newGame())).toHaveLength(14));
  it('full board with no merges cannot move', () => {
    const dead = [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]];
    expect(canMove(dead)).toBe(false);
  });
  it('full board with a merge can move', () => {
    const live = [[2, 2, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]];
    expect(canMove(live)).toBe(true);
  });
});
