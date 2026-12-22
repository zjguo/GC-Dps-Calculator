// Defaults a first-time visitor sees. Edit these to change what most players start with.
import { DEFAULT_SETTINGS, type Settings } from '../model/model';

export const DEFAULT_UNIT = 'SharpenSuccubus';
export const DEFAULT_LEVEL = 50000;
export const DEFAULT_FLYING = false;
export const DEFAULT_BOSS = false;

export const DEFAULTS: Settings = {
  ...DEFAULT_SETTINGS,
  stunned: true,
  archerCount: 20,
  costumeLevel: 6, // max
  treasuresOn: { PowerGlove: true, SharpArrow: false, MechanicQuiver: false },
  // e.g. resist: 0.5, expHero: 300, ...
};

/** Shown by the ⓘ next to the resistance field. */
export const RESIST_HINTS: [string, number][] = [
  ['Devil Horn 0–3', 0],
  ['Devil Horn 4', 0.5],
  ['Devil Horn 5', 0.85],
  ['Bone Dragon', 0.5],
];
