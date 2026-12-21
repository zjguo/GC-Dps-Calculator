import { describe, expect, it } from 'vitest';
import { Ctx, DEFAULT_SETTINGS, dps, MAX_ROLLS, Unit, type Target } from '../src/model/model';
import { candidates, emptyLoadout, gearOf, missing, rollsOf, selectionToLoadout, unitFor } from '../src/app/loadout';
import { findOptimal } from '../src/app/optimal';

const UNITS = ['SharpenSuccubus', 'DarkSorceressIII', 'LightningArcherII', 'FlameOgre', 'TownArcher'];
const TARGETS: Target[] = ['ground', 'boss', 'flying', 'bossflying'];

describe('optimal loadout round trip', () => {
  for (const name of UNITS) {
    it(`${name}: the Optimal tab's loadout gives the optimal DPS`, () => {
      const target = TARGETS[UNITS.indexOf(name) % TARGETS.length];
      const rolls = { line: 0.6, rune: 0.5, orb: 0.7 };
      const r = findOptimal({ unit: name, level: 10000, target, settings: DEFAULT_SETTINGS, rolls });
      expect(r).not.toBeNull();
      const base = { weapon: r!.weapon, taLayout: r!.taLayout };
      const u = unitFor(name, base);
      const c = candidates(u);
      const l = selectionToLoadout(r!.sel, c, rolls, base, 'x');
      expect(missing(l, c)).toBe('');
      const ctx = new Ctx(DEFAULT_SETTINGS);
      ctx.weapon = name === 'TownArcher' ? r!.weapon : 'FlameBow';
      // values are shown to 0.1, so allow a small rounding difference
      expect(dps(u, 10000, gearOf(l, c), target, ctx) / r!.dps).toBeCloseTo(1, 2);
      // the roll quality read back from the loadout matches what built it
      const back = rollsOf(l, c, MAX_ROLLS);
      expect(back.line).toBeCloseTo(rolls.line, 1);
      if (c.nRunes && r!.sel.runes.some((x) => x !== 'PoisonStackRune')) expect(back.rune).toBeCloseTo(rolls.rune, 1);
      if (r!.sel.orb) expect(back.orb).toBeCloseTo(rolls.orb, 1);
    });
  }
});

describe('loadouts', () => {
  it('an empty loadout reports every slot missing and adds no gear', () => {
    const u = new Unit('SharpenSuccubus');
    const c = candidates(u);
    const l = emptyLoadout('a');
    expect(missing(l, c)).toBe('6 lines, 4 runes, orb missing');
    expect(gearOf(l, c)).toEqual({});
  });

  it('lines the unit cannot use are left out', () => {
    const u = new Unit('SharpenSuccubus'); // not a bow archer: no Multiple Shot
    const c = candidates(u);
    const l = emptyLoadout('a');
    l.items[0].lines[2] = { stat: 'MultipleShot', value: 1 };
    l.items[0].lines[0] = { stat: 'AttackSpeed', value: 20 };
    expect(gearOf(l, c)).toEqual({ AttackSpeed: 0.2 });
  });
});

describe('status effects', () => {
  it('all three team states on equals the old combined switch', () => {
    const on = new Ctx({ ...DEFAULT_SETTINGS, poisoned: true, slowed: true, frozen: true });
    const off = new Ctx({ ...DEFAULT_SETTINGS, poisoned: false, slowed: false, frozen: false });
    const poisonedOnly = new Ctx({ ...DEFAULT_SETTINGS, poisoned: true, slowed: false, frozen: false });
    const u = new Unit('DarkSorceressIII');
    const g = { DamagePercent: 0.5 };
    const a = dps(u, 1000, g, 'ground', on), b = dps(u, 1000, g, 'ground', off), p = dps(u, 1000, g, 'ground', poisonedOnly);
    expect(a).toBeGreaterThan(p);
    expect(p).toBeGreaterThan(b);
  });
});

describe('optimal orb exclusions', () => {
  it('never picks an excluded orb, and uses none when all are excluded', () => {
    const req = { unit: 'SharpenSuccubus', level: 10000, target: 'ground' as Target, settings: DEFAULT_SETTINGS, rolls: MAX_ROLLS };
    const free = findOptimal(req)!;
    expect(free.sel.orb).toBeTruthy();
    const without = findOptimal({ ...req, excludeOrbs: [free.sel.orb!] })!;
    expect(without.sel.orb).not.toBe(free.sel.orb);
    expect(without.dps).toBeLessThanOrEqual(free.dps);
    const all = candidates(unitFor('SharpenSuccubus')).orbs;
    expect(findOptimal({ ...req, excludeOrbs: all })!.sel.orb).toBeNull();
  });
});
