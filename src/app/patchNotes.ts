/** Release notes, newest first. The first entry's version is the app version shown in the footer. */
export interface Release { version: string; notes: (string | NoteGroup)[] }
/** Notes under their own heading. */
export interface NoteGroup { title: string; notes: string[] }

export const RELEASES: Release[] = [
  {
    version: '1.6.0',
    notes: [
      'New Level / Gold switch next to the level.',
    ],
  },
  {
    version: '1.5.2',
    notes: [
      "Fixed a bug where Sara didn't count her own Quick Poison if the setting wasn't on.",
    ],
  },
  {
    version: '1.5.1',
    notes: [
      'Links to the site now show a preview card (title, description and image) when shared on Discord, Reddit and other apps',
      'Clearer page title and description in search results',
    ],
  },
  {
    version: '1.5.0',
    notes: [
      {
        title: 'QOL',
        notes: [
          'Each hero now keeps its own loadouts and level.',
          'New "What to upgrade next" list',
          'New Share button: copies a link to a loadout with its unit, level, target and settings',
          'Picking a line, rune or orb now fills in its max roll',
          'Goblin: only one TNT Damage rune per item can be picked',
        ],
      },
    ],
  },
  {
    version: '1.4.1',
    notes: [
      'Updated to Grow Castle 1.51.12',
      'Added a short tutorial for first time users',
      'Added credits',
    ],
  },
  {
    version: '1.4.0',
    notes: [
      {
        title: 'Units',
        notes: [
          'Added heroes: Tinker (left), Ice Sorceress (blizzard), Dark Rogue (right), Poseidon (water spear) and Goblin (TNT portal)',
          'Renamed units',
        ],
      },
      {
        title: 'Area DPS',
        notes: [
          'New Area DPS row in Results for units with an area skill',
          'For those units, Optimal now finds the gear with the highest Area DPS, and % of Optimal compares Area DPS.',
          'New Advanced section in Settings with the monster density (1.5 by default).',
        ],
      },
    ],
  },
  {
    version: '1.3.2',
    notes: [
      'More damage breakdown shows each source as a multiplier (×1.15) instead of a percentage, since they multiply together.',
    ],
  },
  {
    version: '1.3.1',
    notes: [
      'Simplified the Single Target DPS and Multi-Target DPS tooltips.',
    ],
  },
  {
    version: '1.3.0',
    notes: [
      'Added multi-target dps row to results for relevant units',
      'Added Thor as settable leader and Unit',
      'Added chain lightning to items',
      'Added model for how chain lightning works.',
    ],
  },
  {
    version: '1.2.1',
    notes: [
      "Lightning Arrow fixed: each arrow hits its own target normally and also deals 480% to 2 other nearby enemies (580% against flying). Before, the 480% wrongly went to the main target.",
    ],
  },
  {
    version: '1.2.0',
    notes: [
      'Added Solar Buff in Team Settings',
    ],
  },
  {
    version: '1.1.3',
    notes: [
      'Cooldown lines: an item can hold two Cooldown % lines again, just not together with a Cooldown -s line. The Optimal search, Copy to new loadout and the loadout editor follow this rule.',
    ],
  },
  {
    version: '1.1.2',
    notes: [
      "New team option: Stone buff. Enter Stone's Strange Stone cooldown in seconds (0 = Stone not in team, the default). While it's up, towers get +100% attack speed and +100% damage (Heavy Stone).",
      "Dark Skeleton buff is now a cooldown: enter Pointed Bone's cooldown in seconds (0 = Dark Skeleton III not in team). The default is 5 s, for 100% up-time. Your saved setting carries over.",
    ],
  },
  {
    version: '1.1.1',
    notes: [
      'Results: poison units get two green rows, Instant poison share and Poison DoT damage increase.',
      "Town archer: with the Poison Bow selected, a note under the weapon explains that the bow's +100% poison damage is a separate damage over time that ignores resistance.",
      'The Optimal search is about 3× faster.',
    ],
  },
  {
    version: '1.1.0',
    notes: [
      'Treasures: Golden Heart and Gold Bar removed (they only gave gold). Sharp Arrow and Mechanic Quiver added.',
      'Treasures: each has an on/off checkbox and always counts at max level. By default Power Glove is on, Sharp Arrow and Mechanic Quiver are off.',
      'New Castle settings: pick your castle base (Stone, Fire, Poison, Lightning or Frozen, at max level). It adds +15.05% increased damage to units of its element.',
      "New team option: Edward in team. Field Mastery gives leaders +10% increased damage.",
      'Area Skill Damage red line added for units with an area skill (Meteor, Ceres, Thunder Storm, Bombard, Frozen Spike, Drill Burst, Wild Fury, Venom Blast, Frost). It multiplies the skill\'s damage, and the Optimal search can pick it.',
      'Death Worm II: its Small Worm is now counted. It attacks at the main worm\'s speed for full damage, and its poison gets no Poison Power bonus.',
      'Cooldown % lines: at most one per item. The Optimal search respects this, and the loadout editor no longer offers a second one on the same item.',
      'Results: Skill DPS has a breakdown tooltip listing what makes up the skill\'s damage.',
      'Results: More damage is shown as a percentage, and every value has at least 2 decimal places.',
      'Version number and patch notes at the bottom right of the page.',
    ],
  },
  { version: '1.0.0', notes: ['First release.'] },
];

export const APP_VERSION = RELEASES[0].version;
