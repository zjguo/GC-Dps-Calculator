<script lang="ts">
  import { gearDict, statSources, type Breakdown, type Settings, type Source, type StatSources } from '../model/model';
  import { app, OPTIMAL } from '../app/state.svelte';
  import { getCtx } from '../app/optimal';
  import { candidates, unitFor } from '../app/loadout';
  import { orbName, skillName, sourceName } from '../app/names';

  let more = $state(false);

  interface Col {
    id: string; name: string; sub: string; dps: number | null; stats: Breakdown | null; sources: StatSources | null;
    note: string; optimal: boolean;
  }

  // Every source of the Optimal column's stat rows, for their tooltips.
  const optSources: StatSources | null = $derived.by(() => {
    const r = app.optimal.result;
    if (!r) return null;
    const ctx = getCtx($state.snapshot(app.s.settings) as Settings);
    ctx.weapon = app.isArcher ? r.weapon : 'FlameBow';
    const rolls = app.rolls;
    const u = unitFor(app.s.unit, r);
    // a normal stat in the third-line slot is still a normal line; only red stats stay in the third lines
    const red = candidates(u).red;
    const parts = [
      { label: 'Lines', gear: gearDict([...r.sel.lines, ...r.sel.specials.filter((x) => !red.includes(x))], [], [], null, rolls) },
      { label: 'Third lines', gear: gearDict([], r.sel.specials.filter((x) => red.includes(x)), [], null, rolls) },
      { label: 'Runes', gear: gearDict([], [], r.sel.runes, null, rolls) },
      ...(r.sel.orb ? [{ label: orbName(r.sel.orb), gear: gearDict([], [], [], r.sel.orb, rolls) }] : []),
    ];
    return statSources(u, app.s.level, parts, app.target, ctx, sourceName);
  });

  const cols: Col[] = $derived([
    ...app.results.map((r) => ({
      id: r.loadout.id, name: r.loadout.name, sub: '', optimal: false,
      dps: r.shown && r.canHit ? r.dps : null, stats: r.shown && r.canHit ? r.stats : null,
      sources: r.shown && r.canHit ? r.sources : null,
      note: !r.canHit ? "can't hit" : '',
    })),
    {
      id: OPTIMAL, name: 'Optimal', optimal: true,
      sub: app.rollLoadout.loadout ? `${app.rollLoadout.loadout.name} rolls` : 'max rolls',
      dps: app.optimal.result ? app.optimalDps : null, stats: app.optimal.result?.stats ?? null, sources: optSources,
      note: app.optimal.pending && !app.optimal.result ? '…' : !app.optimal.result ? "can't hit" : '',
    },
  ]);

  /** What columns are compared by: Area DPS for area units, else total DPS. */
  const score = (c: Col) => (app.byArea ? (c.stats?.aoe ?? 0) * app.squad : c.dps ?? 0);
  const optScore = $derived(score(cols[cols.length - 1]));

  const best = $derived.by(() => {
    let b: Col | null = null;
    for (const c of cols) if (!c.optimal && c.dps !== null && (!b || score(c) > score(b))) b = c;
    return b?.id ?? null;
  });

  function fmt(x: number): string {
    for (const [d, s] of [[1e15, 'Q'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as [number, string][]) {
      if (Math.abs(x) >= d) return `${(x / d).toFixed(2)}${s}`;
    }
    return x.toFixed(2);
  }
  const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
  const signed = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(2)}%`;

  const sec = (x: number | null) => (x === null ? '—' : `${x.toFixed(2)} s`);

  // Pure Wizard's Hourglass period for the tooltip; null when it doesn't apply to this unit.
  const hourglass = $derived.by(() => {
    const ctx = getCtx($state.snapshot(app.s.settings) as Settings);
    return ctx.hourglassApplies(unitFor(app.s.unit)) ? ctx.pwCooldown : null;
  });

  /** DPS on the main target only: the column's DPS minus damage to other enemies. */
  const single = (c: { dps: number | null; stats: Breakdown | null }) => (c.dps ?? 0) - (c.stats ? c.stats.multi * app.squad : 0);
  /** Multi-Target DPS is shown only when some column deals damage to other enemies. */
  const anyMulti = $derived(cols.some((c) => c.stats && c.stats.multi > 0));
  const count = (x: number | null) => (x === null ? '—' : x.toFixed(2));
  const activeSkill = $derived(unitFor(app.s.unit).active);

  const plusPct = signed;
  /** A more-damage multiplier: ×1.305, ×1.15 (up to 3 decimals). */
  const times = (x: number) => '×' + Number(x.toFixed(3));
  const srcValue = (key: keyof StatSources, s: Source) =>
    key === 'atk' ? `+${fmt(s.value)}` : key === 'more' ? (s.add ? plusPct(s.value) : times(s.value)) : plusPct(s.value);

  const anyPoison = $derived(cols.some((c) => c.stats && c.stats.poisonDot !== null));
  type Row = [string, (b: Breakdown) => string, boolean?, (keyof StatSources | 'skill')?, boolean?];
  const ROWS: Row[] = $derived([
    ['Basic DPS', (b) => fmt(b.basic * app.squad)],
    ['Basic hits per attack', (b) => count(b.hits)],
    [activeSkill ? `Skill DPS (${skillName(activeSkill)})` : 'Skill DPS', (b) => fmt(b.active * app.squad), false, 'skill'],
    ['Skill hits per attack', (b) => count(b.skillHits)],
    ['Skill cooldown', (b) => sec(b.cooldownRaw)],
    [hourglass ? `Avg. skill cooldown (PW=${hourglass.toFixed(2)}s)` : 'Avg. skill cooldown', (b) => sec(b.cooldown), true],
    ['Attack', (b) => fmt(b.atk), false, 'atk'],
    ['Increased damage', (b) => signed(b.inc + b.boss + b.fly), false, 'inc'],
    ['More damage', (b) => signed(b.more - 1), false, 'more'],
    ['Crit chance', (b) => pct(b.cc), false, 'cc'],
    ['Crit damage', (b) => signed(b.cd), false, 'cd'],
    ['Attack speed', (b) => signed(b.as_inc), false, 'as'],
    // poison units only (green rows)
    ...(anyPoison ? [
      ['Instant poison share', (b: Breakdown) => (b.poisonInstant === null ? '—' : pct(b.poisonInstant)), false, undefined, true],
      ['Poison DoT damage increase', (b: Breakdown) => (b.poisonDot === null ? '—' : signed(b.poisonDot)), false, undefined, true],
    ] as Row[] : []),
  ]);
</script>

<section class="panel results" aria-label="Results">
  <div class="panel-head">
    Results
    {#if app.isArcher}<span class="muted small">× {app.squad} archer{app.squad > 1 ? 's' : ''}</span>{/if}
  </div>
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th></th>
          {#each cols as c (c.id)}
            <th class={{ best: c.id === best, opt: c.optimal }} scope="col"
              ><button class="link" onclick={() => (app.s.active = c.id)}>{c.name}</button>{#if c.sub}<span class="sub">{c.sub}</span>{/if}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        <tr class="main">
          <th scope="row">Single Target DPS<button type="button" class="tip ghost" aria-label="What Single Target DPS counts">?
            <span class="tiptext prose">
              DPS to one and the same enemy.
            </span></button></th>
          {#each cols as c (c.id)}
            <td class={["num", { best: c.id === best }]} title={c.dps !== null ? Math.round(single(c)).toLocaleString() : ''}>
              {c.dps !== null ? fmt(single(c)) : c.note || '—'}
            </td>
          {/each}
        </tr>
        {#if anyMulti}
        <tr class="main">
          <th scope="row">Multi-Target DPS<button type="button" class="tip ghost" aria-label="What Multi-Target DPS counts">?
            <span class="tiptext prose">
              Single target + other targets.
            </span></button></th>
          {#each cols as c (c.id)}
            <td class={["num", { best: c.id === best }]} title={c.dps !== null ? Math.round(c.dps).toLocaleString() : ''}>
              {c.dps !== null ? fmt(c.dps) : c.note || '—'}
            </td>
          {/each}
        </tr>
        {/if}
        {#if app.byArea}
        <tr class="main">
          <th scope="row">Area DPS<button type="button" class="tip ghost" aria-label="What Area DPS counts">?
            <span class="tiptext prose">
              Based on monster density and area of the skill multiplied by the single target skill damage. You can change
              monster density in the settings, but the default is based on a crude simulation of the wave.
              <strong>DO NOT FOLLOW THESE NUMBERS FOR COMPARISON BETWEEN AOE HEROES, THERE ARE MANY SITUATIONS WHERE A LOWER
              DPS AOE HERO CAN BE BETTER THAN A HIGHER DPS AOE HERO. DO YOUR OWN TESTING.</strong>
            </span></button></th>
          {#each cols as c (c.id)}
            <td class={["num", { best: c.id === best }]}>
              {#if c.dps !== null && c.stats}
                <button type="button" class="tip ghost srcbtn" aria-label="Area DPS: how it's calculated">{fmt(c.stats.aoe * app.squad)}
                  <span class="tiptext up right aoe">
                    {#each c.stats.aoeParts as p}
                      <span>{p.label}</span><span class="num">{fmt(p.dps * app.squad)}</span>
                      <span class="subsrc">Single-target DPS</span><span class="num">{fmt(p.single * app.squad)}</span>
                      {#if p.area !== null}
                        <span class="subsrc">Monster density</span><span class="num">{Number(app.s.settings.monsterDensity.toFixed(3))}</span>
                        <span class="subsrc">Skill area</span><span class="num">{p.area.toFixed(2)}</span>
                        <span class="subsrc">1 + density × area</span><span class="num">×{p.factor.toFixed(2)}</span>
                      {:else}
                        <span class="subsrc">Monsters hit (no area, fixed number)</span><span class="num">×{p.factor.toFixed(2)}</span>
                      {/if}
                    {/each}
                    <span class="total">Total</span><span class="num total">{fmt(c.stats.aoe * app.squad)}</span>
                  </span>
                </button>
              {:else}{c.note || '—'}{/if}
            </td>
          {/each}
        </tr>
        {/if}
        <tr>
          <th scope="row">% of Optimal</th>
          {#each cols as c (c.id)}
            <td class={["num", { best: c.id === best }]}>
              {c.dps !== null && app.optimal.result && optScore > 0 ? pct(score(c) / optScore) : '—'}
            </td>
          {/each}
        </tr>
        {#if more}
          {#each ROWS as [label, f, tip, key, green]}
            <tr class={['detail', { poison: green }]}>
              <th scope="row">{label}{#if tip}<button type="button" class="tip ghost" aria-label="How the average skill cooldown is calculated">?
                <span class="tiptext prose">
                  {#if hourglass}
                    Average time between casts with Pure Wizard's Hourglass. Every {hourglass.toFixed(2)} s the Hourglass
                    takes 6 s off the remaining cooldown, so the skill comes back early. The average is taken over a long
                    fight (3000 s), starting from 16 evenly spaced Hourglass timings.
                  {:else}
                    Average time between casts with Pure Wizard's Hourglass. The Hourglass doesn't apply here (no Pure
                    Wizard set in Settings, or the unit is a leader or the town archer), so it equals the skill cooldown.
                  {/if}
                </span></button>{/if}</th>
              {#each cols as c (c.id)}
                <td class={["num", { best: c.id === best }]}>
                  {#if key === 'skill' && c.stats && c.stats.skillParts.length}
                    <button type="button" class="tip ghost srcbtn" aria-label={`${label}: every source`}>{f(c.stats)}
                      <span class="tiptext up right">
                        {#each c.stats.skillParts as s}
                          <span>{s.label}</span><span class="num">{fmt(s.value * app.squad)}</span>
                          {#each s.sub ?? [] as x}<span class="subsrc">{x.label}</span><span class="num">{x.text ?? ''}</span>{/each}
                        {/each}
                        <span class="total">Total{app.squad > 1 ? ` (× ${app.squad} archers)` : ''}</span><span class="num total">{f(c.stats)}</span>
                      </span>
                    </button>
                  {:else if key && key !== 'skill' && c.stats && c.sources}
                    <button type="button" class="tip ghost srcbtn" aria-label={`${label}: every source`}>{f(c.stats)}
                      <span class="tiptext up right">
                        {#each c.sources[key] as s}
                          <span>{s.label}</span><span class="num">{srcValue(key, s)}</span>
                          {#each s.sub ?? [] as x}<span class="subsrc">{x.label}</span><span class="num">{plusPct(x.value)}</span>{/each}
                        {:else}
                          <span class="muted">No sources</span><span></span>
                        {/each}
                        <span class="total">Total</span><span class="num total">{key === 'more' ? times(c.stats.more) : f(c.stats)}</span>
                        {#if key === 'cc' && c.sources.cc.reduce((t, x) => t + x.value, 0) > 1}
                          <span class="muted note">Capped at 100%</span>
                        {/if}
                      </span>
                    </button>
                  {:else}{c.stats ? f(c.stats) : '—'}{/if}
                </td>
              {/each}
            </tr>
          {/each}
        {/if}
      </tbody>
    </table>
  </div>
  <button class="more" onclick={() => (more = !more)} aria-expanded={more}>{more ? 'Show less ▴' : 'Show more ▾'}</button>
</section>

<style>
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; }
  th, td { padding: 0.5rem 0.7rem; text-align: right; border-bottom: 1px solid var(--line); white-space: nowrap; }
  thead th { font-size: 0.85rem; }
  tbody th { text-align: left; font-weight: 500; color: var(--muted); }
  tr.main td { font-size: 1.15rem; font-weight: 700; }
  tr.detail th, tr.detail td { font-size: 0.9rem; }
  tr.poison th, tr.poison td { background: #5fd06a14; color: #8fe39a; }
  th.opt, td:last-child { background: #7fc27a12; }
  .best { background: #e07a2c1f; }
  thead th.best button { color: var(--accent-2); }
  .link { background: none; border: none; padding: 0; font-weight: 600; color: var(--text); text-decoration: underline dotted var(--line); }
  .sub { display: block; font-weight: 400; font-size: 0.75rem; color: var(--muted); }
  @media (max-width: 600px) { th, td { padding: 0.45rem 0.5rem; } tr.main td { font-size: 1rem; } }
  .srcbtn { color: var(--text); font: inherit; padding: 0; text-decoration: underline dotted var(--muted); text-underline-offset: 3px; }
  .tiptext.up { top: auto; bottom: 1.6rem; }
  .tiptext.right { left: auto; right: 0; white-space: normal; width: max-content; max-width: min(26rem, calc(100vw - 2.5rem)); }
  .tiptext.right .num { white-space: nowrap; }
  .tiptext.aoe { font-weight: 400; }
  .subsrc { padding-left: 1rem; color: var(--muted); }
  .subsrc + .num { color: var(--muted); }
  .total { border-top: 1px solid var(--line); padding-top: 0.25rem; font-weight: 600; }
  .note { grid-column: 1 / -1; }
  .more { width: 100%; border: none; border-radius: 0; background: var(--panel-head); color: var(--muted); padding: 0.45rem; }
</style>
