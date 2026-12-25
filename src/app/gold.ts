// Upgrade gold: how much gold a level costs, and which level a gold total buys.
// Costs follow the game code (Grow Castle 1.51.10 and 1.51.11):
//   Heroes, towers and leaders, Units.Data.GetUpgradeGold(L), gold for L -> L+1:
//     L <= 199: 250 * L * (L / 20 + 1); then L * 10000 * Price2, Price2 = 0.3 (L <= 5000), 0.4 (L <= 9999), 0.5.
//     The only branches are on the unit's price type (crystal units cost no gold) and its max level, never on its kind.
//     Every unit the calculator offers is gold-priced with no max level, so the one formula covers them all.
//   Town archer, Archer.CalcLevelUpPrice(L): L * min(1000, 25 * (L / 15 + 1)).
// Totals count every upgrade from level 1, not the price of buying the unit.
import type { UnitKind } from '../model/model';

/** Gold for one hero, tower or leader upgrade, level L -> L+1. */
export function unitUpgradeGold(level: number): number {
  const L = Math.floor(level);
  if (L <= 199) return 250 * L * (Math.floor(L / 20) + 1);
  return Math.trunc(L * 10000 * (L <= 5000 ? 0.3 : L <= 9999 ? 0.4 : 0.5));
}

/** Gold for one town archer upgrade, level L -> L+1. */
export function archerUpgradeGold(level: number): number {
  const L = Math.floor(level);
  return L * Math.min(1000, 25 * (Math.floor(L / 15) + 1));
}

/** k * (a + (a+1) + ... + b). */
const linear = (k: number, a: number, b: number) => (b < a ? 0 : (k * (a + b) * (b - a + 1)) / 2);

function loopSum(cost: (l: number) => number, a: number, b: number): number {
  let t = 0;
  for (let l = a; l <= b; l++) t += cost(l);
  return t;
}

/** Total gold from level 1 up to `level` (upgrades 1 -> 2 through level-1 -> level). */
export function goldToLevel(kind: UnitKind, level: number): number {
  const top = Math.floor(level) - 1; // last upgrade paid for
  if (top < 1) return 0;
  if (kind === 'TownArcher') {
    // the per-level price stops growing at 1000 * L from level 585 (585 / 15 + 1 = 40)
    return loopSum(archerUpgradeGold, 1, Math.min(top, 584)) + linear(1000, 585, top);
  }
  return loopSum(unitUpgradeGold, 1, Math.min(top, 199))
    + linear(3000, 200, Math.min(top, 5000))
    + linear(4000, 5001, Math.min(top, 9999))
    + linear(5000, 10000, top);
}

/** The highest level a gold total reaches from level 1 (at least 1). */
export function levelForGold(kind: UnitKind, gold: number): number {
  if (!(gold > 0)) return 1;
  let lo = 1;
  let hi = 2;
  while (goldToLevel(kind, hi) <= gold) {
    lo = hi;
    hi *= 2;
    if (hi > 1e9) return lo;
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (goldToLevel(kind, mid) <= gold) lo = mid;
    else hi = mid;
  }
  return lo;
}

const SUFFIX: [string, number][] = [['Q', 1e15], ['T', 1e12], ['B', 1e9], ['M', 1e6], ['K', 1e3]];

/** Read a gold amount: plain digits (commas and spaces allowed), 1e12, or a K/M/B/T/Q suffix like 6.25T. NaN if unreadable. */
export function parseGold(text: string): number {
  const t = text.replace(/[,\s_]/g, '').toUpperCase();
  const m = /^(\d+(?:\.\d*)?|\.\d+)(?:E([+-]?\d+))?([KMBTQ])?$/.exec(t);
  if (!m) return NaN;
  const mult = m[3] ? SUFFIX.find(([s]) => s === m[3])![1] : 1;
  return Number(m[1] + (m[2] !== undefined ? `e${m[2]}` : '')) * mult;
}

/** Short gold text that parseGold reads back, e.g. 6.25T (up to 3 decimals). */
export function formatGold(gold: number): string {
  for (const [s, d] of SUFFIX) {
    if (gold >= d) return `${Number((gold / d).toFixed(3))}${s}`;
  }
  return String(Math.round(gold));
}
