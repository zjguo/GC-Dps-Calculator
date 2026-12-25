import { describe, expect, it } from 'vitest';
import { archerUpgradeGold, formatGold, goldToLevel, levelForGold, parseGold, unitUpgradeGold } from '../src/app/gold';

// The game's formulas, written out again as plain loops to check the closed-form totals.
const unitStep = (L: number) =>
  L <= 199 ? 250 * L * (Math.floor(L / 20) + 1) : Math.trunc(L * 10000 * (L <= 5000 ? 0.3 : L <= 9999 ? 0.4 : 0.5));
const archerStep = (L: number) => L * Math.min(1000, 25 * (Math.floor(L / 15) + 1));
const loopTotal = (step: (l: number) => number, level: number) => {
  let t = 0;
  for (let l = 1; l < level; l++) t += step(l);
  return t;
};

describe('upgrade gold per level', () => {
  it('heroes, towers and leaders', () => {
    expect(unitUpgradeGold(1)).toBe(250);
    expect(unitUpgradeGold(19)).toBe(4750);
    expect(unitUpgradeGold(20)).toBe(10000);
    expect(unitUpgradeGold(199)).toBe(497500);
    expect(unitUpgradeGold(200)).toBe(600000);
    expect(unitUpgradeGold(5000)).toBe(15000000);
    expect(unitUpgradeGold(5001)).toBe(20004000);
    expect(unitUpgradeGold(9999)).toBe(39996000);
    expect(unitUpgradeGold(10000)).toBe(50000000);
  });
  it('town archer', () => {
    expect(archerUpgradeGold(1)).toBe(25);
    expect(archerUpgradeGold(14)).toBe(350);
    expect(archerUpgradeGold(15)).toBe(750);
    expect(archerUpgradeGold(584)).toBe(584 * 975);
    expect(archerUpgradeGold(585)).toBe(585000);
    expect(archerUpgradeGold(100000)).toBe(1e8);
  });
});

describe('total gold from level 1', () => {
  it('matches a level-by-level sum for every kind', () => {
    for (const L of [1, 2, 20, 21, 199, 200, 201, 584, 585, 586, 5000, 5001, 5002, 9999, 10000, 10001, 54321]) {
      expect(goldToLevel('Hero', L)).toBe(loopTotal(unitStep, L));
      expect(goldToLevel('Tower', L)).toBe(loopTotal(unitStep, L));
      expect(goldToLevel('Leader', L)).toBe(loopTotal(unitStep, L));
      expect(goldToLevel('TownArcher', L)).toBe(loopTotal(archerStep, L));
    }
  });
});

describe('level from gold', () => {
  it('is the highest level the gold fully pays for', () => {
    for (const kind of ['Hero', 'TownArcher'] as const) {
      for (const L of [2, 20, 200, 585, 5001, 10000, 50000, 235185]) {
        const g = goldToLevel(kind, L);
        expect(levelForGold(kind, g)).toBe(L);
        expect(levelForGold(kind, g - 1)).toBe(L - 1);
      }
    }
    expect(levelForGold('Hero', 0)).toBe(1);
    expect(levelForGold('Hero', 249)).toBe(1);
    expect(levelForGold('Hero', 250)).toBe(2);
  });
});

describe('gold text', () => {
  it('reads plain numbers, exponents and suffixes', () => {
    expect(parseGold('1,000,000')).toBe(1e6);
    expect(parseGold('6.25T')).toBe(6.25e12);
    expect(parseGold('6.25t')).toBe(6.25e12);
    expect(parseGold('1.5e12')).toBe(1.5e12);
    expect(parseGold('2 B')).toBe(2e9);
    expect(parseGold('abc')).toBeNaN();
    expect(parseGold('')).toBeNaN();
  });
  it('formats so it reads back', () => {
    expect(formatGold(6.25e12)).toBe('6.25T');
    expect(formatGold(999)).toBe('999');
    expect(parseGold(formatGold(123456789))).toBe(123457000);
  });
});
