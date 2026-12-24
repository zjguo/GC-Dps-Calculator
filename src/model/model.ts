/* eslint-disable @typescript-eslint/no-explicit-any */
// Grow Castle single-target DPS model.
//   hit = (OriginalAtk + flat) * (1 + Inc + Boss + Fly) * More * (1 + critChance * critDamage) / (1 + R)
//   DPS = hit * (1 + incAS) / interval   (+ active skill damage / effective cooldown, poison, ...)
import { UNITS, SKILLS, ORBS, ITEMSTATS, ITEMS, TREASURES, PSKILLS, TREE, WEAPONS, COLONIES } from './data';

export const ELEMENT: Record<string, number> = { Fire: 1, Ice: 2, Lightning: 3, Poison: 4, Physical: 5 };
export const ELEM_DMG_STAT: Record<string, string> = {
  Fire: 'FireDamage', Ice: 'ColdDamage', Lightning: 'LightningDamage', Poison: 'PoisonDamage', Physical: 'PhysicalDamage',
};
export const ELEM_RUNE: Record<string, string> = {
  Fire: 'FireDamageRune', Ice: 'ColdDamageRune', Lightning: 'LightningDamageRune', Poison: 'PoisonDamageRune',
  Physical: 'PhysicalDamageRune',
};

const HERO_DAMAGE_PER_LEVEL = 0.1;
const ARCHER_ATK_PER_LEVEL = 0.1275;
const MIN_INTERVAL = 0.05;
export const ITEM_LEVEL = 101;
const HOURGLASS_TIME = 5 + 1;
export const N_ITEMS = 2;
/** An item can hold two Cooldown % lines, but not together with a Cooldown −s (CooldownInt) line. */
export function itemCooldownOk(stats: readonly string[]): boolean {
  return !(stats.includes('CooldownInt') && stats.filter((s) => s === 'Cooldown').length >= 2);
}
const POISON_DOT_TIME = 2.0;
/** Every unit's crit damage before any bonus: a crit does 1 + crit damage times a normal hit. */
export const BASE_CRIT_DAMAGE = 1.0;

export const TA_WEAPONS = ['CursedDagger', 'PoisonBow', 'FlameBow', 'FrozenBow', 'ThornBow', 'Sling'];

export type Target = 'ground' | 'boss' | 'flying' | 'bossflying';
export const BOSS_TARGETS: Target[] = ['boss', 'bossflying'];
export const FLY_TARGETS: Target[] = ['flying', 'bossflying'];

export type Gear = Record<string, number>;

export interface Rolls { line: number; rune: number; orb: number }
export const MAX_ROLLS: Rolls = { line: 1.0, rune: 1.0, orb: 1.0 };

export interface Settings {
  resist: number;
  poisoned: boolean;
  slowed: boolean;
  frozen: boolean;
  stunned: boolean;
  expHero: number;
  expTower: number;
  expArcher: number;
  treasuresOn: Record<string, boolean>; // missing = on
  playerSkillLevels: Record<string, number>;
  cde: number;
  guildLevel: number;
  uniGuild: boolean;
  coloniesComplete: boolean;
  springWater: boolean;
  treeBridges: boolean;
  pwCooldown: number | null; // null = computed from the account; 0 = no Pure Wizard
  sharedSand: boolean;
  saraQuickPoison: boolean;
  darkSkeletonCooldown: number; // Dark Skeleton III's Pointed Bone cooldown (s); 0 = not in team
  stoneCooldown: number; // Stone III's Strange Stone cooldown (s); 0 = not in team
  castleBase: string | null; // a castle base unit key, e.g. BasePoisonCastle; null = none
  edwardFieldMastery: boolean; // Edward in team: Field Mastery, +10% damage for leaders (field units)
  solarFireCritChance: boolean; // Solar in team: +15% crit chance for Fire units
  thorChainMastery: boolean; // Thor in team: +2 chain targets for chain lightning units
  teamArcherTrio: number;
  archerCount: number;
  costumeLevel: number;
  monsterDensity: number; // monsters per square unit of lane, for AoE DPS
}

/**
 * Castle bases with an element damage aura (Stone, Fire, Poison, Lightning, Frozen), at max level.
 * Their buff is the same stat as an element damage line, so it adds to increased damage for units of that element.
 */
export const CASTLE_BASES: string[] = Object.entries(UNITS)
  .filter(([, v]) => v.Type === 'BaseCastle' && v.Element && (v.PassiveSkills ?? []).some((p: { name: string }) => p.name.endsWith('Base')))
  .map(([k]) => k);
/** 'BasePoisonCastle' -> 'Poison Castle' */
export const castleBaseName = (k: string) => k.replace(/^Base/, '').replace(/([a-z])([A-Z])/g, '$1 $2');

/** Account treasures the settings offer, each on or off; always at max level. */
export const ACCOUNT_TREASURES = ['PowerGlove', 'SharpArrow', 'MechanicQuiver'] as const;

export const DEFAULT_SETTINGS: Settings = {
  resist: 0.85, poisoned: true, slowed: true, frozen: true, stunned: false,
  expHero: 0, expTower: 0, expArcher: 0,
  treasuresOn: {},
  playerSkillLevels: {}, cde: 26, guildLevel: 20, uniGuild: true, coloniesComplete: true,
  springWater: true, treeBridges: false, pwCooldown: null, sharedSand: true,
  saraQuickPoison: true, darkSkeletonCooldown: 5, stoneCooldown: 0, edwardFieldMastery: false, solarFireCritChance: false, thorChainMastery: false, castleBase: null, teamArcherTrio: 0, archerCount: 1, costumeLevel: 6, monsterDensity: 1.5,
};

// ---------------------------------------------------------------- helpers
function pct(v: any): number {
  if (typeof v === 'string' && v.endsWith('%')) return parseFloat(v.slice(0, -1)) / 100;
  return Number(v);
}

function count<T>(xs: readonly T[], x: T): number {
  let n = 0;
  for (const y of xs) if (y === x) n++;
  return n;
}

/** Solar's aura: +15% crit chance for Fire units; Solar always has its own. */
function solarCc(ctx: Ctx, unit: Unit): number {
  if (unit.element !== 'Fire') return 0.0;
  return unit.name === 'Solar' ? skillMax('FireCritChance') : ctx.solarFireCc;
}

/** Quick Poison: Sara's passive raises the instant poison share of every poison attack while she leads; Sara always has her own. */
function quickPoison(ctx: Ctx, unit: Unit): number {
  return unit.passives.includes('QuickPoison') ? skillMax('QuickPoison') : ctx.quickPoison;
}

export function skillMax(name: string, field = 'MaxValue'): number {
  const d = SKILLS[name] ?? {};
  const alt = field.replace('Max', 'Base');
  const v = field in d ? d[field] : (alt in d ? d[alt] : 0);
  return v || 0;
}

export function applyMod(value: number, mod: any): number {
  if (!mod) return value;
  const op = mod.operation, v = mod.value;
  return op === 'Set' ? v : op === 'Add' ? value + v : value * (1 + v);
}

// ---------------------------------------------------------------- passive tree
const treeKey = (el: number, stat: string) => `${el}|${stat}`;

function treeValues(withBridges: boolean): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (node: any, branch: string) => {
    for (const nd of node.nodes ?? []) {
      if (nd.targetUnitCode) continue;
      if (branch === 'Bridge' && !withBridges) continue;
      for (const s of nd.stats ?? []) {
        if (s.type !== 0 || s.name === 'Text') continue;
        const k = treeKey(nd.element ?? 0, s.name);
        out.set(k, (out.get(k) ?? 0) + pct(s.value));
      }
    }
    for (const c of node.children ?? []) walk(c, node === TREE.root ? c.name : branch);
  };
  walk(TREE.root, '');
  return out;
}

interface TreeSkill { name: string; vtype: number; unit: number; value: number }
const TREE_SKILL: TreeSkill[] = (() => {
  const acc = new Map<string, TreeSkill>();
  const walk = (node: any) => {
    for (const nd of node.nodes ?? []) {
      for (const s of nd.stats ?? []) {
        if (s.type === 1) {
          const unit = nd.targetUnitCode || 0;
          const k = `${s.name}|${s.valueType}|${unit}`;
          const e = acc.get(k) ?? { name: s.name, vtype: s.valueType, unit, value: 0 };
          e.value += pct(s.value);
          acc.set(k, e);
        }
      }
    }
    for (const c of node.children ?? []) walk(c);
  };
  walk(TREE.root);
  return [...acc.values()];
})();

const tskillCache = new Map<string, number>();
export function tskill(name: string, vtype: number): number {
  const k = `${name}|${vtype}`;
  let v = tskillCache.get(k);
  if (v === undefined) {
    v = 0;
    for (const e of TREE_SKILL) if (e.name === name && e.vtype === vtype && !e.unit) v += e.value;
    tskillCache.set(k, v);
  }
  return v;
}

const tcountCache = new Map<string, number>();
function tcount(name: string, unit: Unit): number {
  const code = unit.d.Code, origin = originCode(unit.d.Name);
  const k = `${name}|${code}|${origin}`;
  let v = tcountCache.get(k);
  if (v === undefined) {
    v = 0;
    for (const e of TREE_SKILL) {
      if (e.name === name && e.vtype === 1 && (!e.unit || e.unit === code || e.unit === origin)) v += e.value;
    }
    tcountCache.set(k, v);
  }
  return v;
}

function skillCount(unit: Unit, skill: string, mods: any): number {
  return applyMod(SKILLS[skill]?.TargetCount ?? 1, (mods ?? {}).Count) + tcount(skill, unit);
}

// ---------------------------------------------------------------- Hourglass
const hgCache = new Map<string, [number, number]>();
export function hourglassSim(cd: number, period: number, dur = 0.0, reduce = HOURGLASS_TIME, horizon = 3000.0): [number, number] {
  if (!period || cd <= 0) return [cd, cd > 0 ? Math.min(1.0, dur / cd) : 1.0];
  const key = `${cd}|${period}|${dur}|${reduce}|${horizon}`;
  const hit = hgCache.get(key);
  if (hit) return hit;
  let totCd = 0, totUp = 0;
  const phases = 16;
  for (let i = 0; i < phases; i++) {
    let t = 0.0, left = cd, nxt = period * i / phases;
    const casts = [0.0];
    while (t < horizon) {
      if (nxt < t + left) {
        left -= nxt - t;
        t = nxt;
        left = Math.max(0.0, left - reduce);
        nxt += period;
        if (left <= 0) {
          casts.push(t);
          left = cd;
        }
      } else {
        t += left;
        casts.push(t);
        left = cd;
      }
    }
    let covered = 0;
    for (let j = 0; j + 1 < casts.length; j++) covered += Math.min(casts[j + 1] - casts[j], dur);
    const last = casts[casts.length - 1];
    totCd += last / Math.max(casts.length - 1, 1);
    totUp += covered / last;
  }
  const res: [number, number] = [totCd / phases, totUp / phases];
  hgCache.set(key, res);
  return res;
}

