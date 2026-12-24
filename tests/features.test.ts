import { describe, expect, it } from 'vitest';
import { Ctx, dps, MAX_ROLLS, usesAreaDps, type Target } from '../src/model/model';
import { DEFAULTS } from '../src/app/defaults';
import { candidates, emptyLoadout, gearOf, lineRangeDisplay, markRune, runeOptions, selectionToLoadout, unitFor, type Loadout } from '../src/app/loadout';
import { findOptimal } from '../src/app/optimal';
import { decodeBuild, encodeBuild, type SharedBuild } from '../src/app/share';
import { addShared, roomFor, switchHero, type Saved } from '../src/app/state.svelte';
import { findUpgrades } from '../src/app/upgrades';

const settings = DEFAULTS;
function optimalFor(unit: string, target: Target): Loadout {
  const r = findOptimal({ unit, level: 50000, target, settings, rolls: MAX_ROLLS })!;
  const base = { weapon: r.weapon, taLayout: r.taLayout };
  return selectionToLoadout(r.sel, candidates(unitFor(unit, base)), MAX_ROLLS, base, 'x');
}
function saved(unit: string): Saved {
  const l = emptyLoadout('Loadout 1');
  return { unit, level: 100, flying: false, boss: false, settings: structuredClone(settings), heroes: {}, loadouts: [l], active: l.id, rollSource: 'auto', excludeOrbs: [] };
}

describe('loadouts per hero', () => {
  it('each hero gets its own loadouts and level back', () => {
    const s = saved('SharpenSuccubus');
    s.loadouts[0].orb = { name: 'Agility', value: 40 };
    const mine = JSON.stringify(s.loadouts);
    switchHero(s, 'GoblinRedII');
    expect(s.loadouts).toHaveLength(1);
    expect(s.loadouts[0].orb.name).toBe('');
    expect(s.level).toBe(100);
    s.level = 7;
    s.rollSource = 'max';
    switchHero(s, 'SharpenSuccubus');
    expect(JSON.stringify(s.loadouts)).toBe(mine);
    expect([s.level, s.rollSource]).toEqual([100, 'auto']);
    switchHero(s, 'GoblinRedII');
    expect([s.level, s.rollSource]).toEqual([7, 'max']);
    expect(Object.keys(s.heroes)).toEqual(['SharpenSuccubus']);
  });

  it('a shared loadout never replaces a filled one', { timeout: 60000 }, () => {
    const s = saved('SharpenSuccubus');
    const l = optimalFor('GoblinRedII', 'ground');
    for (let n = 1; n <= 3; n++) {
      expect(roomFor(s, 'GoblinRedII')).toBe(true);
      addShared(s, 'GoblinRedII', 5, l);
      expect(s.loadouts).toHaveLength(n);
      expect(new Set(s.loadouts.map((x) => x.name)).size).toBe(n);
    }
    const before = JSON.stringify(s);
    expect(roomFor(s, 'GoblinRedII')).toBe(false);
    addShared(s, 'GoblinRedII', 5, l);
    expect(JSON.stringify(s)).toBe(before);
    expect(s.heroes.SharpenSuccubus.loadouts).toHaveLength(1);
  });
});

