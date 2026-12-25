// App state: what the player entered, saved in localStorage, plus everything derived from it.
import { dps, MAX_ROLLS, statSources, usesAreaDps, type Breakdown, type Rolls, type Settings, type StatSources, type Target } from '../model/model';
import { DEFAULT_BOSS, DEFAULT_FLYING, DEFAULT_LEVEL, DEFAULT_UNIT, DEFAULTS } from './defaults';
import {
  candidates, cloneLoadout, emptyLoadout, gearOf, gearPartsOf, hasAnyLine, missing, rollsOf, selectionToLoadout, unitFor,
  type Loadout,
} from './loadout';
import { getCtx, type OptimalRequest, type OptimalResult } from './optimal';
import { sourceName, UNIT_LIST } from './names';
import { decodeBuild, encodeBuild, isShareHash, type SharedBuild } from './share';
import { findUpgrades, type Upgrade } from './upgrades';

const KEY = 'gc-dps-calculator/v1';
export const MAX_LOADOUTS = 3;
export const OPTIMAL = 'optimal';

/** What each hero keeps for itself. */
interface HeroState {
  level: number;
  loadouts: Loadout[];
  active: string;
  rollSource: string; // 'auto' | 'max' | loadout id
}

/** The selected hero's own state sits at the top level; `heroes` holds the other heroes' until they are picked again. */
export interface Saved extends HeroState {
  unit: string;
  flying: boolean;
  boss: boolean;
  settings: Settings;
  heroes: Record<string, HeroState>;
  excludeOrbs: string[]; // orbs the Optimal search leaves out
  levelBy: 'level' | 'gold'; // the header box takes a level, or the gold spent upgrading the unit
}

function newHero(level: number): HeroState {
  const l = emptyLoadout('Loadout 1');
  return { level, loadouts: [l], active: l.id, rollSource: 'auto' };
}

/** Swap the selected hero for another one, putting the old one's loadouts away. A hero seen for the first time starts empty. */
export function switchHero(s: Saved, unit: string): void {
  if (unit === s.unit) return;
  const next = s.heroes[unit] ?? newHero(s.level);
  s.heroes[s.unit] = { level: s.level, loadouts: s.loadouts, active: s.active, rollSource: s.rollSource };
  delete s.heroes[unit];
  Object.assign(s, { unit, level: next.level, loadouts: next.loadouts, active: next.active, rollSource: next.rollSource });
}

const isBlank = (l: Loadout) => !l.orb.name && l.items.every((it) => it.lines.every((e) => !e.stat) && it.runes.every((e) => !e.rune));

/** Whether a shared loadout still fits: a free tab, or an empty loadout to replace. */
export function roomFor(s: Saved, unit: string): boolean {
  const ls = (unit === s.unit ? s : s.heroes[unit])?.loadouts ?? [];
  return ls.length < MAX_LOADOUTS || ls.some(isBlank);
}

/** Add a shared loadout to its hero and select it. Existing loadouts, the target and the settings stay as they are. */
export function addShared(s: Saved, unit: string, level: number, loadout: Loadout): void {
  if (!roomFor(s, unit)) return;
  const known = unit === s.unit || Boolean(s.heroes[unit]);
  switchHero(s, unit);
  if (!known) s.level = level;
  const l = cloneLoadout(loadout, loadout.name);
  const blank = s.loadouts.findIndex(isBlank);
  if (blank >= 0) s.loadouts[blank] = l;
  else s.loadouts.push(l);
  for (let n = 2; s.loadouts.some((x) => x !== l && x.id !== l.id && x.name === l.name); n++) l.name = `${loadout.name.slice(0, 19)} (${n})`;
  s.active = l.id;
}