// ---------------------------------------------------------------- units
const ACTIVE: Record<string, string> = {
  Strafe: 'strafe', StrangeStrafe: 'strafe', SlashingClaws: 'strafe',
  QuickCharge: 'asbuff', HasteSquad: 'asbuff',
  Ceres: 'nuke', Meteor: 'nuke', Volcano: 'nuke', Earthquake: 'nuke', Slash: 'nuke',
  GiantTornado: 'nuke', WideTornado: 'nuke', WaterBlast: 'nuke', WaterSpear: 'nuke',
  FrozenSpike: 'nuke', ThunderStorm: 'nuke', Blizzard: 'nuke', ArrowRain: 'nuke',
  Bombard: 'nuke', PoisonCloud: 'nuke', ShadowAttack: 'nuke', KrakenAttack: 'nuke',
  AutoStrafe: 'strafe', Rampage: 'nuke', MountainFury: 'nuke', PoisonDrone: 'nuke', BallistaSentry: 'nuke',
  VenomBlast: 'nuke', WildFury: 'nuke', DrillBurst: 'nuke', Frost: 'nuke',
  TNTFactory: 'asbuff',
  LightningArrow: 'dmgbuff',
};
const MULTI_HIT_NUKES = new Set(['Meteor', 'Ceres', 'Slash', 'PoisonDrone', 'Blizzard', 'WaterSpear']);
// Water Spear searches ground monsters only: no skill damage on flying waves (dragons still count)
const GROUND_ONLY_NUKES = new Set(['WaterSpear']);
/** A rune that only fits the weapon (Goblin's TNT Damage rune: Hammer slot). */
export const WEAPON_ONLY_RUNES = new Set(['TNTDamageRune']);

// ---------------------------------------------------------------- area of effect
/** A typical monster's body radius: a hit counts when the body touches the area, so every area grows by this much. */
const MONSTER_RADIUS = 0.275;
/** The lane monsters walk on: 5 rows of 0.25, and 9 from the wall to where they appear. */
const LANE_HEIGHT = 1.25;
const LANE_LENGTH = 9;
type AoeShape = { box: [number, number] } | { circle: number } | 'lane';
/** What one hit covers, passive tree radius bonuses included. 'lane' hits every monster on the lane. */
const AOE_SHAPES: Record<string, AoeShape> = {
  Meteor: { box: [1.32, 0.9] }, Ceres: { box: [2.5, 1.8] }, FrozenSpike: { box: [2.0, 1.75] }, Blizzard: { box: [1.1, 0.5] },
  Bombard: { box: [1.1, 0.75] }, CannonBall: { box: [1.1, 0.75] },
  VenomBlast: { box: [2.3, 1.0] }, WildFury: { box: [2.3, 1.0] }, Frost: { box: [3.5, 5.5] },
  PoisonDrone: { circle: 0.6 }, WaterSpear: { circle: 0.4 }, TNT: { box: [1.32, 0.792] },
  Slash: 'lane',
};

/** Area a skill's hit covers, grown by the monster radius and cut to the lane's height; null when it has no area. */
export function aoeArea(skill: string): number | null {
  const s = AOE_SHAPES[skill];
  if (!s) return null;
  if (s === 'lane') return LANE_LENGTH * LANE_HEIGHT;
  if ('box' in s) return (s.box[0] + 2 * MONSTER_RADIUS) * Math.min(s.box[1] + 2 * MONSTER_RADIUS, LANE_HEIGHT);
  const r = s.circle + MONSTER_RADIUS;
  const h = Math.min(r, LANE_HEIGHT / 2);
  return 2 * (h * Math.sqrt(r * r - h * h) + r * r * Math.asin(h / r));
}

/**
 * Units judged by Area DPS instead of total DPS: those with an area skill or area basic attack, on ground waves
 * (the monster density is that of ground monsters).
 */
export function usesAreaDps(unit: Unit, target: Target): boolean {
  if (target !== 'ground' || unit.archer) return false;
  return (unit.activeKind() === 'nuke' && unit.active! in AOE_SHAPES)
    || WEAPONS[unit.weapon]?.Arrow === 'CannonBall'
    || (unit.weapon === 'GoblinTNT' && unit.passives.includes('TNT'))
    || (unit.weapon === 'PoseidonSpear' && unit.passives.includes('WaterSlash'));
}

/** What dps() returns: the unit's total DPS, or its Area DPS (Breakdown.aoe). */
export type Objective = 'total' | 'area';

/** One skill's share of Area DPS: dps = single x factor, factor = 1 + density x area, or the number of targets. */
export interface AoePart { skill: string; label: string; single: number; area: number | null; factor: number; dps: number }

let parentsCache: Map<string, string> | null = null;
function parents(): Map<string, string> {
  if (!parentsCache) {
    parentsCache = new Map();
    for (const [k, v] of Object.entries(UNITS)) {
      for (const p of (v as any).Promos ?? []) parentsCache.set(typeof p === 'string' ? p : p.name, k);
    }
  }
  return parentsCache;
}

const originCache = new Map<string, number>();
export function originCode(name: string): number {
  let v = originCache.get(name);
  if (v === undefined) {
    const parent = parents();
    let n = name;
    while (parent.has(n)) n = parent.get(n)!;
    v = UNITS[n].Code as number;
    originCache.set(name, v);
  }
  return v;
}

export type UnitKind = 'Hero' | 'Tower' | 'Leader' | 'TownArcher';

export class Unit {
  name: string;
  d: any;
  tower: boolean;
  commander: boolean;
  archer = false;
  damage: number;
  interval: number;
  element: string | null;
  cls: string | null;
  attackType: string;
  weaponSlot: string | null;
  passives: string[];
  passiveMods: Record<string, any>;
  auto: any;
  weapon: string;
  active: string | undefined;
  mods: any;
  maxLevel: number;
  bow: boolean;
  weaponType: string | undefined;
  layout: [number, number, number] | null = null;

  constructor(name: string) {
    const d = UNITS[name];
    this.name = name;
    this.d = d;
    this.tower = d.Type === 'Tower';
    this.commander = d.Type === 'Commander';
    this.damage = d.Damage || 0;
    this.interval = d.AttackSpeed || 0;
    this.element = d.Element ?? null;
    this.cls = d.Class ?? null;
    this.attackType = d.AttackType || 'All';
    this.weaponSlot = d.WeaponSlot ?? null;
    this.passives = (d.PassiveSkills ?? []).map((p: any) => p.name);
    this.passiveMods = Object.fromEntries((d.PassiveSkills ?? []).map((p: any) => [p.name, p.Modifiers || {}]));
    const act = d.ActiveSkill || d.AutoSkill || {};
    this.auto = d.ActiveSkill ? (d.AutoSkill || {}) : {};
    this.weapon = d.Weapon || '';
    this.active = act.name;
    this.mods = act.Modifiers || {};
    this.maxLevel = d.MaxLevel || 0;
    const w = d.Weapon || '';
    this.bow = ['Bow', 'ViperBow', 'IgnisBow', 'LightningBow'].includes(w) || WEAPONS[w]?.BaseWeapon === 'Bow';
    this.weaponType = WEAPONS[w]?.Type;
  }

  get kind(): UnitKind {
    return this.archer ? 'TownArcher' : this.tower ? 'Tower' : this.commander ? 'Leader' : 'Hero';
  }

  canHit(target: Target): boolean {
    if (this.attackType === 'Ground') return target !== 'flying';
    if (this.attackType === 'Fly') return FLY_TARGETS.includes(target);
    return true;
  }

  activeKind(): string | undefined {
    return this.active ? ACTIVE[this.active] : undefined;
  }
}

export function townArcher(weapon: string, layout: [number, number, number] | null = null): Unit {
  const u = new Unit('ArcherSquad');
  u.name = 'TownArcher';
  u.archer = true;
  u.tower = true;
  u.element = TREASURES[weapon]?.Element ?? null;
  u.layout = layout;
  return u;
}

/** Units the app offers: max-promotion heroes and towers, and leaders; no summoners, no non-damage units. */
export function appUnits(): string[] {
  const out: string[] = [];
  const names = Object.entries(UNITS)
    .filter(([, v]) => ['Hero', 'Tower'].includes(v.Type) && !v.Promos && v.PriceType !== 'Crystal')
    .map(([k]) => k)
    .concat(Object.entries(UNITS).filter(([, v]) => v.Type === 'Commander').map(([k]) => k));
  for (const k of names) {
    const u = new Unit(k);
    if (u.cls === 'Summoner' || !u.damage || !u.interval) continue;
    out.push(k);
  }
  return out;
}

// ---------------------------------------------------------------- account context
export class Ctx {
  s: Settings;
  tree: Map<string, number>;
  quickPoison: number;
  pskill: Record<string, number>;
  exp: Record<string, number>;
  treasureLevels: Record<string, number>;
  archerTraining: number;
  heroTraining: number;
  springWater: number;
  guildCooldown: number;
  guildLeaderDamage: number;
  guildTowerDamage: number;
  guildCritChance: number;
  guildCritDamage: number;
  colony: Record<string, number>;
  costume: number;
  teamTrio: number;
  archerBonus: number;
  archerPbCc: number;
  archerPbCd: number;
  heroDarkSkeletonCc: number;
  /** Average share of the time Pointed Bone (town archers) and Stone's buff (towers) are up, from their cooldowns and the Hourglass. */
  pbUp = 0;
  stoneUp = 0;
  stoneHaste = 0;
  heavyStone = 0;
  fieldMastery: number;
  solarFireCc: number;
  thorChains: number; // Thor's Chain Lightning Mastery from the team: extra chain targets
  baseElement: string | null = null;
  baseKey: string | null = null;
  baseDamage = 0;
  weapon: string | null = null;
  pwCooldown: number;
  private tcache = new Map<string, number>();

