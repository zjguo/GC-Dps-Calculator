import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Ctx, DEFAULT_SETTINGS, Unit, aoeArea, appUnits, candidates, dps, optimize, skillMax, statSources, townArcher, tskill, usesAreaDps, type Breakdown, type Settings, type Source, type Target,
} from '../src/model/model';

const fx = (name: string) => JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf-8'));
const settings: Settings[] = fx('settings.json');
const dpsCases = fx('dps.json');
const optCases = fx('optimize.json');
const TOL = 1e-4; // 0.01 %

const ctxs = settings.map((s) => new Ctx(s));

function unitFor(c: { unit: string; weapon: string | null; layout?: [number, number, number] | null }, ctx: Ctx): Unit {
  ctx.weapon = c.weapon ?? 'FlameBow';
  return c.unit === 'TownArcher' ? townArcher(c.weapon!, c.layout ?? null) : new Unit(c.unit);
}

function close(actual: number, expected: number): boolean {
  if (expected === 0) return Math.abs(actual) < 1e-9;
  return Math.abs(actual - expected) / Math.abs(expected) <= TOL;
}

describe('unit list', () => {
  it('matches the reference', () => {
    expect(appUnits()).toEqual(fx('units.json'));
  });
});

describe('dps', () => {
  it(`matches ${dpsCases.length} reference cases within 0.01%`, { timeout: 60000 }, () => {
    const bad: string[] = [];
    for (const c of dpsCases) {
      const ctx = ctxs[c.variant];
      const u = unitFor(c, ctx);
      const out: { b?: Breakdown } = {};
      const v = dps(u, c.level, c.gear, c.target as Target, ctx, out);
      if (!close(v, c.dps)) {
        const diffs = c.stats
          ? Object.entries(c.stats).filter(([k, e]) => typeof e === 'number' && !close((out.b as never)[k], e as number))
            .map(([k, e]) => `${k}: ${(out.b as never)[k]} vs ${e}`).join('; ')
          : '';
        bad.push(`v${c.variant} ${c.unit}/${c.weapon} L${c.level} ${c.target}: ${v} vs ${c.dps}  ${diffs}`);
      }
    }
    expect(bad.slice(0, 15)).toEqual([]);
  });
});

// The optimizer cases are slow (a full Optimal search each). `npm test` checks every third one;
// `npm run test:full` checks them all.
const FULL = import.meta.env.MODE === 'full';
const optSample = FULL ? optCases : optCases.filter((_: unknown, i: number) => i % 3 === 0);

describe('optimize', () => {
  it(`matches ${optSample.length} of ${optCases.length} reference cases`, { timeout: 300000 }, () => {
    const bad: string[] = [];
    for (const c of optSample) {
      const ctx = ctxs[c.variant];
      const u = unitFor(c, ctx);
      const [line, rune, orb] = c.rolls;
      const r = optimize(u, c.level, c.target as Target, ctx, { line, rune, orb });
      if (!close(r.dps, c.dps)) {
        bad.push(`v${c.variant} ${c.unit}/${c.weapon} ${c.target}: ${r.dps} vs ${c.dps} `
          + `${JSON.stringify(r.sel)} vs ${JSON.stringify(c.selection)}`);
      }
    }
    expect(bad.slice(0, 15)).toEqual([]);
  });
});

describe('stat sources', () => {
  it('every source list adds up to the breakdown dps() reports', { timeout: 60000 }, () => {
    const sum = (xs: Source[]) => xs.reduce((s, x) => s + x.value, 0);
    const bad: string[] = [];
    for (const c of dpsCases) {
      const ctx = ctxs[c.variant];
      const u = unitFor(c, ctx);
      const out: { b?: Breakdown } = {};
      dps(u, c.level, c.gear, c.target as Target, ctx, out);
      const b = out.b;
      if (!b) continue;
      const s = statSources(u, c.level, [{ label: 'Gear', gear: c.gear }], c.target as Target, ctx);
      const more = s.more.filter((x) => !x.add).reduce((p, x) => p * x.value, 1) + sum(s.more.filter((x) => x.add));
      const got = { atk: sum(s.atk), inc: sum(s.inc), more, cc: Math.min(sum(s.cc), 1), cd: sum(s.cd), as: sum(s.as) };
      const want = { atk: b.atk, inc: b.inc + b.boss + b.fly, more: b.more, cc: b.cc, cd: b.cd, as: b.as_inc };
      for (const k of Object.keys(want) as (keyof typeof want)[]) {
        if (Math.abs(got[k] - want[k]) > 1e-9 * Math.max(1, Math.abs(want[k]))) bad.push(`v${c.variant} ${c.unit} ${c.target} ${k}: ${got[k]} vs ${want[k]}`);
      }
    }
    expect(bad.slice(0, 15)).toEqual([]);
  });
});

