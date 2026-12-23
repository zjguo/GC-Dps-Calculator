// App state: what the player entered, saved in localStorage, plus everything derived from it.
import { dps, MAX_ROLLS, statSources, usesAreaDps, type Breakdown, type Rolls, type Settings, type StatSources, type Target } from '../model/model';
import { DEFAULT_BOSS, DEFAULT_FLYING, DEFAULT_LEVEL, DEFAULT_UNIT, DEFAULTS } from './defaults';
import {
  candidates, cloneLoadout, emptyLoadout, gearOf, gearPartsOf, hasAnyLine, missing, rollsOf, selectionToLoadout, unitFor,
  type Loadout,
} from './loadout';
import { getCtx, type OptimalRequest, type OptimalResult } from './optimal';
import { sourceName, UNIT_LIST } from './names';

const KEY = 'gc-dps-calculator/v1';
export const MAX_LOADOUTS = 3;
export const OPTIMAL = 'optimal';

interface Saved {
  unit: string;
  level: number;
  flying: boolean;
  boss: boolean;
  settings: Settings;
  loadouts: Loadout[];
  active: string;
  rollSource: string; // 'auto' | 'max' | loadout id
  excludeOrbs: string[]; // orbs the Optimal search leaves out
}

function initial(): Saved {
  const l = emptyLoadout('Loadout 1');
  return {
    unit: DEFAULT_UNIT, level: DEFAULT_LEVEL, flying: DEFAULT_FLYING, boss: DEFAULT_BOSS,
    settings: structuredClone(DEFAULTS), loadouts: [l], active: l.id, rollSource: 'auto', excludeOrbs: [],
  };
}

/** Nothing saved in this browser yet. Read once at start, before the first save. */
export const FIRST_VISIT = (() => {
  try {
    return localStorage.getItem(KEY) === null;
  } catch {
    return false;
  }
})();

function load(): Saved {
  const base = initial();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const s = JSON.parse(raw) as Partial<Saved>;
    const out: Saved = { ...base, ...s, settings: { ...base.settings, ...(s.settings ?? {}) } };
    // older saves had Dark Skeleton III as an on/off switch: off means no Dark Skeleton (cooldown 0)
    const old = s.settings as { darkSkeleton?: boolean; darkSkeletonCooldown?: number } | undefined;
    if (old?.darkSkeleton === false && old.darkSkeletonCooldown === undefined) out.settings.darkSkeletonCooldown = 0;
    delete (out.settings as { darkSkeleton?: boolean }).darkSkeleton;
    if (!UNIT_LIST.some((u) => u.key === out.unit)) out.unit = base.unit;
    if (!Array.isArray(out.loadouts) || !out.loadouts.length) out.loadouts = base.loadouts;
    if (!Array.isArray(out.excludeOrbs)) out.excludeOrbs = [];
    out.loadouts = out.loadouts.slice(0, MAX_LOADOUTS);
    if (out.active !== OPTIMAL && !out.loadouts.some((l) => l.id === out.active)) out.active = out.loadouts[0].id;
    return out;
  } catch {
    return base;
  }
}

export interface LoadoutResult {
  loadout: Loadout;
  shown: boolean; // has at least one line with a value
  dps: number; // whole squad for the town archer
  stats: Breakdown | null;
  sources: StatSources; // every source of the stat rows, for the Results tooltips
  missing: string;
  canHit: boolean;
}

class AppState {
  s = $state<Saved>(load());
  optimal = $state<{ result: OptimalResult | null; pending: boolean; error: string }>({ result: null, pending: true, error: '' });

  target: Target = $derived(this.s.flying && this.s.boss ? 'bossflying' : this.s.flying ? 'flying' : this.s.boss ? 'boss' : 'ground');
  isArcher = $derived(this.s.unit === 'TownArcher');
  /** The unit is judged by Area DPS: the Optimal search and % of Optimal use it instead of total DPS. */
  byArea = $derived(usesAreaDps(unitFor(this.s.unit), this.target));
  squad = $derived(this.isArcher ? Math.max(1, this.s.settings.archerCount) : 1);

  results: LoadoutResult[] = $derived.by(() => {
    const ctx = getCtx($state.snapshot(this.s.settings) as Settings);
    return this.s.loadouts.map((l) => {
      const u = unitFor(this.s.unit, l);
      const c = candidates(u);
      ctx.weapon = this.isArcher ? l.weapon : 'FlameBow';
      const out: { b?: Breakdown } = {};
      const v = dps(u, this.s.level, gearOf(l, c), this.target, ctx, out);
      const sources = statSources(u, this.s.level, gearPartsOf(l, c, u), this.target, ctx, sourceName);
      return {
        loadout: l, shown: hasAnyLine(l, c), dps: v * this.squad, stats: out.b ?? null, sources,
        missing: missing(l, c), canHit: u.canHit(this.target),
      };
    });
  });