  constructor(s: Settings) {
    this.s = s;
    this.tree = treeValues(s.treeBridges);
    this.quickPoison = s.saraQuickPoison ? SKILLS.QuickPoison.MaxValue : 0.0;
    const lv: Record<string, number> = {};
    for (const [k, v] of Object.entries(PSKILLS)) if (v.Type === 'Player') lv[k] = v.MaxLevel ?? 0;
    for (const o of Object.values(ORBS)) {
      if (o.Type === 'PassiveSkill') {
        const sk = String(o.Stat).split('Skill').join('').split('Atk').join('Damage');
        if (sk in lv) lv[sk] += 1;
      }
    }
    Object.assign(lv, s.playerSkillLevels);
    const cde = Math.min(s.cde, 25) + (s.cde > 25 ? 1 : 0);
    lv.Cooldown = Math.min(PSKILLS.Cooldown.MaxLevel + cde, 50);
    this.pskill = {};
    for (const k of Object.keys(lv)) this.pskill[k] = (lv[k] ?? 0) * PSKILLS[k].LevelPerValue;
    const expLv: Record<string, number> = { ExpHeroDamage: s.expHero, ExpTowerDamage: s.expTower, ExpArcherDamage: s.expArcher };
    this.exp = {};
    for (const k of Object.keys(expLv)) this.exp[k] = (expLv[k] ?? 0) * PSKILLS[k].LevelPerValue;
    this.treasureLevels = {};
    for (const k of ACCOUNT_TREASURES) {
      if (s.treasuresOn?.[k] !== false) this.treasureLevels[k] = TREASURES[k].MaxLevel ?? 1;
    }
    this.archerTraining = s.uniGuild ? SKILLS.ArcherTraining.MaxValue : 0.0;
    this.heroTraining = s.uniGuild ? SKILLS.HeroTraining.MaxValue : 0.0;
    this.springWater = s.springWater ? SKILLS.WaterDrop.MaxValue : 0.0;
    this.guildCooldown = PSKILLS.GuildCooldown.LevelPerValue * s.guildLevel;
    this.guildLeaderDamage = PSKILLS.GuildLeaderDamage.LevelPerValue * s.guildLevel;
    this.guildTowerDamage = PSKILLS.GuildTowerDamage.LevelPerValue * s.guildLevel;
    this.guildCritChance = PSKILLS.GuildCritChance.LevelPerValue * s.guildLevel;
    this.guildCritDamage = PSKILLS.GuildCritDamage.LevelPerValue * s.guildLevel;
    const col: Record<string, number> = {};
    if (s.coloniesComplete) {
      for (const v of Object.values(COLONIES)) col[v.Type] = (col[v.Type] ?? 0) + v.ExtraValue;
    }
    this.colony = col;
    this.costume = 0.01 * (s.costumeLevel - 1);
    this.teamTrio = s.teamArcherTrio;
    // Dark Skeleton III in team: a cooldown above 0 (older saved settings had an on/off switch)
    const dsCd = s.darkSkeletonCooldown ?? ((s as { darkSkeleton?: boolean }).darkSkeleton === false ? 0 : 5);
    const ds = dsCd > 0;
    this.archerBonus = ds ? 0.1 : 0.0;
    // Pointed Bone on the town archers, while it is up (see pbUp)
    this.archerPbCc = ds ? 0.2 : 0.0;
    this.archerPbCd = ds ? skillMax('PointedBone2') : 0.0;
    // and +5% crit chance for heroes
    this.heroDarkSkeletonCc = ds ? 0.05 : 0.0;
    // Edward's Field Mastery: an aura on leaders with Buff 'Damage', so it adds to increased damage like the Damage player skill
    this.fieldMastery = s.edwardFieldMastery ? skillMax('FieldMastery') : 0.0;
    // Solar's leader aura adds to the crit chance of every Fire unit
    this.solarFireCc = s.solarFireCritChance ? skillMax('FireCritChance') : 0.0;
    this.thorChains = s.thorChainMastery ? skillMax('ChainLightningMastery') : 0;
    const base = s.castleBase && CASTLE_BASES.includes(s.castleBase) ? UNITS[s.castleBase] : null;
    if (base) {
      this.baseElement = base.Element;
      this.baseKey = s.castleBase;
      const aura = (base.PassiveSkills as { name: string }[]).find((p) => p.name.endsWith('Base'))!.name;
      this.baseDamage = skillMax(aura);
    }
    this.pwCooldown = 0;
    this.pwCooldown = s.pwCooldown ?? this.cooldown(new Unit('PureWizard'), {}, false);
    const up = (cd: number, dur: number) => (cd <= 0 ? 0 : this.pwCooldown ? hourglassSim(cd, this.pwCooldown, dur)[1] : Math.min(1, dur / cd));
    this.pbUp = ds ? up(dsCd, skillMax('PointedBone2', 'MaxTime')) : 0;
    if (s.stoneCooldown > 0) {
      this.stoneUp = up(s.stoneCooldown, skillMax('StrangeStone', 'MaxTime'));
      this.stoneHaste = skillMax('StrangeStone');
      this.heavyStone = skillMax('HeavyStone');
    }
  }

  t(stat: string, el = 0): number {
    return this.tree.get(treeKey(el, stat)) ?? 0;
  }

  treasure(stat: string): number {
    const key = `${this.weapon}|${stat}`;
    let v = this.tcache.get(key);
    if (v === undefined) {
      v = 0;
      const names = Object.keys(this.treasureLevels).concat(this.weapon ? [this.weapon] : []);
      for (const n of names) {
        const t = TREASURES[n];
        const lvl = this.treasureLevels[n] ?? (t.MaxLevel ?? 1);
        for (const [k, st] of Object.entries(t)) {
          if (k.startsWith('Stat') && (st as any).Name === stat) {
            v += ((st as any).Value ?? 0) + ((st as any).LevelPerValue ?? 0) * (lvl - 1);
          }
        }
      }
      this.tcache.set(key, v);
    }
    return v;
  }

  /** Each treasure's share of `stat` (treasure() is their sum). */
  treasureParts(stat: string): [string, number][] {
    const out: [string, number][] = [];
    const names = Object.keys(this.treasureLevels).concat(this.weapon ? [this.weapon] : []);
    for (const n of names) {
      const t = TREASURES[n];
      const lvl = this.treasureLevels[n] ?? (t.MaxLevel ?? 1);
      let v = 0;
      for (const [k, st] of Object.entries(t)) {
        if (k.startsWith('Stat') && (st as any).Name === stat) v += ((st as any).Value ?? 0) + ((st as any).LevelPerValue ?? 0) * (lvl - 1);
      }
      if (v) out.push([n, v]);
    }
    return out;
  }

  telem(element: string | null, stat: string): number {
    const el = element && element in ELEMENT ? ELEMENT[element] : -1;
    return this.tree.get(treeKey(el, stat)) ?? 0;
  }

  tclass(unit: Unit, stat: string): number {
    return unit.cls === 'Summoner' ? this.t(stat, 6) : 0.0;
  }

  cooldown(unit: Unit, gear: Gear, hourglass = true, skill?: string, mods?: any): number {
    skill = skill ?? unit.active;
    mods = mods ?? unit.mods;
    const base = applyMod(skillMax(skill ?? '', 'Cooldown'), mods.Cooldown);
    const floor = Math.max(applyMod(SKILLS[skill ?? '']?.MaxCooldown ?? 0, mods.MaxCooldown), 1.0);
    let cd = base / (1 + (this.pskill.Cooldown ?? 0) + this.springWater + this.guildCooldown);
    cd -= this.s.sharedSand && !unit.commander ? 1.0 : 0.0;
    cd *= 1 - (gear.Cooldown ?? 0);
    cd -= gear.CooldownInt ?? 0;
    cd = Math.min(Math.max(floor, cd), 9999);
    if (hourglass && this.hourglassApplies(unit)) cd = hourglassSim(cd, this.pwCooldown)[0];
    return cd;
  }

  hourglassApplies(unit: Unit): boolean {
    return Boolean(this.pwCooldown) && !unit.commander && !unit.archer;
  }

  uptime(unit: Unit, gear: Gear, dur: number): number {
    if (!dur) return 0.0;
    const raw = this.cooldown(unit, gear, false);
    if (this.hourglassApplies(unit)) return hourglassSim(raw, this.pwCooldown, dur)[1];
    return Math.min(1.0, dur / raw);
  }
}

// ---------------------------------------------------------------- gear
export function lineRange(name: string): [number, number] {
  const s = ITEMSTATS[name];
  const up = (ITEM_LEVEL - 1) * (s.UpgradePerValue ?? 0);
  return [0.8 * s.BaseMax + up, s.BaseMax + up];
}

export function statLine(name: string, roll: number): number {
  const s = ITEMSTATS[name];
  const up = (ITEM_LEVEL - 1) * (s.UpgradePerValue ?? 0);
  return 0.8 * s.BaseMax + up + roll * 0.2 * s.BaseMax;
}

export function runeRange(name: string): [number, number] {
  const a = ITEMS[name].AbleStat;
  return [a.OverridedMin, a.OverridedMax];
}

export function runeVal(name: string, roll: number): number {
  const a = ITEMS[name].AbleStat;
  return a.OverridedMin + roll * (a.OverridedMax - a.OverridedMin);
}

export function orbVal(name: string, roll: number): number {
  const o = ORBS[name];
  return o.MinValue + roll * (o.MaxValue - o.MinValue);
}

export interface Candidates {
  normal: string[];
  third: string[];
  red: string[];
  runes: string[];
  orbs: string[];
  nLines: number;
  nSpecial: number;
  nRunes: number;
}

/** Skills the Area Skill Damage red line counts for: it's added to the skill's damage value (9 + 100% + 100% = 11). */
function isAreaSkill(skill: string): boolean {
  return ['Area', 'All'].includes(SKILLS[skill]?.AttackType);
}

/** Units with a modelled damage skill the Area Skill Damage red line counts for: their damage skill, TNT or Bomb Arrow. */
export function usesAreaSkillDamage(unit: Unit): boolean {
  return (unit.activeKind() === 'nuke' && isAreaSkill(unit.active!))
    || (unit.weapon === 'GoblinTNT' && unit.passives.includes('TNT')) || unit.passives.includes('BombArrow');
}

/** A unit whose basic attack is chain lightning: the Chain red line adds chain targets. */
export function hasChainLightning(unit: Unit): boolean {
  return unit.weapon === 'Lightning' && unit.passives.includes('ChainLightning');
}

/** Most Chain red lines a unit can wear: one on the accessory, and one on a staff, hammer or bow weapon. */
export function maxChainLines(unit: Unit): number {
  return ['Staff', 'Hammer', 'Bow'].includes(unit.weaponSlot ?? '') ? 2 : 1;
}

