import { describe, it, expect } from 'vitest';
import {
  UPGRADES, newGame, costOf, buy, canBuy, tap, tick, tapPower, cps, offlineEarnings, OFFLINE_CAP_SECONDS,
  prestige, prestigeGain, format, serialize, deserialize, earn, Game,
} from './logic';

const u = (id: string) => UPGRADES.find(x => x.id === id)!;
const withCoins = (coins: number, extra: Partial<Game> = {}): Game => ({ ...newGame(0), coins, total: coins, ...extra });

describe('costs and buying', () => {
  it('first copy costs the base price', () => expect(costOf(u('finger'), 0)).toBe(15));
  it('cost grows 15% per copy (rounded up)', () => expect(costOf(u('finger'), 1)).toBe(18));
  it('cannot buy without enough coins', () => {
    const g = withCoins(14);
    expect(canBuy(g, 'finger')).toBe(false);
    expect(buy(g, 'finger')).toBe(g);
  });
  it('buy deducts coins and adds one', () => {
    const g = buy(withCoins(20), 'finger');
    expect(g.coins).toBe(5);
    expect(g.owned.finger).toBe(1);
  });
  it('unknown id is ignored', () => expect(canBuy(withCoins(1e9), 'nope')).toBe(false));
});

describe('income', () => {
  it('base tap is 1, fingers add power', () => {
    expect(tapPower(newGame(0))).toBe(1);
    expect(tapPower({ ...newGame(0), owned: { finger: 3 } })).toBe(4);
  });
  it('tap adds to coins and total', () => {
    const g = tap(newGame(0));
    expect(g.coins).toBe(1);
    expect(g.total).toBe(1);
  });
  it('auto income per second and tick', () => {
    const g = { ...newGame(0), owned: { helper: 2, mine: 1 } };
    expect(cps(g)).toBe(10);
    expect(tick(g, 0.5).coins).toBe(5);
  });
  it('boost doubles tap and cps', () => {
    const g = { ...newGame(0), owned: { helper: 1 } };
    expect(tapPower(g, true)).toBe(2);
    expect(cps(g, true)).toBe(2);
  });
  it('each star adds 25%', () => expect(tapPower({ ...newGame(0), stars: 4 })).toBe(2));
  it('spending does not reduce lifetime total', () => {
    const g = buy(earn(newGame(0), 100), 'finger');
    expect(g.total).toBe(100);
  });
});

describe('offline', () => {
  const g = { ...newGame(0), owned: { helper: 10 } }; // 10 cps
  it('earns at half rate', () => expect(offlineEarnings(g, 100_000)).toBe(500));
  it('is capped at 2 hours', () => expect(offlineEarnings(g, 10 * 3600 * 1000)).toBe(10 * OFFLINE_CAP_SECONDS * 0.5));
  it('never negative if clock goes back', () => expect(offlineEarnings({ ...g, lastSeen: 5000 }, 1000)).toBe(0));
  it('nothing without auto income', () => expect(offlineEarnings(newGame(0), 1e9)).toBe(0));
});

describe('prestige', () => {
  it('no gain below threshold', () => {
    const g = withCoins(99_999);
    expect(prestigeGain(g)).toBe(0);
    expect(prestige(g)).toBe(g);
  });
  it('sqrt gain, keeps stars, resets run', () => {
    const g: Game = { coins: 5, total: 400_000, owned: { helper: 9 }, stars: 1, lastSeen: 0 };
    expect(prestigeGain(g)).toBe(2);
    const p = prestige(g, 123);
    expect(p.stars).toBe(3);
    expect(p.coins).toBe(0);
    expect(p.total).toBe(0);
    expect(p.owned).toEqual({});
    expect(p.lastSeen).toBe(123);
  });
});

describe('format', () => {
  it.each([
    [0, '0'], [5, '5'], [9.99, '9.9'], [42.9, '42'], [999, '999'],
    [1000, '1K'], [1234, '1.2K'], [999_999, '999.9K'], [1_500_000, '1.5M'], [2e9, '2B'], [3e12, '3T'],
  ])('%s -> %s', (n, s) => expect(format(n)).toBe(s));
  it('huge numbers fall back to exponent', () => expect(format(1e30)).toBe('1.00e+30'));
  it('bad input is 0', () => { expect(format(NaN)).toBe('0'); expect(format(-5)).toBe('0'); });
});

describe('save/load', () => {
  it('round-trips', () => {
    const g: Game = { coins: 12.5, total: 99, owned: { helper: 3 }, stars: 2, lastSeen: 777 };
    expect(deserialize(serialize(g), 1)).toEqual(g);
  });
  it('garbage gives a fresh game', () => {
    expect(deserialize('{nope', 5)).toEqual(newGame(5));
    expect(deserialize(null, 5)).toEqual(newGame(5));
  });
  it('rejects tampered values', () => {
    const g = deserialize(JSON.stringify({ coins: -5, total: 'x', owned: { helper: -2, mine: 1.5, bank: 3, fake: 9 }, stars: -1 }), 9);
    expect(g.coins).toBe(0);
    expect(g.owned).toEqual({ bank: 3 });
    expect(g.stars).toBe(0);
    expect(g.lastSeen).toBe(9);
  });
});
