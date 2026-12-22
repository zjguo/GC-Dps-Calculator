import { describe, expect, it } from 'vitest';
import { Ctx, DEFAULT_SETTINGS, dps, gearDict, itemCooldownOk, MAX_ROLLS, optimize, Unit, type Target } from '../src/model/model';
import { DEFAULTS } from '../src/app/defaults';
import {
  candidates, emptyLoadout, gearOf, markLine, missing, rollsOf, rowOptions, selectionToLoadout, shapeOf, unitFor,
} from '../src/app/loadout';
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

describe('area units', () => {
  it('Optimal has the highest Area DPS, and reports total DPS separately', { timeout: 60000 }, () => {
    for (const unit of ['PoseidonBII', 'MechanicRambo', 'IceSorceressIII']) {
      const u = new Unit(unit);
      const r = findOptimal({ unit, level: 10000, target: 'ground', settings: DEFAULT_SETTINGS, rolls: MAX_ROLLS })!;
      const ctx = new Ctx(DEFAULT_SETTINGS);
      ctx.weapon = 'FlameBow';
      const total = optimize(u, 10000, 'ground', ctx, MAX_ROLLS);
      const g = gearDict(total.sel.lines, total.sel.specials, total.sel.runes, total.sel.orb, MAX_ROLLS);
      expect(r.stats!.aoe, unit).toBeGreaterThanOrEqual(dps(u, 10000, g, 'ground', ctx, undefined, 'area') * (1 - 1e-9));
      expect(r.dps, unit).toBeCloseTo(r.stats!.basic + r.stats!.active, 3);
      expect(r.dps, unit).toBeLessThanOrEqual(total.dps * (1 + 1e-9));
    }
  });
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

describe('Cooldown % and Cooldown -s on one item', () => {
  it('two Cooldown % lines are fine, but not with a Cooldown -s line', () => {
    const c = candidates(unitFor('DarkFireSorcerer'));
    const shape = shapeOf(c);
    const two = [{ stat: 'Cooldown', value: 9 }, { stat: 'Cooldown', value: 9 }, { stat: '', value: null }];
    expect(rowOptions(c, shape, 1, two)).toContain('Cooldown');
    expect(rowOptions(c, shape, 2, two)).toContain('Cooldown');
    expect(rowOptions(c, shape, 2, two)).not.toContain('CooldownInt');
    const withFlat = [{ stat: 'Cooldown', value: 9 }, { stat: '', value: null }, { stat: 'CooldownInt', value: 2 }];
    expect(rowOptions(c, shape, 1, withFlat)).not.toContain('Cooldown');
    const bad = [{ stat: 'Cooldown', value: 9 }, { stat: 'Cooldown', value: 9 }, { stat: 'CooldownInt', value: 2 }];
    expect(markLine(c, shape, 0, bad[0], bad)).toBe('ok');
    expect(markLine(c, shape, 2, bad[2], bad)).toBe('invalid');
    // Copy to new loadout keeps the Cooldown % lines away from the item with the Cooldown -s line
    const l = selectionToLoadout({ lines: ['CritDamage', 'CritDamage', 'Cooldown', 'Cooldown'], specials: ['CooldownInt', 'Cooldown'], runes: [], orb: null },
      c, MAX_ROLLS, { weapon: '', taLayout: 'lines' }, 'x');
    for (const it of l.items) expect(itemCooldownOk(it.lines.map((e) => e.stat))).toBe(true);
  });

  it('the optimizer never needs a Cooldown -s line next to two Cooldown % lines', { timeout: 120000 }, () => {
    const ctx = new Ctx(DEFAULTS);
    for (const k of ['DarkFireSorcerer', 'DarkLightningWizard', 'IceSorceressIII', 'MechanicRambo']) {
      const u = new Unit(k);
      const r = optimize(u, 50000, 'boss', ctx, MAX_ROLLS);
      const l = selectionToLoadout(r.sel, candidates(u), MAX_ROLLS, { weapon: '', taLayout: 'lines' }, 'x');
      for (const it of l.items) expect(itemCooldownOk(it.lines.map((e) => e.stat)), k).toBe(true);
    }
  });
});