export function candidates(unit: Unit): Candidates {
  const normal = ['DamagePercent', 'AttackSpeed', 'CritChance', 'CritDamage'];
  if (unit.element && unit.element in ELEM_DMG_STAT) normal.push(ELEM_DMG_STAT[unit.element]);
  const hasCdActive = unit.activeKind() !== undefined;
  if (hasCdActive) normal.push('Cooldown');
  const red = ['BossDamage', 'AirDamage', ...(hasCdActive ? ['CooldownInt'] : []),
    ...(unit.bow && unit.cls === 'Archer' ? ['MultipleShot'] : []),
    ...(usesAreaSkillDamage(unit) ? ['AreaSkillDamage'] : []),
    ...(hasChainLightning(unit) ? ['Chain'] : [])];
  const third = [...normal, ...red];
  const runes = ['DamageRune', 'DamageFlatRune', 'AttackSpeedRune', 'CritDamageRune', 'BossDamageRune'];
  if (unit.element && unit.element in ELEM_RUNE) runes.push(ELEM_RUNE[unit.element]);
  if (unit.element === 'Poison' && !unit.archer) runes.push('PoisonStackRune');
  if (unit.weapon === 'GoblinTNT') runes.push('TNTDamageRune');
  const ak = unit.activeKind();
  if (ak && ['asbuff', 'dmgbuff', 'strafe'].includes(ak) && SKILLS[unit.active ?? '']?.SupportSkillDurationRune) {
    runes.push('SkillDurationRune');
  }
  const orbs = Object.entries(ORBS)
    .filter(([, o]) => o.Type === 'Passive'
      && !['CrisisDamage', 'StaticFieldDamage', 'CooldownChance', 'ManaRepair'].includes(o.Stat)
      && (!o.RequiredElement || o.RequiredElement === unit.element))
    .map(([k]) => k);
  let [nLines, nSpecial, nRunes] = unit.tower ? [4, 2, 2] : [4, 2, 4];
  if (unit.layout) [nLines, nSpecial, nRunes] = unit.layout;
  return { normal, third, red, runes, orbs, nLines, nSpecial, nRunes };
}

/** Gear stat totals from a selection rolled at `rolls` (optimizer view). */
export function gearDict(lines: readonly string[], specials: readonly string[], runes: readonly string[],
  orb: string | null, rolls: Rolls): Gear {
  const g: Gear = {};
  for (const s of [...lines, ...specials]) g[s] = (g[s] ?? 0) + statLine(s, rolls.line);
  for (const r of runes) {
    const st = ITEMS[r].AbleStat.Stat;
    g[st] = (g[st] ?? 0) + runeVal(r, rolls.rune);
  }
  if (orb) addOrb(g, orb, orbVal(orb, rolls.orb));
  return g;
}

export function addOrb(g: Gear, orb: string, value: number): void {
  const o = ORBS[orb];
  const k = 'orb:' + o.Stat;
  g[k] = (g[k] ?? 0) + value;
  if (o.FixedStat) {
    const f = 'orb:' + o.FixedStat;
    g[f] = (g[f] ?? 0) + o.FixedValue;
  }
}

// ---------------------------------------------------------------- DPS
export interface Breakdown {
  orig: number; flat: number; exp: number; atk: number; inc: number; boss: number; fly: number; more: number;
  cc: number; cd: number; crit: number; resist: number; hit: number; as_inc: number; rate: number;
  basic: number; active: number; cooldown: number | null; cooldownRaw: number | null; kind: string | undefined; arrows: number;
  hits: number; skillHits: number | null;
  /** Part of active (Skill DPS) dealt to enemies other than the main target: Lightning Arrow, chains, Auto Thunder Bolts, Shadow Attack. */
  multi: number;
  blessed: number; soul: number; poison: number; state: number; fly_tree: number;
  /** Poison units only (else null): share of poison damage dealt at once, and the damage-over-time bonus on each hit. */
  poisonInstant: number | null; poisonDot: number | null;
  /** What Skill DPS (active) is made of: each value is DPS, summing to active; sub-lines explain the main skill. */
  skillParts: Source[];
  /** Damage per second of the AoE skills to all the monsters they hit, and each skill's share. Ground waves only. */
  aoe: number; aoeParts: AoePart[];
}

function strafeMult(unit: Unit): number {
  if (unit.cls === 'Archer' || originCode(unit.d.Name) === 17) return 0.5;
  if (originCode(unit.d.Name) === 144) return 1 / 3;
  return 1.0;
}

/** Which timed team buffs are up in one dpsAt() evaluation. */
interface BuffsOn { stone: boolean; pb: boolean }

/**
 * DPS averaged over the uptime of timed team buffs (Stone's buff on towers, Pointed Bone on the town archers):
 * dpsAt() with each buff on and off, weighted by how much of the time it is up.
 */
export function dps(unit: Unit, level: number, gear: Gear, target: Target, ctx: Ctx, out?: { b?: Breakdown },
  objective: Objective = 'total'): number {
  const su = unit.tower && !unit.archer ? ctx.stoneUp : 0;
  const pu = unit.archer ? ctx.pbUp : 0;
  const states: [number, BuffsOn][] = [];
  for (const stone of [true, false]) {
    for (const pb of [true, false]) {
      const w = (stone ? su : 1 - su) * (pb ? pu : 1 - pu);
      if (w > 1e-12) states.push([w, { stone, pb }]);
    }
  }
  if (states.length === 1) return dpsAt(unit, level, gear, target, ctx, out, states[0][1], objective);
  let total = 0;
  const bs: [number, Breakdown][] = [];
  for (const [w, on] of states) {
    const o: { b?: Breakdown } | undefined = out ? {} : undefined;
    total += w * dpsAt(unit, level, gear, target, ctx, o, on, objective);
    if (o?.b) bs.push([w, o.b]);
  }
  if (out && bs.length === states.length) out.b = blendBreakdown(bs);
  return total;
}

/** Uptime-weighted average of breakdowns: numbers averaged, Skill DPS parts averaged by label. */
function blendBreakdown(bs: [number, Breakdown][]): Breakdown {
  const b = { ...bs[0][1] } as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') b[k] = bs.reduce((t, [w, x]) => t + w * ((x as unknown as Record<string, number>)[k] ?? 0), 0);
  }
  b.skillParts = bs[0][1].skillParts.map((p) => ({
    ...p, value: bs.reduce((t, [w, x]) => t + w * (x.skillParts.find((q) => q.label === p.label)?.value ?? 0), 0),
  }));
  const mean = (label: string, k: 'single' | 'dps') =>
    bs.reduce((t, [w, x]) => t + w * (x.aoeParts.find((q) => q.label === label)?.[k] ?? 0), 0);
  b.aoeParts = bs[0][1].aoeParts.map((p) => ({ ...p, single: mean(p.label, 'single'), dps: mean(p.label, 'dps') }));
  return b as unknown as Breakdown;
}