describe('skill DPS parts', () => {
  it('add up to Skill DPS in every reference case', { timeout: 60000 }, () => {
    const bad: string[] = [];
    for (const c of dpsCases) {
      const ctx = ctxs[c.variant];
      const out: { b?: Breakdown } = {};
      dps(unitFor(c, ctx), c.level, c.gear, c.target as Target, ctx, out);
      if (!out.b) continue;
      const sum = out.b!.skillParts.reduce((t, p) => t + p.value, 0);
      if (!close(sum, out.b!.active)) bad.push(`${c.unit} ${c.target}: ${sum} vs ${out.b!.active}`);
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('multi-target damage is part of Skill DPS, and only chains, bolts and Shadow Attack have it', { timeout: 60000 }, () => {
    const bad: string[] = [];
    const seen = new Set<string>();
    for (const c of dpsCases) {
      const ctx = ctxs[c.variant];
      const u = unitFor(c, ctx);
      const out: { b?: Breakdown } = {};
      dps(u, c.level, c.gear, c.target as Target, ctx, out);
      if (!out.b) continue;
      const { multi, active } = out.b;
      const chains = u.active === 'LightningArrow' || u.active === 'ShadowAttack' || u.auto.name === 'AutoThunderBolts' || (u.weapon === 'Lightning' && u.passives.includes('ChainLightning'));
      if (multi < 0 || multi > active * (1 + 1e-9) || (!chains && multi !== 0)) bad.push(`${c.unit} ${c.target}: ${multi} of ${active}`);
      if (multi > 0) seen.add(c.unit);
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(seen.size).toBeGreaterThan(0);
  });

  it('area skill damage adds to the skill value, for area skills only', () => {
    const ctx = ctxs[0];
    ctx.weapon = 'FlameBow';
    const area = new Unit('DarkFireSorcerer');
    const other = new Unit('DarkRogueII');
    const run = (u: Unit, g: Record<string, number>) => { const o: { b?: Breakdown } = {}; dps(u, 10000, g, 'boss', ctx, o); return o.b!.active; };
    // Meteor's value is 7 plus the tree's bonus; +100% makes it 1 more, not double
    const value = skillMax('Meteor') + tskill('Meteor', 2);
    expect(run(area, { AreaSkillDamage: 1 }) / run(area, {})).toBeCloseTo((value + 1) / value, 6);
    const poseidon = new Unit('PoseidonBII');
    expect(run(poseidon, { AreaSkillDamage: 2 }) / run(poseidon, {})).toBeCloseTo(11 / 9, 6);
    // Goblin's TNT is a basic attack: 2.5 + 0.2 from the tree
    const tnt = (g: Record<string, number>) => { const o: { b?: Breakdown } = {}; dps(new Unit('GoblinRedII'), 10000, g, 'boss', ctx, o); return o.b!.basic; };
    expect(tnt({ AreaSkillDamage: 1 }) / tnt({})).toBeCloseTo(3.7 / 2.7, 6);
    for (const k of ['DarkAssassin', 'GoblinRedII', 'PoseidonBII', 'DarkFireSorcerer']) expect(candidates(new Unit(k)).red, k).toContain('AreaSkillDamage');
    for (const k of ['SharpenSuccubus', 'DarkRogueII', 'ThunderZeus2']) expect(candidates(new Unit(k)).red, k).not.toContain('AreaSkillDamage');
    expect(run(other, { AreaSkillDamage: 1 })).toBeCloseTo(run(other, {}), 6);
  });
});

describe('Area DPS', () => {
  const run = (name: string, target: Target = 'ground', st: Partial<Settings> = {}) => {
    const ctx = new Ctx({ ...DEFAULT_SETTINGS, ...st });
    ctx.weapon = 'FlameBow';
    const o: { b?: Breakdown } = {};
    dps(new Unit(name), 10000, {}, target, ctx, o);
    return o.b!;
  };

  it('skill areas: shape grown by the monster radius, cut to the lane height', () => {
    expect(aoeArea('TNT')).toBeCloseTo(1.87 * 1.25, 9);
    expect(aoeArea('WaterSpear')).toBeCloseTo(1.40, 2);
    expect(aoeArea('Blizzard')).toBeCloseTo(1.65 * 1.05, 9);
    expect(aoeArea('Slash')).toBeCloseTo(11.25, 9);
    expect(aoeArea('DrillBurst')).toBeNull();
  });

  it('is single-target DPS of the skill x (1 + density x area)', () => {
    for (const density of [0, 1.5, 3]) {
      const b = run('DarkFireSorcerer', 'ground', { monsterDensity: density });
      expect(b.aoeParts.map((p) => p.skill)).toEqual(['Meteor']);
      expect(b.aoeParts[0].single / b.active).toBeCloseTo(1, 9);
      expect(b.aoe / (b.active * (1 + density * aoeArea('Meteor')!))).toBeCloseTo(1, 9);
    }
  });

  it('covers basic attacks and fixed target counts', () => {
    const goblin = run('GoblinRedII');
    expect(goblin.aoeParts[0].single / (goblin.basic + goblin.active)).toBeCloseTo(1, 9);
    const poseidon = run('PoseidonBII');
    expect(Object.fromEntries(poseidon.aoeParts.map((p) => [p.skill, p.area === null ? p.factor : null]))).toEqual({ WaterSlash: 6, WaterSpear: null });
  });

  it('counts poison on the AoE hits', () => {
    const b = run('Viper');
    const direct = b.basic + b.active - b.poison;
    expect(b.poison).toBeGreaterThan(0);
    expect(b.aoeParts[0].single / ((b.active - b.poison) * (1 + b.poison / direct))).toBeCloseTo(1, 9);
  });

  it('averages over timed buffs like DPS does', () => {
    const b = run('Cannon', 'ground', { stoneCooldown: 10, pwCooldown: 0 });
    expect(b.aoeParts[0].single / b.basic).toBeCloseTo(1, 9);
    expect(b.aoe / b.aoeParts[0].dps).toBeCloseTo(1, 9);
  });

  it('is 0 for units without an area skill, and against bosses and flyers', () => {
    for (const u of ['SharpenSuccubus', 'DarkRogueII', 'DarkLightningWizard', 'Thor']) expect(run(u).aoe, u).toBe(0);
    for (const t of ['boss', 'flying', 'bossflying'] as Target[]) expect(run('DarkFireSorcerer', t).aoe).toBe(0);
  });
});

describe('Area DPS objective', () => {
  it('usesAreaDps picks exactly the units that have Area DPS', () => {
    const ctx = new Ctx(DEFAULT_SETTINGS);
    ctx.weapon = 'FlameBow';
    for (const k of appUnits()) {
      const u = new Unit(k);
      for (const t of ['ground', 'boss', 'flying', 'bossflying'] as Target[]) {
        const o: { b?: Breakdown } = {};
        dps(u, 10000, {}, t, ctx, o);
        if (o.b) expect(usesAreaDps(u, t), `${k} ${t}`).toBe(o.b.aoe > 0);
        expect(dps(u, 10000, {}, t, ctx, undefined, 'area'), `${k} ${t}`).toBeCloseTo(o.b?.aoe ?? 0, 6);
      }
    }
  });
});

describe('Shadow Attack', () => {
  it('hits 10 enemies on waves, one of them the main target, and one enemy on bosses', () => {
    const ctx = new Ctx(DEFAULT_SETTINGS);
    ctx.weapon = 'FlameBow';
    const run = (t: Target) => { const o: { b?: Breakdown } = {}; const v = dps(new Unit('DarkRogueII'), 10000, {}, t, ctx, o); return { v, b: o.b! }; };
    const g = run('ground'), b = run('boss');
    expect(b.b.multi).toBe(0);
    expect((g.v - g.b.multi) / b.v).toBeCloseTo(1, 9); // the main target takes the same damage
    expect(g.b.skillHits).toBe(10);
    expect(g.b.multi).toBeGreaterThan(0);
  });
});

describe('timed team buffs', () => {
  it('average DPS over the buff up-time', () => {
    const base = { ...settings[0], pwCooldown: 0 };
    const at = (st: Partial<Settings>, u: () => Unit) => { const c = new Ctx({ ...base, ...st }); c.weapon = 'FlameBow'; return [c, u()] as const; };
    // Stone at a 10 s cooldown, 5 s duration, no Hourglass: up half the time
    const [c10, cannon] = at({ stoneCooldown: 10 }, () => new Unit('Cannon'));
    const [cOn] = at({ stoneCooldown: 5 }, () => new Unit('Cannon'));
    const [cOff] = at({ stoneCooldown: 0 }, () => new Unit('Cannon'));
    expect(c10.stoneUp).toBeCloseTo(0.5, 9);
    const v = (c: Ctx) => dps(cannon, 10000, {}, 'ground', c);
    expect(v(c10)).toBeCloseTo((v(cOn) + v(cOff)) / 2, 3);
    expect(v(cOn)).toBeGreaterThan(v(cOff));
    // Pointed Bone at 10 s on the town archer: same rule
    const ta = () => townArcher('FlameBow', null);
    const [p10] = at({ darkSkeletonCooldown: 10 }, ta);
    const [p5] = at({ darkSkeletonCooldown: 5 }, ta);
    const [pOff] = at({ darkSkeletonCooldown: 1e9 }, ta);
    const u = ta();
    const w = (c: Ctx) => dps(u, 10000, {}, 'ground', c);
    expect(w(p10)).toBeCloseTo((w(p5) + w(pOff)) / 2, 0);
  });
});