function initial(): Saved {
  return {
    unit: DEFAULT_UNIT, ...newHero(DEFAULT_LEVEL), flying: DEFAULT_FLYING, boss: DEFAULT_BOSS,
    settings: structuredClone(DEFAULTS), heroes: {}, excludeOrbs: [], levelBy: 'level',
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
    // saves from before 1.5.0 had one set of loadouts for all heroes: the selected hero keeps it
    const heroes = typeof s.heroes === 'object' && s.heroes ? s.heroes : {};
    out.heroes = {};
    for (const [k, h] of Object.entries(heroes)) {
      if (k !== out.unit && UNIT_LIST.some((u) => u.key === k) && Array.isArray(h?.loadouts) && h.loadouts.length) out.heroes[k] = h;
    }
    if (!Array.isArray(out.loadouts) || !out.loadouts.length) out.loadouts = base.loadouts;
    if (!Array.isArray(out.excludeOrbs)) out.excludeOrbs = [];
    if (out.levelBy !== 'gold') out.levelBy = 'level';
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

/** The app showing a shared build: nothing is saved until it is kept. */
function sharedState(b: SharedBuild): Saved {
  return {
    ...initial(), unit: b.unit, level: b.level, flying: b.flying, boss: b.boss, settings: b.settings,
    loadouts: [b.loadout], active: b.loadout.id,
  };
}

class AppState {
  s = $state<Saved>(load());
  /** Showing a build from a share link; the player's own data waits untouched in localStorage. */
  viewing = $state(false);
  /** The page was opened with a share link that can't be read. */
  badLink = $state(false);
  /** Viewing: the player's own data has space for this hero's shared loadout. */
  canKeep = $derived(this.viewing && roomFor(load(), this.s.unit));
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

  /** The loadout the player has open, or null on the Optimal tab. */
  activeLoadout: Loadout | null = $derived(this.s.loadouts.find((l) => l.id === this.s.active) ?? null);

  upgrades: Upgrade[] = $derived.by(() => {
    const l = this.activeLoadout;
    if (!l || isBlank(l)) return [];
    return findUpgrades({
      unit: this.s.unit, level: this.s.level, target: this.target, settings: $state.snapshot(this.s.settings) as Settings,
      loadout: $state.snapshot(l) as Loadout, excludeOrbs: this.s.excludeOrbs,
    });
  });

  optimalDps = $derived(this.optimal.result ? this.optimal.result.dps * this.squad : 0);

  // ------------------------------------------------------------ actions
  setUnit(unit: string): void {
    if (unit === this.s.unit) return;
    switchHero(this.s, unit);
    this.optimal.result = null; // the last hero's optimal gear must not show or fill in here
  }

  /** A link to the open loadout (or the Optimal one) with the current target and settings. */
  shareUrl(): string | null {
    const l = this.activeLoadout ?? this.optimalLoadout;
    if (!l) return null;
    const s = $state.snapshot(this.s) as Saved;
    return location.origin + location.pathname + encodeBuild({
      unit: s.unit, level: s.level, flying: s.flying, boss: s.boss, settings: s.settings, loadout: $state.snapshot(l) as Loadout,
    });
  }

  /** Open the share link in the address bar, if there is one. */
  openLink(): void {
    if (!isShareHash(location.hash)) return;
    const b = decodeBuild(location.hash);
    this.badLink = !b;
    if (!b) return this.clearHash();
    if (!this.viewing) this.save();
    this.show(sharedState(b), true);
  }

  /** Back to the player's own data; with keep, the shared loadout comes along. */
  leaveShared(keep: boolean): void {
    if (!this.viewing) return;
    const own = load();
    const l = this.activeLoadout ?? this.s.loadouts[0];
    if (keep) addShared(own, this.s.unit, this.s.level, $state.snapshot(l) as Loadout);
    this.clearHash();
    this.show(own, false);
  }

  private show(s: Saved, viewing: boolean): void {
    this.viewing = viewing;
    this.s = s;
    this.optimal.result = null;
  }

  private clearHash(): void {
    history.replaceState(null, '', location.pathname + location.search);
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.s));
    } catch { /* storage blocked or full: keep working without saving */ }
  }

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
    this.openLink();
    const onHash = () => this.openLink();
    window.addEventListener('hashchange', onHash);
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
        if (this.viewing) return;
        JSON.stringify(this.s); // read everything, so any change saves
        const t = setTimeout(() => this.save(), 300);
        return () => clearTimeout(t);
      });
    });
    return () => {
      window.removeEventListener('hashchange', onHash);
      stopOptimal();
      worker.terminate();
    };
  }
}

export const app = new AppState();