function dpsAt(unit: Unit, level: number, gear: Gear, target: Target, ctx: Ctx, out: { b?: Breakdown } | undefined,
  on: BuffsOn, objective: Objective): number {
  if (!unit.damage || !unit.interval || !unit.canHit(target)) return 0.0;
  const el = unit.element;
  const archer = unit.archer;
  const isEl = el !== null && el in ELEMENT;
  const g = (k: string) => gear[k] ?? 0;
  let orig: number, exp: number;
  if (archer) {
    orig = 3 + ARCHER_ATK_PER_LEVEL * level;
    exp = ctx.exp.ExpArcherDamage;
  } else {
    orig = unit.damage * (1 + HERO_DAMAGE_PER_LEVEL * (level - 1));
    exp = ctx.exp[unit.tower ? 'ExpTowerDamage' : 'ExpHeroDamage'];
  }
  const flat = g('DamageFlat');
  const atk = orig + flat + exp;

  const masteryKey: Record<string, string> = {
    Fire: 'FireMastery', Ice: 'IceMastery', Lightning: 'LightningMastery', Poison: 'PoisonMastery', Physical: 'PhysicalMastery',
  };
  const mastery = ctx.pskill[masteryKey[el ?? ''] ?? ''] ?? 0;
  let inc = mastery + (ctx.pskill.Damage ?? 0) + g('DamagePercent') + g(ELEM_DMG_STAT[el ?? ''] ?? '-');
  if (unit.commander) inc += ctx.guildLeaderDamage + ctx.fieldMastery;
  // Stone III's Heavy Stone: Buff 'Damage' on towers, so it adds to increased damage like Field Mastery
  if (on.stone) inc += ctx.heavyStone;
  if (el && el === ctx.baseElement) inc += ctx.baseDamage;
  if (!archer) {
    inc += ctx.pskill.HeroDamage ?? 0;
    if (unit.cls === 'AttackMage' && unit.passives.includes('ElementalFusion') && ctx.t('ElementalFusion') > 0) {
      inc += applyMod(skillMax('ElementalFusion', 'BaseValue'), unit.passiveMods.ElementalFusion.Value);
    }
    if (unit.weaponType) inc += ctx.t(unit.weaponType + 'Damage');
  } else {
    inc += ctx.costume;
  }

  let boss = 0, fly = 0;
  if (BOSS_TARGETS.includes(target)) {
    boss = g('BossDamage') + (unit.passives.includes('BossHunter') ? skillMax('BossHunter') : 0);
  }
  if (FLY_TARGETS.includes(target)) {
    fly = g('AirDamage') + (unit.passives.includes('WingCutter') ? skillMax('WingCutter') : 0) + (el === 'Lightning' ? 2.0 : 0);
  }

  let more: number;
  if (archer) {
    const prod = (1 + ctx.telem(el, 'Damage'))
      * (1 + ctx.treasure('MoreDamage') + ctx.treasure('ArcherMoreDamage'))
      * (1 + ctx.t('AllUnitDamage'))
      * (1 + g('orb:DamagePercent'))
      * (1 + ctx.archerTraining)
      * (1 + (ctx.colony.ArcherDamage ?? 0));
    more = prod + ctx.archerBonus;
  } else {
    const wdpl = ctx.t((unit.weaponSlot ?? '') + 'DamagePerLevel') * (ITEM_LEVEL - 1);
    const mpd = ctx.telem(el, 'DamagePerMPCost') * Math.max(0.0, -ctx.telem(el, 'MPCost'));
    more = (1 + ctx.telem(el, 'Damage') + mpd)
      * (1 + ctx.treasure('MoreDamage'))
      * (1 + g('orb:DamagePercent'))
      * (1 + ctx.t('AllUnitDamage'))
      * (1 + wdpl)
      * (1 + ctx.tclass(unit, 'Damage'))
      * (1 + (unit.commander ? ctx.t('CommanderAtk') : 0))
      * (1 + (unit.tower ? ctx.guildTowerDamage : ctx.heroTraining))
      * (1 + (unit.tower ? (ctx.colony.TowerDamage ?? 0) : 0));
  }

  let cc = (ctx.pskill.CritChance ?? 0) + g('CritChance') + g('orb:CritChance')
    + ctx.telem(el, 'CritChance') + ctx.tclass(unit, 'CritChance')
    + (archer ? ctx.treasure('ArcherCritChance') + ctx.treasure('CritChance') : ctx.treasure('HeroCritChance'));
  if (archer && on.pb) cc += ctx.archerPbCc;
  if (unit.kind === 'Hero') cc += ctx.heroDarkSkeletonCc;
  cc += ctx.guildCritChance + solarCc(ctx, unit);
  cc = Math.min(cc, 1.0);
  let selfCd = 0;
  for (const p of unit.passives) {
    if (SKILLS[p]?.Buff === 'CritDamage') selfCd += applyMod(skillMax(p), unit.passiveMods[p].Value);
  }
  let cd = BASE_CRIT_DAMAGE + (ctx.pskill.CritDamage ?? 0) + g('CritDamage') + g('orb:CritDamage')
    + ctx.telem(el, 'CritDamage') + ctx.tclass(unit, 'CritDamage')
    + (archer ? ctx.costume + (on.pb ? ctx.archerPbCd : 0) : 0)
    + selfCd
    + (unit.passives.includes('HeadShot')
      ? applyMod(skillMax('HeadShot'), unit.passiveMods.HeadShot.Value) + tskill('HeadShot', 2) : 0);
  if (unit.tower && !archer) cd += ctx.colony.TowerCritDamage ?? 0;
  if (archer) cd += ctx.colony.ArcherCritDamage ?? 0;
  cd += ctx.guildCritDamage;
  const crit = 1 + cc * cd;

  let resist = isEl ? ctx.s.resist : 0.0;
  let state = 1.0;
  if (ctx.s.poisoned && isEl) resist -= ctx.t('DamageToPoisoned');
  if (ctx.s.slowed) state *= 1 + ctx.t('DamageToSlowed');
  if (ctx.s.frozen) state *= 1 + ctx.t('DamageToFrozen');
  if (ctx.s.stunned) state *= 1 + ctx.t('StunDamage');
  const flyTree = 1 + (FLY_TARGETS.includes(target) ? ctx.t('DamageToFlying') : 0);
  const blessed = archer ? 1 + skillMax('BlessingOfHaste') : 1.0;
  const hit = atk * (1 + inc + boss + fly) * more * crit * flyTree * blessed * state / (1 + resist);

  let asInc = g('AttackSpeed') + g('orb:AttackSpeed') + ctx.telem(el, 'AttackSpeed')
    + (archer ? ctx.treasure('ArcherAttackSpeed') + (ctx.pskill.WindArrow ?? 0) : 0)
    + (unit.passives.includes('DualPistols') ? skillMax('DualPistols') : 0)
    + (!archer && originCode(unit.d.Name) === 87 ? ctx.t('ElfAttackSpeed') : 0);
  if (unit.tower && !archer) asInc += ctx.colony.TowerSpeed ?? 0;
  if (archer) asInc += ctx.colony.ArcherSpeed ?? 0;
  if (on.stone) asInc += ctx.stoneHaste; // Strange Stone: Haste on towers
  if (!archer && unit.cls === 'Archer') {
    let trio = ctx.teamTrio;
    if (unit.passives.includes('ArcherTrio') && ctx.t('ArcherTrio') > 0) {
      trio = Math.max(trio, applyMod(skillMax('ArcherTrio'), unit.passiveMods.ArcherTrio.Value));
    }
    asInc += trio;
  }

  const rate = (extra: number, intervalMult = 1.0) =>
    1 / Math.max(unit.interval * intervalMult / (1 + asInc + extra), MIN_INTERVAL);

  const areaSkill = (skill: string) => (isAreaSkill(skill) ? g('AreaSkillDamage') : 0);
  // arrows: damage per attack in hits; hits: how many projectiles or enemies an attack hits
  let arrows = 1, arrowsStrafe = 1;
  if (unit.bow && !archer) {
    if (unit.cls === 'Archer') {
      const ms = unit.passives.includes('MultipleShot')
        ? skillCount(unit, 'MultipleShot', unit.passiveMods.MultipleShot) : 0;
      arrows = 1 + Math.trunc(ctx.t('ArcherMultipleShot') + g('MultipleShot') + ms);
    }
    arrowsStrafe = 1 + Math.trunc(ctx.t('StrafeArrowCount'));
  }
  if (unit.weapon === 'Rock') arrows = arrowsStrafe = 1 + Math.trunc(ctx.t('ExtraRock'));
  let hits = arrows, hitsStrafe = arrowsStrafe;
  // a boss is fought alone: damage that only lands on other enemies counts on ground and flying waves only
  const crowd = !BOSS_TARGETS.includes(target);
  let chainOthers = 0, chainV = 0; // chain lightning: hits per attack that jump to other enemies, and their damage
  let chainSelf = 0, chainSelfHits = 0; // chain lightning: extra damage (in hits) and extra hits on the main target
  if (unit.passives.includes('ThunderHammer') && ctx.t('MultiStrikeZeus') > 0) {
    hits = hitsStrafe = skillCount(unit, 'ThunderHammer', unit.passiveMods.ThunderHammer);
    arrows = arrowsStrafe = hits * skillMax('ThunderHammer');
  }
  if (unit.weapon === 'Lightning' && unit.passives.includes('ChainLightning')) {
    // Thor's Chain Lightning Mastery (a leader aura) adds chain targets to every chain lightning, his own included
    // (Thor always has his own; the team setting gives it to everyone else)
    const mastery = unit.passives.includes('ChainLightningMastery') ? skillMax('ChainLightningMastery') : ctx.thorChains;
    const chains = skillCount(unit, 'ChainLightning', unit.passiveMods.ChainLightning) + ctx.t('ExtraChainLightning') + mastery
      + Math.trunc(g('Chain') + 1e-9);
    // one bolt can hit the same enemy up to 1 time, 3 with the tree's double-hit nodes, and once more if it's a boss
    const maxHits = 1 + (ctx.t('ChainLightningMultiHitChance') >= 1 ? 2 : 0)
      + (BOSS_TARGETS.includes(target) && ctx.t('ChainLightningMultiHitBossChance') >= 1 ? 1 : 0);
    hits = hitsStrafe = Math.min(chains, maxHits);
    const v = applyMod(skillMax('ChainLightning'), unit.passiveMods.ChainLightning.Value) + tskill('ChainLightning', 2);
    // each jump adds the tree's per-chain damage: jump k (from 0) deals v + k * perJump
    const perJump = ctx.t('ChainLightningDamagePerChain');
    const sumHits = (n: number) => n * v + perJump * n * (n - 1) / 2; // damage of the first n jumps, in hits
    // Basic DPS is the first hit; the main target's further hits show as Chain lightning (single) in Skill DPS
    arrows = arrowsStrafe = v;
    chainSelfHits = hits - 1;
    chainSelf = sumHits(hits) - v;
    // each jump is one hit and uses up one chain; the ones the main target can't take land on other enemies
    chainOthers = crowd ? Math.max(0, chains - hits) : 0;
    chainV = chainOthers ? (sumHits(hits + chainOthers) - sumHits(hits)) / chainOthers : 0;
  }
  if (unit.passives.includes('BombArrow')) {
    const bomb = applyMod(skillMax('BombArrow'), unit.passiveMods.BombArrow.Value) + tskill('BombArrow', 2) + areaSkill('BombArrow');
    arrows *= 1 + bomb;
    arrowsStrafe *= 1 + bomb;
  }
  // Goblin's TNT: each attack throws `count` TNTs, each exploding for (TNT value + TNT Damage rune + Area Skill Damage) x hit
  if (unit.weapon === 'GoblinTNT' && unit.passives.includes('TNT')) {
    arrows = arrowsStrafe = skillCount(unit, 'TNT', unit.passiveMods.TNT)
      * (applyMod(skillMax('TNT'), (unit.passiveMods.TNT ?? {}).Value) + tskill('TNT', 2) + g('TNTDamage') + areaSkill('TNT'));
  }
  // Poseidon's Water Slash: each attack hits up to `count` different enemies once for value x hit (one on the main target)
  if (unit.weapon === 'PoseidonSpear' && unit.passives.includes('WaterSlash')) {
    arrows = arrowsStrafe = applyMod(skillMax('WaterSlash'), (unit.passiveMods.WaterSlash ?? {}).Value) + tskill('WaterSlash', 2);
  }
  if (unit.weapon === 'Claw') {
    const dc = Math.min(ctx.t('DoubleClaws'), 1.0);
    arrows *= 1 + dc;
    arrowsStrafe *= 1 + dc;
    hits *= 1 + dc;
    hitsStrafe *= 1 + dc;
  }

  const basic = hit * rate(0) * arrows;
  let act = 0.0;
  const kind = unit.activeKind();
  let cdn: number | null = null;
  let cdRaw: number | null = null;
  let v = 0, up = 0;
  let skillHits: number | null = null;
  let multi = 0.0; // damage to other enemies (part of act)
  let multiEnemies = 1; // how many enemies that damage is spread over (matters for poison only)
  const parts: Source[] = [];
  // the Skill DPS breakdown is only built when asked for (the optimizer calls dps() very often)
  const addPart = out ? (f: () => Source) => { parts.push(f()); } : (_f: () => Source) => {};
  const sk = (n: string) => n.replace(/([a-z])([A-Z])/g, '$1 $2');
  const x2 = (f: number) => '×' + f.toFixed(2);
  const pc = (f: number) => (f * 100).toFixed(2) + '%';
  // AoE skills and their DPS on the main target (before poison). The density is that of ground monsters, so ground waves only.
  const aoeParts: AoePart[] = [];
  const addAoe = (skill: string, label: string, single: number, targets: number | null = null) => {
    const area = targets === null ? aoeArea(skill) : null;
    if ((!out && objective !== 'area') || target !== 'ground' || single <= 0 || (area === null && targets === null)) return;
    aoeParts.push({ skill, label, single, area, factor: targets ?? 1 + ctx.s.monsterDensity * area!, dps: 0 });
  };
  const basicShot = !archer ? WEAPONS[unit.weapon]?.Arrow : undefined;
  if (basicShot === 'CannonBall') addAoe('CannonBall', 'Cannonballs (basic attack)', basic);
  if (unit.weapon === 'PoseidonSpear' && unit.passives.includes('WaterSlash')) {
    addAoe('WaterSlash', 'Water Slash (basic attack)', basic, skillCount(unit, 'WaterSlash', unit.passiveMods.WaterSlash));
  }
  if (kind) {
    const activeName = unit.active!;
    cdn = ctx.cooldown(unit, gear);
    cdRaw = ctx.cooldown(unit, gear, false);
    const areaBonus = areaSkill(activeName);
    v = applyMod(skillMax(activeName), unit.mods.Value) + tskill(activeName, 2) + areaBonus;
    let t = applyMod(skillMax(activeName, 'MaxTime'), unit.mods.Time);
    if (t) {
      t += tskill(activeName, 3);
      if (SKILLS[activeName]?.SupportSkillDurationRune) t += Math.min(g('SkillDuration'), 0.8);
    }
    up = t ? ctx.uptime(unit, gear, t) : 0.0;
    if (archer) up = 1.0;
    if (kind === 'nuke') {
      const sCrit = 1 + Math.min(cc + tskill(activeName, 7), 1.0) * (cd + tskill(activeName, 8));
      let n = MULTI_HIT_NUKES.has(activeName) ? skillCount(unit, activeName, unit.mods) : 1;
      if (activeName === 'Meteor' && ctx.t('MeteorTargeting') < 1) n = 1;
      act = n * v * hit / crit * sCrit / cdn;
      if (GROUND_ONLY_NUKES.has(activeName) && target === 'flying') act = 0;
      skillHits = n;
      // Shadow Attack hits up to `count` different enemies once each: one on the main target, the rest on others
      const enemies = activeName === 'ShadowAttack' && crowd ? skillCount(unit, activeName, unit.mods) : 1;
      if (enemies > 1) {
        multiEnemies = enemies - 1;
        multi += act * multiEnemies;
        act *= enemies;
        skillHits = n * enemies;
      }
      addAoe(activeName, sk(activeName), act);
      addPart(() => ({ label: sk(activeName), value: act, sub: [
        { label: 'Hit before crit', value: hit / crit, text: (hit / crit).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
        { label: 'Skill damage', value: v, text: x2(v) },
        ...(areaBonus ? [{ label: 'of which Area Skill Damage lines', value: areaBonus, text: '+' + areaBonus.toFixed(2) }] : []),
        { label: 'Hits per cast', value: n, text: n.toFixed(2) },
        ...(enemies > 1 ? [{ label: 'Enemies hit (once each)', value: enemies, text: x2(enemies) }] : []),
        { label: 'Skill crit (average)', value: sCrit, text: x2(sCrit) },
        { label: 'Divided by cooldown', value: cdn!, text: cdn!.toFixed(2) + ' s' },
      ] }));
    } else if (kind === 'asbuff') {
      act = hit * (rate(v) - rate(0)) * up * arrows;
      skillHits = hits;
      addPart(() => ({ label: `Extra attacks from ${sk(activeName)}`, value: act, sub: [
        { label: 'Attack speed bonus', value: v, text: '+' + pc(v) },
        { label: 'Uptime', value: up, text: pc(up) },
      ] }));
    } else if (kind === 'strafe') {
      const claw = unit.weapon === 'Claw' || unit.bow ? v : 1.0;
      act = hit * (rate(0, strafeMult(unit)) * arrowsStrafe * claw - rate(0) * arrows) * up;
      skillHits = hitsStrafe;
      addPart(() => ({ label: `Extra damage from ${sk(activeName)}`, value: act, sub: [
        { label: 'Hits per attack', value: hitsStrafe, text: hitsStrafe.toFixed(2) },
        ...(claw !== 1 ? [{ label: 'Skill damage', value: claw, text: x2(claw) }] : []),
        { label: 'Uptime', value: up, text: pc(up) },
      ] }));
    } else if (kind === 'dmgbuff') {
      // Lightning Arrow: while active, each arrow still hits its own target normally, and also deals
      // v times a hit to `others` other nearby enemies (the tree's air bonus adds to v against flying)
      let mult = v;
      if (activeName === 'LightningArrow' && FLY_TARGETS.includes(target)) mult += ctx.t('LightningArrowAirDamage');
      const others = crowd ? skillCount(unit, activeName, unit.mods) : 0;
      act = basic * mult * others * up;
      multi += act;
      skillHits = hits * (1 + others);
      addPart(() => ({ label: `Damage to other enemies from ${sk(activeName)}`, value: act, sub: [
        { label: 'Basic DPS', value: basic, text: basic.toLocaleString('en-US', { maximumFractionDigits: 0 }) },
        { label: 'Skill damage', value: mult, text: x2(mult) },
        { label: 'Other enemies per arrow', value: others, text: others.toFixed(2) },
        { label: 'Uptime', value: up, text: pc(up) },
      ] }));
    }
  }
  // TNT Factory only adds attack speed, so its extra attacks throw TNTs too
  if (unit.weapon === 'GoblinTNT' && unit.passives.includes('TNT')) addAoe('TNT', 'TNT (basic attack)', basic + act);
  const chainRate = rate(0) + (kind === 'asbuff' ? (rate(v) - rate(0)) * up : 0);
  if (chainOthers > 0) {
    const extra = chainRate - rate(0);
    const chainDps = hit * chainV * chainOthers * (rate(0) + extra);
    act += chainDps;
    multi += chainDps;
    addPart(() => ({ label: 'Chain lightning (other enemies)', value: chainDps, sub: [
      { label: 'Other enemies per attack', value: chainOthers, text: chainOthers.toFixed(2) },
      { label: 'Damage per jump (average)', value: chainV, text: x2(chainV) },
      { label: 'Attacks per second', value: rate(0) + extra, text: (rate(0) + extra).toFixed(2) },
    ] }));
  }
  if (chainSelf > 0) {
    const selfDps = hit * chainSelf * chainRate;
    act += selfDps;
    addPart(() => ({ label: 'Chain lightning (single)', value: selfDps, sub: [
      { label: 'Extra hits on the main target', value: chainSelfHits, text: chainSelfHits.toFixed(2) },
      { label: 'Damage per extra hit (average)', value: chainSelf / chainSelfHits, text: x2(chainSelf / chainSelfHits) },
      { label: 'Attacks per second', value: chainRate, text: chainRate.toFixed(2) },
    ] }));
  }
  let soul = 0.0;
  if (unit.passives.includes('SoulConsume') && unit.auto.name === 'HoneyTrap') {
    const sv = applyMod(skillMax('SoulConsume'), (unit.passiveMods.SoulConsume ?? {}).Value) + tskill('SoulConsume', 2);
    const amods = unit.auto.Modifiers || {};
    const hcd = ctx.cooldown(unit, gear, false, 'HoneyTrap', amods);
    let ht = applyMod(skillMax('HoneyTrap', 'MaxTime'), amods.Time) + tskill('HoneyTrap', 3);
    ht += Math.min(g('SkillDuration'), 0.8);
    soul = sv * hit * Math.min(1.0, ht / hcd);
    act += soul;
    addPart(() => ({ label: 'Soul Consume (during Honey Trap)', value: soul }));
  }
  if (unit.active === 'PoisonDrone') {
    const dv = applyMod(skillMax('PoisonDrone'), unit.mods.Value) + tskill('PoisonDrone', 2) + areaSkill('PoisonDrone');
    const drone = basic * ctx.t('SummonDroneOnAttack') * dv;
    act += drone;
    addAoe('PoisonDrone', 'Drones summoned by attacks', drone);
    if (drone) addPart(() => ({ label: 'Drones summoned by attacks (passive tree)', value: drone }));
  }
  if (unit.auto.name === 'AutoThunderBolts' && crowd) {
    const amods = unit.auto.Modifiers || {};
    const bv = applyMod(skillMax('AutoThunderBolts'), amods.Value) + tskill('AutoThunderBolts', 2);
    const bn = skillCount(unit, 'AutoThunderBolts', amods);
    let bcd = ctx.cooldown(unit, gear, false, 'AutoThunderBolts', amods);
    if (kind === 'asbuff' && (unit.active === 'QuickCharge' || unit.active === 'TNTFactory')) bcd /= 1 + v * up;
    const bolts = bn * bv * hit / bcd;
    act += bolts;
    multi += bolts;
    addPart(() => ({ label: 'Auto Thunder Bolts', value: bolts, sub: [
      { label: 'Bolts', value: bn, text: bn.toFixed(2) },
      { label: 'Skill damage', value: bv, text: x2(bv) },
      { label: 'Cooldown', value: bcd, text: bcd.toFixed(2) + ' s' },
    ] }));
  }
  // Death Worm II's Small Worm: a second worm attacking at the main worm's speed, each hit at `wv` times the damage
  let worm = 0.0, wormHit = 0.0;
  if (unit.passives.includes('SmallWorm')) {
    const wv = applyMod(skillMax('SmallWorm'), (unit.passiveMods.SmallWorm ?? {}).Value) + tskill('SmallWorm', 2);
    wormHit = wv * hit;
    worm = wormHit * rate(0) * hits;
    act += worm;
    addPart(() => ({ label: 'Small Worm (second worm, same attack speed)', value: worm, sub: [
      { label: 'Damage per hit', value: wv, text: x2(wv) },
      { label: 'Attacks per second', value: rate(0), text: rate(0).toFixed(2) },
    ] }));
  }
  let poison = 0.0;
  let pr = 0.0;
  let poisonDot: number | null = null;
  const st = archer ? 0 : g('PoisonStack');
  const direct = basic + act - worm - multi; // to the main target
  const qp = quickPoison(ctx, unit);
  let multiPoison = 0.0; // poison on the other enemies
  if (el === 'Poison' && ctx.telem(el, 'Poison') > 0) {
    const k = ctx.telem(el, 'PoisonDoT') + ctx.t('PoisonDamagePerBoost') * st;
    const r = Math.min(1.0, Math.max(0.0, ctx.t('PoisonInstantDamage') + ctx.t('PoisonInstantDamagePerBoost') * st + qp));
    const poisonOn = (d: number) => k * (r * d + (1 - r) * Math.min(d, hit / POISON_DOT_TIME)); // on one enemy hit for d DPS
    poison = poisonOn(direct);
    multiPoison = multi ? multiEnemies * poisonOn(multi / multiEnemies) : 0;
    pr = r;
    poisonDot = k;
    if (worm) {
      // the Small Worm's poison gets no Poison Power: base damage over time and base share dealt at once only
      const k0 = ctx.telem(el, 'PoisonDoT');
      const r0 = Math.min(1.0, Math.max(0.0, ctx.t('PoisonInstantDamage') + qp));
      const wp = k0 * (r0 * worm + (1 - r0) * Math.min(worm, wormHit / POISON_DOT_TIME));
      if (wp) addPart(() => ({ label: 'Small Worm poison (no Poison Power)', value: wp }));
      act += wp;
    }
  }
  if (archer && ctx.weapon === 'PoisonBow') {
    const bow = ctx.treasure('ArcherPoisonDamage') * atk * (1 + inc + boss + fly) * more * blessed
      * (1 + ctx.t('PoisonDamagePerBoost') * st);
    const n = direct / hit;
    const r = Math.min(1.0, Math.max(0.0, ctx.t('PoisonInstantDamage') + qp));
    if (el === 'Poison' && ctx.telem(el, 'Poison') > 0) {
      poison += bow * pr * n;
    } else {
      poison = bow * (r * n + (1 - r) * Math.min(n, 1 / POISON_DOT_TIME));
    }
  }
  if (direct > 0) for (const p of aoeParts) p.single *= 1 + poison / direct;
  // poison on the other enemies counts as multi-target too
  multi += multiPoison;
  poison += multiPoison;
  let aoe = 0;
  for (const p of aoeParts) aoe += p.dps = p.single * p.factor;
  act += poison;
  if (poison) addPart(() => ({ label: 'Poison damage (on basic and skill hits)', value: poison }));
  if (out) {
    out.b = {
      orig, flat, exp, atk, inc, boss, fly, more, cc, cd, crit, resist: 1 + resist, hit, as_inc: asInc,
      rate: rate(0), basic, active: act, skillParts: parts, cooldown: cdn, cooldownRaw: cdRaw, kind, arrows, hits, skillHits, multi, blessed, soul, poison, state, fly_tree: flyTree,
      aoe, aoeParts,
      poisonInstant: poisonDot === null ? null : pr, poisonDot,
    };
  }
  return objective === 'area' ? aoe : basic + act;
}

// ---------------------------------------------------------------- stat sources
/** One contribution to a stat. For more damage, value is a factor (1.25 = ×1.25), except `add` entries. */
export interface Source { label: string; value: number; add?: boolean; sub?: Source[]; text?: string }
export interface StatSources { atk: Source[]; inc: Source[]; more: Source[]; cc: Source[]; cd: Source[]; as: Source[] }
export type SourceNamer = (section: 'treasures' | 'skills' | 'stats' | 'passives', key: string) => string;
export interface GearPart { label: string; gear: Gear }

/** 0.943 -> '94%' */
const upPct = (u: number) => `${(u * 100).toFixed(0)}%`;

const plainName: SourceNamer = (_s, k) => k.replace(/([a-z])([A-Z])/g, '$1 $2');

/**
 * Where each of the Results table's stat rows comes from: the same terms as dps(), listed one by one.
 * tests/app.test.ts checks that every list adds up to dps()'s own value.
 */
export function statSources(unit: Unit, level: number, parts: GearPart[], target: Target, ctx: Ctx,
  name: SourceNamer = plainName): StatSources {
  const el = unit.element;
  const archer = unit.archer;
  const src: StatSources = { atk: [], inc: [], more: [], cc: [], cd: [], as: [] };
  const push = (list: Source[], label: string, value: number) => { if (value) list.push({ label, value }); };
  const gear = (list: Source[], stat: string) => {
    for (const p of parts) push(list, `${p.label}: ${name('stats', stat.replace(/^orb:/, ''))}`, p.gear[stat] ?? 0);
  };
  const treasures = (list: Source[], stat: string) => {
    for (const [n, v] of ctx.treasureParts(stat)) {
      const weapon = TA_WEAPONS.includes(n) ? (archer ? ', equipped' : ', on the town archers') : '';
      push(list, `${name('treasures', n)} (treasure${weapon})`, v);
    }
  };
  const pskill = (list: Source[], k: string) => push(list, `${name('skills', k)} (player skill)`, ctx.pskill[k] ?? 0);
  const factor = (label: string, sub: Source[]) => {
    const v = sub.reduce((s, x) => s + x.value, 0);
    if (v) src.more.push({ label, value: 1 + v, sub: sub.length > 1 ? sub : undefined });
  };

  // attack
  if (archer) push(src.atk, `Base (level ${level})`, 3 + ARCHER_ATK_PER_LEVEL * level);
  else push(src.atk, `Base (level ${level})`, unit.damage * (1 + HERO_DAMAGE_PER_LEVEL * (level - 1)));
  gear(src.atk, 'DamageFlat');
  push(src.atk, 'EXP damage', archer ? ctx.exp.ExpArcherDamage : ctx.exp[unit.tower ? 'ExpTowerDamage' : 'ExpHeroDamage']);

  // increased damage (the row shows it together with boss and air damage)
  const masteryKey: Record<string, string> = {
    Fire: 'FireMastery', Ice: 'IceMastery', Lightning: 'LightningMastery', Poison: 'PoisonMastery', Physical: 'PhysicalMastery',
  };
  if (masteryKey[el ?? '']) pskill(src.inc, masteryKey[el!]);
  pskill(src.inc, 'Damage');
  gear(src.inc, 'DamagePercent');
  if (ELEM_DMG_STAT[el ?? '']) gear(src.inc, ELEM_DMG_STAT[el!]);
  if (unit.commander) push(src.inc, 'Guild: leader damage', ctx.guildLeaderDamage);
  if (unit.commander) push(src.inc, "Edward's Field Mastery (in team)", ctx.fieldMastery);
  if (el && el === ctx.baseElement) push(src.inc, `Castle base: ${castleBaseName(ctx.baseKey!)} (max level)`, ctx.baseDamage);
  if (unit.tower && !archer) push(src.inc, `Stone buff: Heavy Stone (${upPct(ctx.stoneUp)} up-time)`, ctx.heavyStone * ctx.stoneUp);
  if (!archer) {
    pskill(src.inc, 'HeroDamage');
    if (unit.cls === 'AttackMage' && unit.passives.includes('ElementalFusion') && ctx.t('ElementalFusion') > 0) {
      push(src.inc, `${name('passives', 'ElementalFusion')} (passive)`,
        applyMod(skillMax('ElementalFusion', 'BaseValue'), unit.passiveMods.ElementalFusion.Value));
    }
    if (unit.weaponType) push(src.inc, `Passive tree: ${unit.weaponType} damage`, ctx.t(unit.weaponType + 'Damage'));
  } else {
    push(src.inc, `Costume (level ${ctx.s.costumeLevel})`, ctx.costume);
  }
  if (BOSS_TARGETS.includes(target)) {
    gear(src.inc, 'BossDamage');
    if (unit.passives.includes('BossHunter')) push(src.inc, `${name('passives', 'BossHunter')} (passive)`, skillMax('BossHunter'));
  }
  if (FLY_TARGETS.includes(target)) {
    gear(src.inc, 'AirDamage');
    if (unit.passives.includes('WingCutter')) push(src.inc, `${name('passives', 'WingCutter')} (passive)`, skillMax('WingCutter'));
    if (el === 'Lightning') push(src.inc, 'Lightning element vs flying', 2.0);
  }

  // more damage: factors multiplied together
  const one = (label: string, v: number) => factor(label, v ? [{ label, value: v }] : []);
  const tr = (...stats: string[]) => {
    const sub: Source[] = [];
    for (const st of stats) treasures(sub, st);
    return sub;
  };
  if (archer) {
    one('Passive tree: element damage', ctx.telem(el, 'Damage'));
    factor('Treasures', tr('MoreDamage', 'ArcherMoreDamage'));
    one('Passive tree: all unit damage', ctx.t('AllUnitDamage'));
    for (const p of parts) one(`${p.label}: ${name('stats', 'DamagePercent')}`, p.gear['orb:DamagePercent'] ?? 0);
    one('Uni Guild: Archer Training', ctx.archerTraining);
    one('Hell colonies: archer damage', ctx.colony.ArcherDamage ?? 0);
    if (ctx.archerBonus) src.more.push({ label: 'Dark Skeleton III in team (added after the product)', value: ctx.archerBonus, add: true });
  } else {
    const elem: Source[] = [];
    push(elem, 'Passive tree: element damage', ctx.telem(el, 'Damage'));
    push(elem, 'Passive tree: damage per MP cost', ctx.telem(el, 'DamagePerMPCost') * Math.max(0.0, -ctx.telem(el, 'MPCost')));
    factor('Passive tree: element damage', elem);
    factor('Treasures', tr('MoreDamage'));
    for (const p of parts) one(`${p.label}: ${name('stats', 'DamagePercent')}`, p.gear['orb:DamagePercent'] ?? 0);
    one('Passive tree: all unit damage', ctx.t('AllUnitDamage'));
    one(`Passive tree: ${unit.weaponSlot ?? ''} damage per item level`, ctx.t((unit.weaponSlot ?? '') + 'DamagePerLevel') * (ITEM_LEVEL - 1));
    one('Passive tree: class damage', ctx.tclass(unit, 'Damage'));
    if (unit.commander) one('Passive tree: leader damage', ctx.t('CommanderAtk'));
    if (unit.tower) one('Guild: tower damage', ctx.guildTowerDamage);
    else one('Uni Guild: Hero Training', ctx.heroTraining);
    if (unit.tower) one('Elf colonies: tower damage', ctx.colony.TowerDamage ?? 0);
  }

  // crit chance
  pskill(src.cc, 'CritChance');
  gear(src.cc, 'CritChance');
  gear(src.cc, 'orb:CritChance');
  push(src.cc, 'Passive tree: element crit chance', ctx.telem(el, 'CritChance'));
  push(src.cc, 'Passive tree: class crit chance', ctx.tclass(unit, 'CritChance'));
  if (archer) {
    treasures(src.cc, 'ArcherCritChance');
    treasures(src.cc, 'CritChance');
    push(src.cc, `Pointed Bone (Dark Skeleton III, ${upPct(ctx.pbUp)} up-time)`, ctx.archerPbCc * ctx.pbUp);
  } else {
    treasures(src.cc, 'HeroCritChance');
  }
  if (unit.kind === 'Hero') push(src.cc, 'Dark Skeleton III in team', ctx.heroDarkSkeletonCc);
  push(src.cc, 'Guild: crit chance', ctx.guildCritChance);
  push(src.cc, unit.name === 'Solar' ? "Solar's aura (Fire units)" : 'Solar in team (Fire units)', solarCc(ctx, unit));

  // crit damage
  push(src.cd, 'Base crit damage (every unit)', BASE_CRIT_DAMAGE);
  pskill(src.cd, 'CritDamage');
  gear(src.cd, 'CritDamage');
  gear(src.cd, 'orb:CritDamage');
  push(src.cd, 'Passive tree: element crit damage', ctx.telem(el, 'CritDamage'));
  push(src.cd, 'Passive tree: class crit damage', ctx.tclass(unit, 'CritDamage'));
  if (archer) {
    push(src.cd, `Costume (level ${ctx.s.costumeLevel})`, ctx.costume);
    push(src.cd, `Pointed Bone (Dark Skeleton III, ${upPct(ctx.pbUp)} up-time)`, ctx.archerPbCd * ctx.pbUp);
  }
  for (const p of unit.passives) {
    if (SKILLS[p]?.Buff === 'CritDamage') push(src.cd, `${name('passives', p)} (passive)`, applyMod(skillMax(p), unit.passiveMods[p].Value));
  }
  if (unit.passives.includes('HeadShot')) {
    push(src.cd, `${name('passives', 'HeadShot')} (passive)`, applyMod(skillMax('HeadShot'), unit.passiveMods.HeadShot.Value));
    push(src.cd, `Passive tree: ${name('passives', 'HeadShot')}`, tskill('HeadShot', 2));
  }
  if (unit.tower && !archer) push(src.cd, 'Elf colonies: tower crit damage', ctx.colony.TowerCritDamage ?? 0);
  if (archer) push(src.cd, 'Hell colonies: archer crit damage', ctx.colony.ArcherCritDamage ?? 0);
  push(src.cd, 'Guild: crit damage', ctx.guildCritDamage);

  // attack speed
  gear(src.as, 'AttackSpeed');
  gear(src.as, 'orb:AttackSpeed');
  push(src.as, 'Passive tree: element attack speed', ctx.telem(el, 'AttackSpeed'));
  if (archer) {
    treasures(src.as, 'ArcherAttackSpeed');
    pskill(src.as, 'WindArrow');
  }
  if (unit.passives.includes('DualPistols')) push(src.as, `${name('passives', 'DualPistols')} (passive)`, skillMax('DualPistols'));
  if (!archer && originCode(unit.d.Name) === 87) push(src.as, 'Passive tree: elf attack speed', ctx.t('ElfAttackSpeed'));
  if (unit.tower && !archer) push(src.as, 'Elf colonies: tower attack speed', ctx.colony.TowerSpeed ?? 0);
  if (unit.tower && !archer) push(src.as, `Stone buff: Strange Stone (${upPct(ctx.stoneUp)} up-time)`, ctx.stoneHaste * ctx.stoneUp);
  if (archer) push(src.as, 'Hell colonies: archer attack speed', ctx.colony.ArcherSpeed ?? 0);
  if (!archer && unit.cls === 'Archer') {
    const own = unit.passives.includes('ArcherTrio') && ctx.t('ArcherTrio') > 0
      ? applyMod(skillMax('ArcherTrio'), unit.passiveMods.ArcherTrio.Value) : 0;
    if (own > ctx.teamTrio) push(src.as, `${name('passives', 'ArcherTrio')} (own passive)`, own);
    else push(src.as, `${name('passives', 'ArcherTrio')} (teammate)`, ctx.teamTrio);
  }
  return src;
}

// ---------------------------------------------------------------- optimizer
export function* multisets<T>(items: readonly T[], k: number): Generator<T[]> {
  if (!items.length || !k) {
    yield [];
    return;
  }
  const n = items.length;
  const idx = new Array<number>(k).fill(0);
  while (true) {
    yield idx.map((i) => items[i]);
    let i = k - 1;
    while (i >= 0 && idx[i] === n - 1) i--;
    if (i < 0) return;
    const v = idx[i] + 1;
    for (let j = i; j < k; j++) idx[j] = v;
  }
}

export interface Selection { lines: string[]; specials: string[]; runes: string[]; orb: string | null }
/** dps is the objective's value: total DPS or Area DPS. */
export interface OptimizeResult { dps: number; sel: Selection }

export function optimize(unit: Unit, level: number, target: Target, ctx: Ctx, rolls: Rolls,
  excludeOrbs: readonly string[] = [], objective: Objective = 'total'): OptimizeResult {
  const c = candidates(unit);
  // the lines can be split over the items so that no item holds a Cooldown −s line with two Cooldown % lines:
  // an item with a Cooldown −s line (in its third slot) takes at most one Cooldown % normal line
  const perItemNormal = c.nLines / N_ITEMS;
  const cooldownSplitOk = (ln: string[], sp: string[]) => {
    const f = count(sp, 'CooldownInt');
    return !f || count(ln, 'Cooldown') <= f + (N_ITEMS - f) * perItemNormal;
  };
  const allowed = c.orbs.filter((o) => !excludeOrbs.includes(o));
  const orbs: (string | null)[] = allowed.length ? allowed : [null];
  let bestV = -1;
  let best: Selection | null = null;
  let runesSel: string[] = c.nRunes ? new Array(c.nRunes).fill('DamageRune') : [];
  const same = (a: Selection | null, b: Selection | null) => JSON.stringify(a) === JSON.stringify(b);
  for (let iter = 0; iter < 5; iter++) {
    const prev = best;
    for (const ln of multisets(c.normal, c.nLines)) {
      for (const sp of multisets(c.third, c.nSpecial)) {
        if (count(sp, 'MultipleShot') > (unit.weaponSlot === 'Bow' ? 2 : 1)) continue;
        if (count(sp, 'Chain') > maxChainLines(unit)) continue;
        if (count(ln, 'Cooldown') + count(sp, 'Cooldown') + count(sp, 'CooldownInt') > 2 * c.nSpecial) continue;
        if (!cooldownSplitOk(ln, sp)) continue;
        const both = [...ln, ...sp];
        if (both.some((x) => count(both, x) > 2 * N_ITEMS)) continue;
        // lines and orb together: the orb changes which lines are best (crit chance cap, for one)
        const g = gearDict(ln, sp, runesSel, null, rolls);
        for (const ob of orbs) {
          const go = ob ? { ...g } : g;
          if (ob) addOrb(go, ob, orbVal(ob, rolls.orb));
          const v = dps(unit, level, go, target, ctx, undefined, objective);
          if (v > bestV) {
            bestV = v;
            best = { lines: ln, specials: sp, runes: runesSel, orb: ob };
          }
        }
      }
    }
    const { lines: ln, specials: sp } = best!;
    for (const rs of multisets(c.runes, c.nRunes)) {
      if (rs.some((r) => r !== 'PoisonStackRune' && count(rs, r) > 2
        && ITEMSTATS[ITEMS[r].AbleStat.Stat]?.Duplication === 'FALSE')) continue;
      if (rs.some((r) => WEAPON_ONLY_RUNES.has(r) && count(rs, r) > 1)) continue;
      for (const ob of orbs) {
        const v = dps(unit, level, gearDict(ln, sp, rs, ob, rolls), target, ctx, undefined, objective);
        if (v > bestV) {
          bestV = v;
          best = { lines: ln, specials: sp, runes: rs, orb: ob };
        }
      }
    }
    runesSel = best!.runes;
    if (same(best, prev)) break;
  }

  // The steps above can stop where only a joint change helps (say one line and one rune swapped together).
  // Try every change of one slot, or of one slot in each of two groups, with every orb; repeat while it helps.
  type Group = 'lines' | 'specials' | 'runes';
  const options: Record<Group, readonly string[]> = { lines: c.normal, specials: c.third, runes: c.runes };
  const ordered = (xs: string[], order: readonly string[]) => [...xs].sort((x, y) => order.indexOf(x) - order.indexOf(y));
  const swaps = (sel: Selection, grp: Group): Selection[] => {
    const out: Selection[] = [];
    const cur = sel[grp];
    for (const from of new Set(cur)) {
      for (const to of options[grp]) {
        if (to === from) continue;
        const next = [...cur];
        next[next.indexOf(from)] = to;
        out.push({ ...sel, [grp]: ordered(next, options[grp]) });
      }
    }
    return out;
  };
  const linesOk = (ln: string[], sp: string[]) => {
    if (count(sp, 'MultipleShot') > (unit.weaponSlot === 'Bow' ? 2 : 1)) return false;
    if (count(sp, 'Chain') > maxChainLines(unit)) return false;
    if (count(ln, 'Cooldown') + count(sp, 'Cooldown') + count(sp, 'CooldownInt') > 2 * c.nSpecial) return false;
    if (!cooldownSplitOk(ln, sp)) return false;
    const both = [...ln, ...sp];
    return !both.some((x) => count(both, x) > 2 * N_ITEMS);
  };
  const runesOk = (rs: string[]) => !rs.some((r) => (r !== 'PoisonStackRune' && count(rs, r) > 2
    && ITEMSTATS[ITEMS[r].AbleStat.Stat]?.Duplication === 'FALSE') || (WEAPON_ONLY_RUNES.has(r) && count(rs, r) > 1));
  const groups = (['lines', 'specials', 'runes'] as Group[]).filter((grp) => best![grp].length);
  for (let pass = 0; pass < 20; pass++) {
    const from = best!;
    const near: Selection[] = [];
    for (let i = 0; i < groups.length; i++) {
      const one = swaps(from, groups[i]);
      near.push(...one);
      for (let j = i + 1; j < groups.length; j++) for (const s1 of one) near.push(...swaps(s1, groups[j]));
    }
    for (const s1 of near) {
      if (!linesOk(s1.lines, s1.specials) || !runesOk(s1.runes)) continue;
      const g = gearDict(s1.lines, s1.specials, s1.runes, null, rolls);
      for (const ob of orbs) {
        const go = ob ? { ...g } : g;
        if (ob) addOrb(go, ob, orbVal(ob, rolls.orb));
        const v = dps(unit, level, go, target, ctx, undefined, objective);
        if (v > bestV * (1 + 1e-12)) {
          bestV = v;
          best = { ...s1, orb: ob };
        }
      }
    }
    if (best === from) break;
  }
  return { dps: bestV, sel: best! };
}
