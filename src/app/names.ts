// Display names. All player-facing names live in src/data/names.json: edit that file to rename anything.
import names from '../data/names.json';
import { appUnits, Unit, type UnitKind } from '../model/model';

const N = names as Record<string, Record<string, string>>;
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2');
const pick = (section: string, key: string) => N[section]?.[key] ?? words(key);

export const unitName = (k: string) => pick('units', k);
export const statName = (k: string) => pick('stats', k);
export const runeName = (k: string) => pick('runes', k);
export const orbName = (k: string) => pick('orbs', k);
export const weaponName = (k: string) => pick('weapons', k);
export const skillName = (k: string) => pick('skills', k);

export interface UnitOption { key: string; name: string; kind: UnitKind; element: string | null }

export const KIND_LABEL: Record<UnitKind, string> = { Hero: 'Heroes', Tower: 'Towers', Leader: 'Leaders', TownArcher: 'Town Archer' };
const KIND_ORDER: UnitKind[] = ['TownArcher', 'Hero', 'Tower', 'Leader'];

export const UNIT_LIST: UnitOption[] = [
  { key: 'TownArcher', name: unitName('TownArcher'), kind: 'TownArcher' as UnitKind, element: null },
  ...appUnits().map((k) => {
    const u = new Unit(k);
    return { key: k, name: unitName(k), kind: u.kind, element: u.element };
  }),
].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name));