  /** Loadout whose roll quality the Optimal tab uses, or null for max rolls. */
  rollLoadout: { loadout: Loadout | null; note: string } = $derived.by(() => {
    const viable = this.results.filter((r) => !r.missing);
    const src = this.s.rollSource;
    if (src === 'max') return { loadout: null, note: '' };
    if (src === 'auto') return { loadout: viable[0]?.loadout ?? null, note: '' };
    const r = this.results.find((x) => x.loadout.id === src);
    if (!r) return { loadout: viable[0]?.loadout ?? null, note: '' };
    if (r.missing) return { loadout: null, note: `${r.loadout.name} incomplete — using max rolls` };
    return { loadout: r.loadout, note: '' };
  });

  rolls: Rolls = $derived.by(() => {
    const l = this.rollLoadout.loadout;
    if (!l) return MAX_ROLLS;
    return rollsOf(l, candidates(unitFor(this.s.unit, l)), MAX_ROLLS);
  });

  optimalLabel = $derived(this.rollLoadout.loadout ? `Optimal (${this.rollLoadout.loadout.name} rolls)` : 'Optimal');

  optimalLoadout: Loadout | null = $derived.by(() => {
    const r = this.optimal.result;
    if (!r) return null;
    const base = { weapon: r.weapon, taLayout: r.taLayout };
    return selectionToLoadout(r.sel, candidates(unitFor(this.s.unit, base)), this.rolls, base, this.optimalLabel);
  });

  optimalDps = $derived(this.optimal.result ? this.optimal.result.dps * this.squad : 0);

  // ------------------------------------------------------------ actions
  addLoadout(): void {
    if (this.s.loadouts.length >= MAX_LOADOUTS) return;
    const cur = this.s.loadouts.find((l) => l.id === this.s.active) ?? this.s.loadouts[this.s.loadouts.length - 1];
    const l = cur ? cloneLoadout(cur, this.nextName()) : emptyLoadout(this.nextName());
    this.s.loadouts.push(l);
    this.s.active = l.id;
  }

  copyOptimal(): void {
    if (!this.optimalLoadout || this.s.loadouts.length >= MAX_LOADOUTS) return;
    const l = cloneLoadout(this.optimalLoadout, this.nextName());
    this.s.loadouts.push(l);
    this.s.active = l.id;
  }

  fillFromOptimal(id: string): void {
    const i = this.s.loadouts.findIndex((l) => l.id === id);
    if (i < 0 || !this.optimalLoadout) return;
    const keep = this.s.loadouts[i];
    this.s.loadouts[i] = { ...cloneLoadout(this.optimalLoadout, keep.name), id: keep.id };
  }

  removeLoadout(id: string): void {
    const i = this.s.loadouts.findIndex((l) => l.id === id);
    if (i < 0) return;
    this.s.loadouts.splice(i, 1);
    if (!this.s.loadouts.length) this.s.loadouts.push(emptyLoadout('Loadout 1'));
    if (this.s.active === id) this.s.active = this.s.loadouts[Math.max(0, i - 1)].id;
    if (this.s.rollSource === id) this.s.rollSource = 'auto';
  }

  private nextName(): string {
    for (let n = 1; ; n++) {
      const name = `Loadout ${n}`;
      if (!this.s.loadouts.some((l) => l.name === name)) return name;
    }
  }

  // ------------------------------------------------------------ persistence + optimal worker
  start(): () => void {
    const worker = new Worker(new URL('./optimal.worker.ts', import.meta.url), { type: 'module' });
    let seq = 0;
    worker.onmessage = (e: MessageEvent<{ id: number; result?: OptimalResult | null; error?: string }>) => {
      if (e.data.id !== seq) return; // a newer request is on its way
      this.optimal.pending = false;
      this.optimal.error = e.data.error ?? '';
      this.optimal.result = e.data.result ?? null;
    };
    const stopOptimal = $effect.root(() => {
      $effect(() => {
        const req: OptimalRequest = {
          unit: this.s.unit, level: this.s.level, target: this.target,
          settings: $state.snapshot(this.s.settings) as Settings, rolls: { ...this.rolls },
          excludeOrbs: [...this.s.excludeOrbs],
        };
        this.optimal.pending = true;
        const id = ++seq;
        const t = setTimeout(() => worker.postMessage({ id, req }), 150);
        return () => clearTimeout(t);
      });
      $effect(() => {
        const snap = JSON.stringify(this.s);
        const t = setTimeout(() => localStorage.setItem(KEY, snap), 300);
        return () => clearTimeout(t);
      });
    });
    return () => {
      stopOptimal();
      worker.terminate();
    };
  }
}

export const app = new AppState();
