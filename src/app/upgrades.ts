// "What to upgrade next": every single change to a loadout (another line, rune or orb, or a better roll of the same one)
// and how much it raises the unit's DPS.
import { ITEMSTATS } from '../model/data';
import { dps, maxChainLines, usesAreaDps, type Settings, type Target } from '../model/model';
import {
  candidates, cloneLoadout, gearOf, lineRangeDisplay, orbRangeDisplay, rowOptions, runeOptions, runeRangeDisplay, runeStat,
  shapeOf, statUnit, unitFor, type Loadout, type ValueUnit,
} from './loadout';
import { getCtx } from './optimal';

export interface Pick { key: string; value: number | null; unit: ValueUnit }
export interface Upgrade {
  kind: 'line' | 'rune' | 'orb';
  item: number; // 0 weapon, 1 accessory (0 for the orb)
  row: number;
  from: Pick; // key '' = empty slot
  to: Pick; // always a max roll
  gain: number; // 0.05 = +5% DPS
}

export interface UpgradeRequest {
  unit: string;
  level: number;
  target: Target;
  settings: Settings;
  loadout: Loadout;
  excludeOrbs?: string[];
}

/** Smallest gain worth listing (0.05%). */
const MIN_GAIN = 0.0005;

/** The best change for each slot, highest gain first. Each gain is for that change alone. */
export function findUpgrades(req: UpgradeRequest): Upgrade[] {
  const u = unitFor(req.unit, req.loadout);
  if (!u.canHit(req.target)) return [];
  const c = candidates(u);
  const shape = shapeOf(c);
  const ctx = getCtx(req.settings);
  ctx.weapon = req.unit === 'TownArcher' ? req.loadout.weapon : 'FlameBow';
  const objective = usesAreaDps(u, req.target) ? 'area' : 'total';
  const l = cloneLoadout(req.loadout, ''); // changed one slot at a time, then put back
  const score = () => dps(u, req.level, gearOf(l, c), req.target, ctx, undefined, objective);
  const base = score();
  if (!(base > 0)) return [];

  // The optimizer's limits on repeats, so no advice needs gear that can't exist
  const lineOk = (item: number, row: number, k: string) => {
    const others = l.items.flatMap((it, i) => it.lines.slice(0, shape.lines)
      .filter((e, r) => (i !== item || r !== row) && e.stat === k).map(() => i));
    if (others.filter((i) => i === item).length >= 2) return false;
    if (k === 'MultipleShot') return others.length < (u.weaponSlot === 'Bow' ? 2 : 1);
    return k !== 'Chain' || others.length < maxChainLines(u);
  };
  const runeOk = (item: number, row: number, k: string) => k === 'PoisonStackRune' || ITEMSTATS[runeStat(k)]?.Duplication !== 'FALSE'
    || !l.items[item].runes.slice(0, shape.runes).some((e, r) => r !== row && e.rune === k);

  const out: Upgrade[] = [];
  const trySlot = (kind: Upgrade['kind'], item: number, row: number, from: Pick, options: string[],
    max: (k: string) => number, unit: (k: string) => ValueUnit, set: (k: string, v: number | null) => void) => {
    let best: Upgrade | null = null;
    for (const key of options) {
      const value = max(key);
      if (key === from.key && from.value !== null && from.value >= value) continue; // already the top roll
      set(key, value);
      const gain = score() / base - 1;
      if (gain >= MIN_GAIN && (!best || gain > best.gain)) best = { kind, item, row, from, to: { key, value, unit: unit(key) }, gain };
    }
    set(from.key, from.value);
    if (best) out.push(best);
  };

  l.items.forEach((it, i) => {
    it.lines.slice(0, shape.lines).forEach((e, row) => {
      trySlot('line', i, row, { key: e.stat, value: e.value, unit: statUnit(e.stat) }, rowOptions(c, shape, row, it.lines).filter((k) => lineOk(i, row, k)),
        (k) => lineRangeDisplay(k)[1], statUnit, (k, v) => { e.stat = k; e.value = v; });
    });
    it.runes.slice(0, shape.runes).forEach((e, row) => {
      trySlot('rune', i, row, { key: e.rune, value: e.value, unit: e.rune ? statUnit(runeStat(e.rune)) : 'pct' }, runeOptions(c, i).filter((k) => runeOk(i, row, k)),
        (k) => runeRangeDisplay(k)[1], (k) => statUnit(runeStat(k)), (k, v) => { e.rune = k; e.value = v; });
    });
  });
  trySlot('orb', 0, 0, { key: l.orb.name, value: l.orb.value, unit: 'pct' },
    c.orbs.filter((o) => o === l.orb.name || !req.excludeOrbs?.includes(o)),
    (k) => orbRangeDisplay(k)[1], () => 'pct', (k, v) => { l.orb.name = k; l.orb.value = v; });

  // equal slots (two identical runes on one item) give the same advice: say it once
  const seen = new Set<string>();
  return out.sort((a, b) => b.gain - a.gain).filter((x) => {
    const key = [x.kind, x.item, x.from.key, x.from.value, x.to.key].join('|');
    return !seen.has(key) && Boolean(seen.add(key));
  });
}
