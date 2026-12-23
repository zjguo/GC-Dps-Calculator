// Share links: one loadout with its unit, level, target and settings, packed into the page address after "#b=".
// The part after # never reaches a server. Links come from strangers, so everything read from one is checked.
import { ITEMS, ITEMSTATS, ORBS, PSKILLS } from '../model/data';
import { ACCOUNT_TREASURES, CASTLE_BASES, TA_WEAPONS, type Settings } from '../model/model';
import { DEFAULTS } from './defaults';
import { emptyLoadout, MAX_LINES, MAX_RUNES, type Loadout } from './loadout';
import { UNIT_LIST } from './names';

export interface SharedBuild { unit: string; level: number; flying: boolean; boss: boolean; settings: Settings; loadout: Loadout }

const PREFIX = '#b=';
const VERSION = 1;

/**
 * Links hold only the settings that differ from these. Never change a value here, or old links change meaning
 * (DEFAULTS may change freely). A setting added later is not listed, so links always hold it.
 */
const LINK_BASE: Partial<Settings> = {
  resist: 0.85, poisoned: true, slowed: true, frozen: true, stunned: true,
  expHero: 0, expTower: 0, expArcher: 0,
  treasuresOn: { PowerGlove: true, SharpArrow: false, MechanicQuiver: false },
  playerSkillLevels: {}, cde: 26, guildLevel: 20, uniGuild: true, coloniesComplete: true,
  springWater: true, treeBridges: false, pwCooldown: null, sharedSand: true, saraQuickPoison: true,
  darkSkeletonCooldown: 5, stoneCooldown: 0, edwardFieldMastery: false, solarFireCritChance: false, thorChainMastery: false,
  castleBase: null, teamArcherTrio: 0, archerCount: 20, costumeLevel: 6, monsterDensity: 1.5,
};

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

function toBase64Url(s: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

export function encodeBuild(b: SharedBuild): string {
  const l = b.loadout;
  const settings: Obj = {};
  for (const [k, v] of Object.entries(b.settings)) {
    if (JSON.stringify(v) !== JSON.stringify((LINK_BASE as Obj)[k])) settings[k] = v;
  }
  const data = {
    v: VERSION, u: b.unit, l: b.level, t: (b.flying ? 1 : 0) + (b.boss ? 2 : 0), s: settings, n: l.name,
    ...(b.unit === 'TownArcher' ? { w: l.weapon, y: l.taLayout } : {}),
    i: l.items.map((it) => [it.lines.map((e) => [e.stat, e.value]), it.runes.map((e) => [e.rune, e.value])]),
    o: [l.orb.name, l.orb.value],
  };
  return PREFIX + toBase64Url(JSON.stringify(data));
}

export const isShareHash = (hash: string): boolean => hash.startsWith(PREFIX);

const num = (x: unknown, fallback: number, min: number, max: number): number =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : fallback;
/** 0 = not in team; anything else stays long enough for the cooldown simulation. */
const cooldown = (x: unknown, fallback: number): number => (x === 0 ? 0 : num(x, fallback, 1, 3600));

/** [key, value] of a line, rune or orb; an unknown key gives an empty slot. */
function entry(x: unknown, table: Record<string, unknown>, ok: (k: string) => boolean = () => true): [string, number | null] {
  const [k, v] = list(x);
  if (typeof k !== 'string' || !Object.hasOwn(table, k) || !ok(k)) return ['', null];
  return [k, typeof v === 'number' && Number.isFinite(v) ? Math.min(1e6, Math.max(0, v)) : null];
}

function readSettings(x: unknown): Settings {
  const d = structuredClone({ ...DEFAULTS, ...LINK_BASE }) as Settings;
  const s = isObj(x) ? x : {};
  const has = (k: keyof Settings) => Object.hasOwn(s, k);
  for (const k of Object.keys(d) as (keyof Settings)[]) {
    if (typeof d[k] === 'boolean' && typeof s[k] === 'boolean') (d as unknown as Obj)[k] = s[k];
  }
  d.resist = num(s.resist, d.resist, 0, 100);
  for (const k of ['expHero', 'expTower', 'expArcher'] as const) d[k] = num(s[k], d[k], 0, 1e9);
  d.cde = num(s.cde, d.cde, 0, 26);
  d.guildLevel = num(s.guildLevel, d.guildLevel, 0, 20);
  if (has('pwCooldown')) d.pwCooldown = s.pwCooldown === null ? null : cooldown(s.pwCooldown, 0);
  d.darkSkeletonCooldown = cooldown(s.darkSkeletonCooldown, d.darkSkeletonCooldown);
  d.stoneCooldown = cooldown(s.stoneCooldown, d.stoneCooldown);
  d.teamArcherTrio = num(s.teamArcherTrio, d.teamArcherTrio, 0, 100);
  d.archerCount = num(s.archerCount, d.archerCount, 1, 1000);
  d.costumeLevel = num(s.costumeLevel, d.costumeLevel, 1, 100);
  d.monsterDensity = num(s.monsterDensity, d.monsterDensity, 0, 100);
  if (typeof s.castleBase === 'string' && CASTLE_BASES.includes(s.castleBase)) d.castleBase = s.castleBase;
  if (isObj(s.treasuresOn)) {
    d.treasuresOn = {};
    for (const k of ACCOUNT_TREASURES) if (typeof s.treasuresOn[k] === 'boolean') d.treasuresOn[k] = s.treasuresOn[k];
  }
  if (isObj(s.playerSkillLevels)) {
    for (const k of Object.keys(PSKILLS)) {
      if (typeof s.playerSkillLevels[k] === 'number') d.playerSkillLevels[k] = Math.round(num(s.playerSkillLevels[k], 0, 0, 1e5));
    }
  }
  return d;
}

/** The build in a link, or null when the link is damaged or made by a newer version. */
export function decodeBuild(hash: string): SharedBuild | null {
  if (!isShareHash(hash) || hash.length > 20000) return null;
  try {
    const d: unknown = JSON.parse(fromBase64Url(hash.slice(PREFIX.length)));
    if (!isObj(d) || d.v !== VERSION || !UNIT_LIST.some((u) => u.key === d.u) || !Array.isArray(d.i)) return null;
    const name = typeof d.n === 'string' ? d.n.trim().slice(0, 24) : '';
    const l = emptyLoadout(name || 'Shared');
    if (typeof d.w === 'string' && TA_WEAPONS.includes(d.w)) l.weapon = d.w;
    if (d.y === 'runes') l.taLayout = 'runes';
    l.items.forEach((it, i) => {
      const [lines, runes] = list(list(d.i)[i]);
      for (let k = 0; k < MAX_LINES; k++) {
        const [stat, value] = entry(list(lines)[k], ITEMSTATS);
        it.lines[k] = { stat, value };
      }
      for (let k = 0; k < MAX_RUNES; k++) {
        const [rune, value] = entry(list(runes)[k], ITEMS, (r) => Boolean(ITEMS[r].AbleStat?.Stat));
        it.runes[k] = { rune, value };
      }
    });
    const [orb, orbValue] = entry(d.o, ORBS);
    l.orb = { name: orb, value: orbValue };
    const t = num(d.t, 0, 0, 3);
    return {
      unit: d.u as string, level: Math.round(num(d.l, 1, 1, 1e9)), flying: (t & 1) !== 0, boss: (t & 2) !== 0,
      settings: readSettings(d.s), loadout: l,
    };
  } catch {
    return null;
  }
}
