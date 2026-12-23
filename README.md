# GC DPS Calculator

Compare up to three Grow Castle gear loadouts (items, runes and orb) for one unit against the optimal gear.

**Live site: https://zjguo.github.io/GC-Dps-Calculator/**

Unofficial fan tool. Not affiliated with Raongames. Game data: Grow Castle 1.51.12.

## Using it

1. Pick a **unit** (town archer, max-promotion heroes, towers and leaders; summoners are not modelled), its **level**, and the **target**: tick Flying and/or Boss (neither = ground), set its element resistance (ⓘ lists typical values) and tick the status effects it is kept under.
2. Enter your gear in **Loadout 1**, or press **Fill from Optimal** and edit from there. **+** adds a loadout (copy of the current one), up to three.
3. The **Results** panel shows each loadout's DPS and its share of the optimal DPS. Units with an area skill also get an **Area DPS** row against ground waves (hover it for the breakdown); their optimal gear and % of Optimal go by Area DPS. **Show more** adds basic and skill DPS, the skill cooldown and its average with Pure Wizard's Hourglass, attack, increased and more damage, crit and attack speed.
4. The **🔒 Optimal** tab shows the best lines, runes and orb the model finds. *Roll quality from* decides how good those rolls are:
   - **Auto**: the first complete loadout's roll quality (every line, rune and orb filled), else max rolls
   - **Max rolls**: every line, rune and orb at the top of its roll range
   - a named loadout
5. **⚙ Settings** holds account levels (EXP, treasures, player skills, guild, colonies, passive tree), team (Pure Wizard, Shared Sand, Sara, Dark Skeleton, Edward, Archer Trio) and castle base, plus the monster density for Area DPS under **Advanced**. Most players never need to open it.

Values are typed as the game shows them (`18.4` for 18.4 %, `1.84` for a −1.84 s cooldown line). A red outline means the unit can't use that line, rune or orb (it is not counted); amber means the value is outside the usual roll range (it is still counted). Everything is saved in your browser.

## Development

```
npm install
npm run dev        # local server
npm test           # model tests (every third optimizer case)
npm run test:full  # every optimizer case (slower)
npm run check      # type check
npm run build      # static site in dist/
```

Pushing to `main` runs the tests and publishes `dist/` to GitHub Pages (`.github/workflows/pages.yml`). In the repository settings, set **Pages → Source** to **GitHub Actions** once.

### Layout

| Path | What it is |
|---|---|
| `src/model/model.ts` | The DPS model and the optimizer |
| `src/model/data.ts`, `src/data/*.json` | Game data tables the model reads |
| `src/app/names.ts` | `HIDDEN_UNITS`: units the model knows but the picker doesn't offer |
| `src/data/names.json` | Every player-facing name (units, stats, runes, orbs, weapons, skills): edit to rename |
| `src/app/defaults.ts` | What a first-time visitor starts with (unit, level, target, settings) and the resistance hints |
| `src/app/loadout.ts` | Loadouts as entered: slots per unit, validation, roll quality, conversion to gear totals |
| `src/app/optimal.ts`, `optimal.worker.ts` | Optimal search, run in a Web Worker |
| `src/app/state.svelte.ts` | App state, saved in `localStorage` |
| `src/components/` | UI |
| `tests/fixtures/` | Reference results the model must reproduce within 0.01 % |

### Updating the model

Change `src/model/model.ts`. `npm test` compares it with `tests/fixtures/` (924 DPS cases, and every third of the 231 optimizer runs, over 70 units and three settings sets); `npm run test:full` checks all 231 optimizer runs. When a change is meant to alter results, update the expected values in `tests/fixtures/` in the same commit.
