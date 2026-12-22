// Optimal loadout search. Runs in a Web Worker (optimal.worker.ts); also callable directly (tests).
import {
  Ctx, TA_WEAPONS, dps, gearDict, optimize, usesAreaDps,
  type Breakdown, type Rolls, type Selection, type Settings, type Target,
} from '../model/model';
import { unitFor, TA_LAYOUT, type TaLayout } from './loadout';

export interface OptimalRequest {
  unit: string;
  level: number;
  target: Target;
  settings: Settings;
  rolls: Rolls;
  excludeOrbs?: string[]; // orbs the search may not pick
}

export interface OptimalResult {
  dps: number; // total DPS per unit (one archer for the town archer), also when sel was picked for Area DPS
  sel: Selection;
  weapon: string;
  taLayout: TaLayout;
  stats: Breakdown | null;
}

let ctxKey = '';
let ctx: Ctx | null = null;

/** Account context, rebuilt only when the settings change. */
export function getCtx(settings: Settings): Ctx {
  const key = JSON.stringify(settings);
  if (!ctx || key !== ctxKey) {
    ctx = new Ctx(settings);
    ctxKey = key;
  }
  return ctx;
}

export function findOptimal(req: OptimalRequest): OptimalResult | null {
  const c = getCtx(req.settings);
  const ta = req.unit === 'TownArcher';
  const options: { weapon: string; taLayout: TaLayout }[] = ta
    ? TA_WEAPONS.flatMap((weapon) => (Object.keys(TA_LAYOUT) as TaLayout[]).map((taLayout) => ({ weapon, taLayout })))
    : [{ weapon: 'PoisonBow', taLayout: 'lines' }];
  let best: OptimalResult | null = null;
  let bestScore = 0;
  for (const o of options) {
    c.weapon = ta ? o.weapon : 'FlameBow';
    const u = unitFor(req.unit, o);
    if (!u.canHit(req.target)) continue;
    const r = optimize(u, req.level, req.target, c, req.rolls, req.excludeOrbs ?? [],
      usesAreaDps(u, req.target) ? 'area' : 'total');
    if (!best || r.dps > bestScore) {
      bestScore = r.dps;
      best = { dps: r.dps, sel: r.sel, weapon: o.weapon, taLayout: o.taLayout, stats: null };
    }
  }
  if (best) {
    c.weapon = ta ? best.weapon : 'FlameBow';
    const out: { b?: Breakdown } = {};
    const g = gearDict(best.sel.lines, best.sel.specials, best.sel.runes, best.sel.orb, req.rolls);
    best.dps = dps(unitFor(req.unit, best), req.level, g, req.target, c, out);
    best.stats = out.b ?? null;
  }
  return best;
}
