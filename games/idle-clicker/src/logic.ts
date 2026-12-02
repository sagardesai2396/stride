// Pure idle-clicker rules (no DOM) so they can be unit-tested.
export type Kind = 'tap' | 'auto';
export interface Upgrade { id: string; name: string; emoji: string; kind: Kind; baseCost: number; power: number }

export const UPGRADES: Upgrade[] = [
  { id: 'finger',  name: 'Strong Finger', emoji: '👆', kind: 'tap',  baseCost: 15,      power: 1 },
  { id: 'helper',  name: 'Helper',        emoji: '🧑‍🔧', kind: 'auto', baseCost: 50,      power: 1 },
  { id: 'gloves',  name: 'Power Gloves',  emoji: '🥊', kind: 'tap',  baseCost: 1_000,   power: 8 },
  { id: 'mine',    name: 'Gold Mine',     emoji: '⛏️', kind: 'auto', baseCost: 500,     power: 8 },
  { id: 'factory', name: 'Factory',       emoji: '🏭', kind: 'auto', baseCost: 5_000,   power: 50 },
  { id: 'bank',    name: 'Bank',          emoji: '🏦', kind: 'auto', baseCost: 60_000,  power: 400 },
  { id: 'rocket',  name: 'Rocket',        emoji: '🚀', kind: 'auto', baseCost: 800_000, power: 3_000 },
];

export const COST_GROWTH = 1.15;
export const BOOST_FACTOR = 2;
export const BOOST_SECONDS = 60;
export const OFFLINE_CAP_SECONDS = 2 * 60 * 60; // 2 hours
export const OFFLINE_RATE = 0.5;                // rewarded ad doubles this to 1.0
export const STAR_BONUS = 0.25;                 // +25% income per star
export const PRESTIGE_DIVISOR = 100_000;

export interface Game {
  coins: number;
  total: number;                 // coins earned in this run (drives prestige)
  owned: Record<string, number>;
  stars: number;
  lastSeen: number;              // ms epoch, used for offline earnings
}

export const newGame = (now = Date.now()): Game => ({ coins: 0, total: 0, owned: {}, stars: 0, lastSeen: now });

export const ownedOf = (g: Game, id: string): number => g.owned[id] ?? 0;
export const costOf = (u: Upgrade, owned: number): number => Math.ceil(u.baseCost * COST_GROWTH ** owned);
export const multiplier = (g: Game): number => 1 + STAR_BONUS * g.stars;

const sum = (g: Game, kind: Kind): number =>
  UPGRADES.filter(u => u.kind === kind).reduce((s, u) => s + ownedOf(g, u.id) * u.power, 0);

export const tapPower = (g: Game, boost = false): number =>
  (1 + sum(g, 'tap')) * multiplier(g) * (boost ? BOOST_FACTOR : 1);
export const cps = (g: Game, boost = false): number =>
  sum(g, 'auto') * multiplier(g) * (boost ? BOOST_FACTOR : 1);

export const earn = (g: Game, amount: number): Game => ({ ...g, coins: g.coins + amount, total: g.total + amount });
export const tap = (g: Game, boost = false): Game => earn(g, tapPower(g, boost));
export const tick = (g: Game, dtSeconds: number, boost = false): Game => earn(g, cps(g, boost) * dtSeconds);

export function nextCost(g: Game, id: string): number | null {
  const u = UPGRADES.find(x => x.id === id);
  return u ? costOf(u, ownedOf(g, id)) : null;
}
export function canBuy(g: Game, id: string): boolean {
  const c = nextCost(g, id);
  return c !== null && g.coins >= c;
}
export function buy(g: Game, id: string): Game {
  if (!canBuy(g, id)) return g;
  const c = nextCost(g, id) as number;
  return { ...g, coins: g.coins - c, owned: { ...g.owned, [id]: ownedOf(g, id) + 1 } };
}

/** Coins earned while the player was away (no boost, capped, reduced rate). */
export function offlineEarnings(g: Game, now: number): number {
  const seconds = Math.min(Math.max((now - g.lastSeen) / 1000, 0), OFFLINE_CAP_SECONDS);
  return cps(g) * seconds * OFFLINE_RATE;
}

export const prestigeGain = (g: Game): number => Math.floor(Math.sqrt(g.total / PRESTIGE_DIVISOR));
export function prestige(g: Game, now = Date.now()): Game {
  const gain = prestigeGain(g);
  if (gain < 1) return g;
  return { ...newGame(now), stars: g.stars + gain };
}

const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
export function format(n: number): string {
  if (!Number.isFinite(n) || n < 0) n = 0;
  if (n < 1000) return n < 10 ? String(Math.floor(n * 10) / 10) : String(Math.floor(n));
  let v = n, tier = 0;
  while (v >= 1000 && tier < SUFFIX.length - 1) { v /= 1000; tier++; }
  if (v >= 1000) return n.toExponential(2);
  return `${Math.floor(v * 10) / 10}${SUFFIX[tier]}`;
}

export const serialize = (g: Game): string => JSON.stringify(g);

const num = (x: unknown, fallback = 0): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : fallback);

/** Tolerant loader: bad or missing data gives a fresh game, never throws. */
export function deserialize(raw: string | null, now = Date.now()): Game {
  if (!raw) return newGame(now);
  try {
    const d = JSON.parse(raw) as Partial<Game>;
    const owned: Record<string, number> = {};
    for (const u of UPGRADES) {
      const n = (d.owned ?? {})[u.id];
      if (typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 100_000) owned[u.id] = n;
    }
    return {
      coins: num(d.coins), total: Math.max(num(d.total), num(d.coins)),
      owned, stars: Math.floor(num(d.stars)), lastSeen: num(d.lastSeen, now),
    };
  } catch { return newGame(now); }
}
