// Loadouts as the player enters them, and their conversion to the model's gear totals.
import { ITEMS, ITEMSTATS, ORBS } from '../model/data';
import {
  addOrb, candidates, itemCooldownOk, lineRange, orbVal, runeRange, runeVal, statLine, townArcher, Unit, WEAPON_ONLY_RUNES,
  type Candidates, type Gear, type GearPart, type Rolls, type Selection,
} from '../model/model';
import { orbName } from './names';

export interface LineEntry { stat: string; value: number | null }
export interface RuneEntry { rune: string; value: number | null }
export interface ItemEntry { lines: LineEntry[]; runes: RuneEntry[] }
export type TaLayout = 'lines' | 'runes';

export interface Loadout {
  id: string;
  name: string;
  weapon: string; // town archer only
  taLayout: TaLayout; // town archer only: 3 lines + 1 rune, or 2 lines + 2 runes per item
  items: ItemEntry[];
  orb: { name: string; value: number | null };
}

export const MAX_LINES = 3;
export const MAX_RUNES = 2;

export function emptyItem(): ItemEntry {
  return {
    lines: Array.from({ length: MAX_LINES }, () => ({ stat: '', value: null })),
    runes: Array.from({ length: MAX_RUNES }, () => ({ rune: '', value: null })),
  };
}

let idSeq = 0;
export function newId(): string {
  return `l${Date.now().toString(36)}${(idSeq++).toString(36)}`;
}

export function emptyLoadout(name: string): Loadout {
  return { id: newId(), name, weapon: 'PoisonBow', taLayout: 'lines', items: [emptyItem(), emptyItem()], orb: { name: '', value: null } };
}

export function cloneLoadout(l: Loadout, name: string): Loadout {
  return { ...(JSON.parse(JSON.stringify(l)) as Loadout), id: newId(), name };
}

// ---------------------------------------------------------------- unit / slot shape
export const TA_LAYOUT: Record<TaLayout, [number, number, number]> = { lines: [4, 2, 2], runes: [4, 0, 4] };

export function unitFor(unitName: string, l?: Pick<Loadout, 'weapon' | 'taLayout'>): Unit {
  if (unitName === 'TownArcher') {
    const lay = l?.taLayout ?? 'lines';
    return townArcher(l?.weapon ?? 'PoisonBow', lay === 'runes' ? TA_LAYOUT.runes : null);
  }
  return new Unit(unitName);
}

export interface Shape { lines: number; redRow: number | null; runes: number }

/** Slots per item: the model's totals split over the 2 items. */
export function shapeOf(c: Candidates): Shape {
  const lines = (c.nLines + c.nSpecial) / 2;
  return { lines, redRow: c.nSpecial ? lines - 1 : null, runes: c.nRunes / 2 };
}

/** Stats a line row may hold. The row that takes the 3rd line also offers red stats. */
export function rowStats(c: Candidates, shape: Shape, row: number): string[] {
  return row === shape.redRow ? c.third : c.normal;
}

/** The same choice, less any stat that would put a Cooldown −s line and two Cooldown % lines on this item. */
export function rowOptions(c: Candidates, shape: Shape, row: number, lines: readonly LineEntry[]): string[] {
  const others = lines.slice(0, shape.lines).filter((_, r) => r !== row).map((e) => e.stat);
  const own = lines[row]?.stat;
  return rowStats(c, shape, row).filter((s) => s === own || itemCooldownOk([...others, s]));
}

/** True for a Cooldown −s line on an item that also holds two Cooldown % lines (so it doesn't count). */
export function duplicateLine(shape: Shape, row: number, lines: readonly LineEntry[]): boolean {
  if (row >= shape.lines || lines[row]?.stat !== 'CooldownInt') return false;
  return !itemCooldownOk(lines.slice(0, shape.lines).map((e) => e.stat));
}

// ---------------------------------------------------------------- display units
export type ValueUnit = 'pct' | 'sec' | 'int';
export function statUnit(stat: string): ValueUnit {
  if (stat === 'CooldownInt' || stat === 'SkillDuration') return 'sec';
  if (ITEMSTATS[stat]?.ValueType === 'int') return 'int';
  return 'pct';
}
export const runeStat = (rune: string): string => ITEMS[rune].AbleStat.Stat;
export const orbUnit = (_orb: string): ValueUnit => 'pct';

export const toModel = (u: ValueUnit, v: number): number => (u === 'pct' ? v / 100 : v);
export const toDisplay = (u: ValueUnit, v: number): number => {
  const x = u === 'pct' ? v * 100 : v;
  // seconds to 0.01: a cooldown 0.05 s off can cross a Pure Wizard Hourglass step
  return u === 'int' ? Math.round(x) : u === 'sec' ? Math.round(x * 100) / 100 : Math.round(x * 10) / 10;
};

export function lineRangeDisplay(stat: string): [number, number] {
  const u = statUnit(stat);
  const [a, b] = lineRange(stat);
  return [toDisplay(u, a), toDisplay(u, b)];
}
export function runeRangeDisplay(rune: string): [number, number] {
  const u = statUnit(runeStat(rune));
  const [a, b] = runeRange(rune);
  return [toDisplay(u, a), toDisplay(u, b)];
}
export function orbRangeDisplay(orb: string): [number, number] {
  const o = ORBS[orb];
  return [toDisplay('pct', o.MinValue), toDisplay('pct', o.MaxValue)];
}

