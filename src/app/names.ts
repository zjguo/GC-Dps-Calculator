// Display names. All player-facing names live in src/data/names.json: edit that file to rename anything.
import names from '../data/names.json';
import { appUnits, Unit, type UnitKind } from '../model/model';

const N = names as Record<string, Record<string, string>>;
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2');
const pick = (section: string, key: string) => N[section]?.[key] ?? words(key);

export const unitName = (k: string) => pick('units', k);
export const statName = (k: string) => pick('stats', k);
export const treasureName = (k: string) => pick('weapons', k);
export const runeName = (k: string) => pick('runes', k);
export const orbName = (k: string) => pick('orbs', k);
export const weaponName = (k: string) => pick('weapons', k);
export const skillName = (k: string) => pick('skills', k);
/** Names for the Results breakdown tooltips. */
export const sourceName = (section: 'treasures' | 'skills' | 'stats' | 'passives', k: string) =>
  section === 'stats' ? statName(k) : section === 'treasures' ? pick('weapons', k) : skillName(k);

export interface UnitOption { key: string; name: string; kind: UnitKind; element: string | null }

export const KIND_LABEL: Record<UnitKind, string> = { Hero: 'Heroes', Tower: 'Towers', Leader: 'Leaders', TownArcher: 'Town Archer' };
const KIND_ORDER: UnitKind[] = ['TownArcher', 'Hero', 'Tower', 'Leader'];

/** Units the model knows but the app doesn't offer. */
export const HIDDEN_UNITS = new Set([
  'ArchitectA2', 'ArchitectB2', 'ArchitectC2', 'CannoneerII', 'FammeSuccubus', 'CuteSuccubus', 'DarkHunter',
  'DarkSkeletonB', 'DarkSkeletonIII', 'DarkSkeletonCII', 'DarkRanger', 'DeepAssassin', 'ElizabethIIA', 'ElizabethIIB',
  'IceWindy', 'FireWindy', 'FlameOgre', 'GiantOgre', 'GoblinRedII', 'GoblinDr', 'HalfElfII', 'RogueIII', 'DarkRogueII',
  'VenomVoodoo', 'StingVoodooII', 'StunZeus2', 'Sniper', 'TrapAssassin', 'WhiteElf',
  'PoseidonAII', 'PoseidonBII', 'RocketManII',
  'Thor', 'DarkLightningSorcerer', 'IgnisIIIA', 'IgnisIIIB', 'TinkerIIIA', 'TinkerIIIB', 'DarkSorceressIII',
  // active or auto skill with no damage modelled
  'DarkIceWizard', 'DarkIceSorcerer', 'ThornWormII',
]);

export const UNIT_LIST: UnitOption[] = [
  { key: 'TownArcher', name: unitName('TownArcher'), kind: 'TownArcher' as UnitKind, element: null },
  ...appUnits().filter((k) => !HIDDEN_UNITS.has(k)).map((k) => {
    const u = new Unit(k);
    return { key: k, name: unitName(k), kind: u.kind, element: u.element };
  }),
].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name));