describe('what to upgrade next', () => {
  it.each([['SharpenSuccubus', 'boss'], ['GoblinRedII', 'ground'], ['TownArcher', 'flying'], ['DarkFireSorcerer', 'ground']] as [string, Target][])('every gain is what the model gives after making that change: %s, %s', { timeout: 60000 }, (unit, target) => {
    const l = optimalFor(unit, target);
    l.items[0].lines[0] = { stat: 'DamagePercent', value: 1 };
    l.orb = { name: '', value: null };
    const before = JSON.stringify(l);
    const ups = findUpgrades({ unit, level: 50000, target, settings, loadout: l });
    expect(JSON.stringify(l)).toBe(before);
    expect(ups.some((x) => x.kind === 'orb'), unit).toBe(true);
    expect(ups.some((x) => x.kind === 'line' && x.item === 0 && x.row === 0), unit).toBe(true);
    expect(ups.map((x) => x.gain)).toEqual(ups.map((x) => x.gain).sort((a, b) => b - a));
    const ctx = new Ctx(settings);
    ctx.weapon = unit === 'TownArcher' ? l.weapon : 'FlameBow';
    const u = unitFor(unit, l), c = candidates(u);
    const score = (x: Loadout) => dps(u, 50000, gearOf(x, c), target, ctx, undefined, usesAreaDps(u, target) ? 'area' : 'total');
    for (const up of ups) {
      const n = JSON.parse(before) as Loadout;
      if (up.kind === 'line') n.items[up.item].lines[up.row] = { stat: up.to.key, value: up.to.value };
      else if (up.kind === 'rune') n.items[up.item].runes[up.row] = { rune: up.to.key, value: up.to.value };
      else n.orb = { name: up.to.key, value: up.to.value };
      expect(score(n) / score(l) - 1).toBeCloseTo(up.gain, 9);
    }
  });

  it.each([['GoblinRedII', 'ground'], ['TownArcher', 'boss'], ['DarkLightningWizard', 'boss'], ['TinkerIIIA', 'ground'], ['SharpenSuccubus', 'flying']] as [string, Target][])('following the advice to the end never beats the optimal loadout: %s, %s', { timeout: 60000 }, (unit, target) => {
    const best = optimalFor(unit, target);
    const u = unitFor(unit, best), c = candidates(u);
    const ctx = new Ctx(settings);
    ctx.weapon = unit === 'TownArcher' ? best.weapon : 'FlameBow';
    const score = (x: Loadout) => dps(u, 50000, gearOf(x, c), target, ctx, undefined, usesAreaDps(u, target) ? 'area' : 'total');
    const l = { ...emptyLoadout('x'), weapon: best.weapon, taLayout: best.taLayout };
    for (let step = 0; step < 40; step++) {
      const up = findUpgrades({ unit, level: 50000, target, settings, loadout: l })[0];
      if (!up) break;
      if (up.kind === 'line') l.items[up.item].lines[up.row] = { stat: up.to.key, value: up.to.value };
      else if (up.kind === 'rune') l.items[up.item].runes[up.row] = { rune: up.to.key, value: up.to.value };
      else l.orb = { name: up.to.key, value: up.to.value };
    }
    const ratio = score(l) / score(best);
    expect(ratio, unit).toBeLessThanOrEqual(1.0005); // rolls are shown to 0.1
    expect(ratio, unit).toBeGreaterThan(0.85);
  });

  it('finds nothing worth changing in the optimal loadout, and suggests a better roll of a weak line', { timeout: 60000 }, () => {
    const l = optimalFor('SharpenSuccubus', 'boss');
    const req = { unit: 'SharpenSuccubus', level: 50000, target: 'boss' as Target, settings, loadout: l };
    expect(findUpgrades(req).filter((x) => x.gain > 0.002)).toEqual([]);
    const e = l.items[0].lines[0];
    e.value = lineRangeDisplay(e.stat)[0];
    const ups = findUpgrades(req);
    expect(ups[0]).toMatchObject({ kind: 'line', item: 0, row: 0, from: { key: e.stat }, to: { key: e.stat, value: lineRangeDisplay(e.stat)[1] } });
  });
});

describe('TNT Damage rune', () => {
  it('counts once per item, and is not offered a second time', () => {
    const c = candidates(unitFor('GoblinRedII'));
    const l = emptyLoadout('x');
    const [a, b] = l.items[0].runes;
    Object.assign(a, { rune: 'TNTDamageRune', value: 30 });
    expect(runeOptions(c, 0, 0, l.items[0].runes)).toContain('TNTDamageRune');
    expect(runeOptions(c, 0, 1, l.items[0].runes)).not.toContain('TNTDamageRune');
    expect(runeOptions(c, 0, 1, l.items[0].runes)).toContain('AttackSpeedRune');
    Object.assign(b, { rune: 'TNTDamageRune', value: 50 });
    expect([markRune(c, a, 0, 0, l.items[0].runes), markRune(c, b, 0, 1, l.items[0].runes)]).toEqual(['ok', 'invalid']);
    expect(gearOf(l, c)).toEqual({ TNTDamage: 0.3 });
    for (const e of [a, b]) Object.assign(e, { rune: 'AttackSpeedRune', value: 10 });
    expect(gearOf(l, c)).toEqual({ AttackSpeed: 0.2 });
  });
});