// ---------------------------------------------------------------- validation
export type Mark = 'ok' | 'invalid' | 'range';

export function markLine(c: Candidates, shape: Shape, row: number, e: LineEntry, lines?: readonly LineEntry[]): Mark {
  if (!e.stat) return 'ok';
  if (!rowStats(c, shape, row).includes(e.stat)) return 'invalid';
  if (lines && duplicateLine(shape, row, lines)) return 'invalid';
  if (e.value === null) return 'ok';
  const [a, b] = lineRangeDisplay(e.stat);
  return e.value < a - 1e-9 || e.value > b + 1e-9 ? 'range' : 'ok';
}
/** Runes an item takes only one of, as the optimizer assumes (item data: TNTDamage Duplication FALSE). */
const ONE_PER_ITEM_RUNES = new Set(['TNTDamageRune']);

/** True for a repeat of a one-per-item rune: the first one counts, this one doesn't. */
export function duplicateRune(row: number, runes: readonly RuneEntry[]): boolean {
  const r = runes[row]?.rune;
  return ONE_PER_ITEM_RUNES.has(r) && runes.slice(0, row).some((e) => e.rune === r);
}
/**
 * Runes an item's rune row may hold: weapon-only runes (TNT Damage) on the weapon (item 0) only, and no second
 * one-per-item rune (the row's own rune stays listed). `runes` = the item's visible rune rows.
 */
export function runeOptions(c: Candidates, item: number, row = 0, runes: readonly RuneEntry[] = []): string[] {
  const own = runes[row]?.rune;
  return c.runes.filter((r) => (item === 0 || !WEAPON_ONLY_RUNES.has(r))
    && (r === own || !ONE_PER_ITEM_RUNES.has(r) || !runes.some((e) => e.rune === r)));
}
export function markRune(c: Candidates, e: RuneEntry, item = 0, row = 0, runes: readonly RuneEntry[] = []): Mark {
  if (!e.rune) return 'ok';
  if (!runeOptions(c, item).includes(e.rune) || duplicateRune(row, runes)) return 'invalid';
  if (e.value === null) return 'ok';
  const [a, b] = runeRangeDisplay(e.rune);
  return e.value < a - 1e-9 || e.value > b + 1e-9 ? 'range' : 'ok';
}
export function markOrb(c: Candidates, name: string, value: number | null): Mark {
  if (!name) return 'ok';
  if (!c.orbs.includes(name)) return 'invalid';
  if (value === null) return 'ok';
  const [a, b] = orbRangeDisplay(name);
  return value < a - 1e-9 || value > b + 1e-9 ? 'range' : 'ok';
}

// ---------------------------------------------------------------- loadout -> gear
/** The loadout's gear split by where it comes from (each item's lines and runes, the orb), for the Results tooltips. */
export function gearPartsOf(l: Loadout, c: Candidates, unit?: Unit): GearPart[] {
  const shape = shapeOf(c);
  const slots = [unit?.d.WeaponSlot ? String(unit.d.WeaponSlot) : 'Weapon', 'Accessory'];
  const parts: GearPart[] = [];
  l.items.forEach((item, i) => {
    const lines: Gear = {};
    const runes: Gear = {};
    item.lines.slice(0, shape.lines).forEach((e, row) => {
      if (e.stat && e.value !== null && markLine(c, shape, row, e, item.lines) !== 'invalid') {
        lines[e.stat] = (lines[e.stat] ?? 0) + toModel(statUnit(e.stat), e.value);
      }
    });
    for (const [row, e] of item.runes.slice(0, shape.runes).entries()) {
      if (e.rune && e.value !== null && markRune(c, e, i, row, item.runes) !== 'invalid') {
        const st = runeStat(e.rune);
        runes[st] = (runes[st] ?? 0) + toModel(statUnit(st), e.value);
      }
    }
    parts.push({ label: `${slots[i] ?? 'Item'} lines`, gear: lines }, { label: `${slots[i] ?? 'Item'} runes`, gear: runes });
  });
  if (l.orb.name && l.orb.value !== null && markOrb(c, l.orb.name, l.orb.value) !== 'invalid') {
    const g: Gear = {};
    addOrb(g, l.orb.name, toModel('pct', l.orb.value));
    parts.push({ label: orbName(l.orb.name), gear: g });
  }
  return parts;
}

export function gearOf(l: Loadout, c: Candidates): Gear {
  const g: Gear = {};
  for (const p of gearPartsOf(l, c)) for (const [k, v] of Object.entries(p.gear)) g[k] = (g[k] ?? 0) + v;
  return g;
}

export function hasAnyLine(l: Loadout, c: Candidates): boolean {
  const shape = shapeOf(c);
  return l.items.some((it) => it.lines.slice(0, shape.lines).some((e) => e.stat && e.value !== null));
}

