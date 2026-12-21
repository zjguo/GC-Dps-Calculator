import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Ctx, Unit, appUnits, dps, optimize, statSources, townArcher, type Breakdown, type Settings, type Source, type Target,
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

describe('optimize', () => {
  it(`matches ${optCases.length} reference cases`, { timeout: 300000 }, () => {
    const bad: string[] = [];
    for (const c of optCases) {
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