describe('share links', () => {
  const pack = (x: unknown) => '#b=' + btoa(JSON.stringify(x)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const strip = (b: SharedBuild) => ({ ...b, loadout: { ...b.loadout, id: '' } });

  it('gives back the same build', { timeout: 60000 }, () => {
    for (const unit of ['SharpenSuccubus', 'TownArcher']) {
      const loadout = { ...optimalFor(unit, 'boss'), name: 'Mein Größtes ◆' };
      if (unit !== 'TownArcher') loadout.weapon = 'PoisonBow';
      const b: SharedBuild = {
        unit, level: 12345, flying: true, boss: true, loadout,
        settings: { ...structuredClone(settings), resist: 0.5, pwCooldown: 6.67, castleBase: 'BasePoisonCastle', playerSkillLevels: { Damage: 12 }, treasuresOn: { PowerGlove: false }, sharedSand: false },
      };
      const link = encodeBuild(b);
      expect(link).toMatch(/^#b=[\w-]+$/);
      expect(strip(decodeBuild(link)!)).toEqual(strip(b));
    }
  });

  it('rejects broken links and cleans hostile values', () => {
    for (const bad of ['', '#b=', '#b=%%%', '#b=AAAA', pack(null), pack([]), pack({ v: 2, u: 'TownArcher', i: [] }), pack({ v: 1, u: 'constructor', i: [] })]) {
      expect(decodeBuild(bad), bad).toBeNull();
    }
    const b = decodeBuild(pack({
      v: 1, u: 'TownArcher', l: -5, t: 9, w: 'toString', n: 'x'.repeat(500),
      s: { resist: 'a', pwCooldown: 0.00001, darkSkeletonCooldown: 1e-9, archerCount: 1e99, castleBase: '__proto__', nope: 1, playerSkillLevels: { Nope: 3 } },
      i: [[[['constructor', 1], ['CritDamage', 'x'], 5], [['__proto__', 1]]], 7], o: ['valueOf', 3],
    }))!;
    expect(b.level).toBe(1);
    expect(b.loadout.name).toHaveLength(24);
    expect(b.loadout.weapon).toBe('PoisonBow');
    expect(b.loadout.items[0].lines).toEqual([{ stat: '', value: null }, { stat: 'CritDamage', value: null }, { stat: '', value: null }]);
    expect(b.loadout.orb.name).toBe('');
    expect(b.settings).toMatchObject({ resist: 0.85, pwCooldown: 1, darkSkeletonCooldown: 1, archerCount: 1000, castleBase: null, playerSkillLevels: {} });
    expect('nope' in b.settings).toBe(false);
  });
});

describe('Quick Poison', () => {
  const instant = (unit: string, saraQuickPoison: boolean) => {
    const ctx = new Ctx({ ...settings, saraQuickPoison });
    const u = unitFor(unit);
    const out: { b?: { poisonInstant: number | null } } = {};
    const r = dps(u, 50000, gearOf(emptyLoadout('x'), candidates(u)), 'boss', ctx, out as never);
    return { dps: r, instant: out.b!.poisonInstant };
  };

  it('Sara always has her own, whatever the leader setting', () => {
    expect(instant('Sara', false)).toEqual(instant('Sara', true));
    expect(instant('Sara', false).instant).toBeCloseTo(0.6);
  });

  it('other poison units get it only with Sara equipped as leader', () => {
    expect(instant('SharpenSuccubus', true).instant).toBeCloseTo(0.6);
    expect(instant('SharpenSuccubus', false).instant).toBeCloseTo(0.3);
  });
});