/** Empty slots, or '' when every slot (lines, runes, orb) has a value. */
export function missing(l: Loadout, c: Candidates): string {
  const shape = shapeOf(c);
  let lines = 0, runes = 0;
  for (const it of l.items) {
    lines += it.lines.slice(0, shape.lines).filter((e) => !e.stat || e.value === null).length;
    runes += it.runes.slice(0, shape.runes).filter((e) => !e.rune || e.value === null).length;
  }
  const orb = !l.orb.name || l.orb.value === null ? 1 : 0;
  const parts: string[] = [];
  if (lines) parts.push(`${lines} line${lines > 1 ? 's' : ''}`);
  if (runes) parts.push(`${runes} rune${runes > 1 ? 's' : ''}`);
  if (orb) parts.push('orb');
  return parts.length ? parts.join(', ') + ' missing' : '';
}

const count = (xs: string[], x: string) => xs.filter((y) => y === x).length;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Roll quality of a loadout: mean position of each value in its roll range, per category. */
export function rollsOf(l: Loadout, c: Candidates, fallback: Rolls): Rolls {
  const shape = shapeOf(c);
  const pos = { line: [] as number[], rune: [] as number[], orb: [] as number[] };
  l.items.forEach((it, i) => {
    it.lines.slice(0, shape.lines).forEach((e, row) => {
      if (!e.stat || e.value === null || markLine(c, shape, row, e, it.lines) === 'invalid') return;
      const [a, b] = lineRange(e.stat);
      if (b > a) pos.line.push(clamp01((toModel(statUnit(e.stat), e.value) - a) / (b - a)));
    });
    for (const [row, e] of it.runes.slice(0, shape.runes).entries()) {
      if (!e.rune || e.value === null || markRune(c, e, i, row, it.runes) === 'invalid') continue;
      const [a, b] = runeRange(e.rune);
      if (b > a) pos.rune.push(clamp01((toModel(statUnit(runeStat(e.rune)), e.value) - a) / (b - a)));
    }
  });
  if (l.orb.name && l.orb.value !== null && markOrb(c, l.orb.name, l.orb.value) !== 'invalid') {
    const o = ORBS[l.orb.name];
    if (o.MaxValue > o.MinValue) pos.orb.push(clamp01((l.orb.value / 100 - o.MinValue) / (o.MaxValue - o.MinValue)));
  }
  const mean = (xs: number[], f: number) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : f);
  return { line: mean(pos.line, fallback.line), rune: mean(pos.rune, fallback.rune), orb: mean(pos.orb, fallback.orb) };
}

// ---------------------------------------------------------------- optimizer selection -> loadout
export function selectionToLoadout(sel: Selection, c: Candidates, rolls: Rolls, base: Pick<Loadout, 'weapon' | 'taLayout'>, name: string): Loadout {
  const shape = shapeOf(c);
  const l = emptyLoadout(name);
  l.weapon = base.weapon;
  l.taLayout = base.taLayout;
  const rpi = shape.runes;
  // weapon-only runes (TNT Damage) go on the weapon (item 0)
  const runes = [...sel.runes.filter((r) => WEAPON_ONLY_RUNES.has(r)), ...sel.runes.filter((r) => !WEAPON_ONLY_RUNES.has(r))];
  // interleave the sorted lines so equal stats spread over both items, then give each 3rd (red) line
  // to the item holding fewer copies of that stat
  const perItem: string[][] = [[], []];
  sel.lines.forEach((st, k) => perItem[k % 2].push(st));
  if (shape.redRow !== null) {
    for (const st of sel.specials) {
      const n0 = count(perItem[0], st), n1 = count(perItem[1], st);
      const i = perItem[0].length > shape.lines - 1 ? 1 : perItem[1].length > shape.lines - 1 ? 0 : n0 <= n1 ? 0 : 1;
      perItem[i].push(st);
    }
  }
  // an item with a Cooldown −s line can't also hold two Cooldown % lines: trade one with the other item's normal line
  for (let i = 0; i < perItem.length; i++) {
    const j = 1 - i;
    const normals = (k: number) => perItem[k].slice(0, shape.lines - (shape.redRow !== null ? 1 : 0));
    while (!itemCooldownOk(perItem[i])) {
      const a = normals(i).indexOf('Cooldown');
      const b = normals(j).findIndex((x) => x !== 'Cooldown');
      if (a < 0 || b < 0) break;
      [perItem[i][a], perItem[j][b]] = [perItem[j][b], perItem[i][a]];
    }
  }
  l.items.forEach((it, i) => {
    perItem[i].forEach((st, row) => {
      it.lines[row] = { stat: st, value: toDisplay(statUnit(st), statLine(st, rolls.line)) };
    });
    runes.slice(i * rpi, (i + 1) * rpi).forEach((r, k) => {
      it.runes[k] = { rune: r, value: toDisplay(statUnit(runeStat(r)), runeVal(r, rolls.rune)) };
    });
  });
  if (sel.orb) l.orb = { name: sel.orb, value: toDisplay('pct', orbVal(sel.orb, rolls.orb)) };
  return l;
}

export { candidates };
