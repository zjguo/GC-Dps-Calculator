// Game data tables (extracted from Grow Castle 1.51.11, not yet compared with 1.51.12). Typed loosely: the model reads them like the game does.
import unitsJson from '../data/units.json';
import skillsJson from '../data/skills.json';
import orbsJson from '../data/orbs.json';
import itemStatsJson from '../data/itemStats.json';
import itemsJson from '../data/items.json';
import treasuresJson from '../data/treasures.json';
import playerSkillsJson from '../data/playerSkills.json';
import passiveTreeJson from '../data/passiveTree.json';
import weaponsJson from '../data/weapons.json';
import coloniesJson from '../data/colonies.json';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Table = Record<string, any>;

export const UNITS: Table = unitsJson as Table;
export const SKILLS: Table = skillsJson as Table;
export const ORBS: Table = orbsJson as Table;
export const ITEMSTATS: Table = itemStatsJson as Table;
export const ITEMS: Table = itemsJson as Table;
export const TREASURES: Table = treasuresJson as Table;
export const PSKILLS: Table = playerSkillsJson as Table;
export const TREE: any = passiveTreeJson;
export const WEAPONS: Table = weaponsJson as Table;
export const COLONIES: Table = coloniesJson as Table;

export const DATA_VERSION = '1.51.12';
