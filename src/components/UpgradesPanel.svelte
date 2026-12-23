<script lang="ts">
  import { app } from '../app/state.svelte';
  import { unitFor, type ValueUnit } from '../app/loadout';
  import { orbName, runeName, statName } from '../app/names';
  import type { Pick, Upgrade } from '../app/upgrades';

  const SHOWN = 5;
  let all = $state(false);
  const list = $derived(all ? app.upgrades : app.upgrades.slice(0, SHOWN));
  const result = $derived(app.results.find((r) => r.loadout.id === app.s.active));
  const weapon = $derived(String(unitFor(app.s.unit).d.WeaponSlot ?? 'Weapon'));

  const SUFFIX: Record<ValueUnit, string> = { pct: '%', sec: 's', int: '' };
  const slot = (u: Upgrade) => (u.kind === 'orb' ? 'Orb' : `${u.item ? 'Accessory' : weapon} ${u.kind} ${u.row + 1}`);
  const name = (u: Upgrade, k: string) => (u.kind === 'line' ? statName(k) : u.kind === 'rune' ? runeName(k) : orbName(k));
  const val = (p: Pick) => (p.value === null ? 'no value' : `${p.value}${SUFFIX[p.unit]}`);
</script>

{#if app.activeLoadout}
  <section class="panel" aria-label="What to upgrade next">
    <div class="panel-head">
      What to upgrade next
      <button type="button" class="tip ghost" aria-label="How upgrades are ranked">?
        <span class="tiptext prose">
          The best change for each slot of {app.activeLoadout.name}, and how much it alone raises
          {app.byArea ? 'Area DPS' : 'DPS'}. New lines, runes and orbs count at their max roll. Gains don't simply add up:
          after each change the list is worked out again.
        </span></button>
    </div>
    {#if list.length}
      <ol>
        {#each list as u (`${u.kind}${u.item}${u.row}`)}
          <li>
            <span class="what">
              <span class="muted small">{slot(u)}</span>
              <span>
                {#if u.from.key === u.to.key}{name(u, u.to.key)} <span class="muted">{val(u.from)} →</span> {val(u.to)}
                {:else}<span class="muted">{u.from.key ? name(u, u.from.key) : 'Empty'} →</span> {name(u, u.to.key)} {val(u.to)}{/if}
              </span>
            </span>
            <span class="num gain">+{(u.gain * 100).toFixed(2)}%</span>
          </li>
        {/each}
      </ol>
      {#if app.upgrades.length > SHOWN}
        <button class="more" onclick={() => (all = !all)} aria-expanded={all}>{all ? 'Show less ▴' : `Show all ${app.upgrades.length} ▾`}</button>
      {/if}
    {:else}
      <p class="muted">
        {#if result && !result.canHit}This unit can't hit the selected target.
        {:else if result && !result.shown}Enter some gear to see what to upgrade.
        {:else}No single change raises this loadout's DPS.{/if}
      </p>
    {/if}
  </section>
{/if}

<style>
  ol { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.45rem 0.9rem; border-bottom: 1px solid var(--line); }
  .what { display: flex; flex-direction: column; min-width: 0; }
  .gain { color: var(--good); font-weight: 700; white-space: nowrap; }
  p { margin: 0; padding: 0.8rem 0.9rem; }
  .more { width: 100%; border: none; border-radius: 0; background: var(--panel-head); color: var(--muted); padding: 0.45rem; }
</style>
