<script lang="ts">
  import { app, MAX_LOADOUTS, OPTIMAL } from '../app/state.svelte';
  import ShareButton from './ShareButton.svelte';
  import LoadoutEditor from './LoadoutEditor.svelte';
  import { candidates, unitFor } from '../app/loadout';
  import { orbName } from '../app/names';

  const active = $derived(app.s.loadouts.find((l) => l.id === app.s.active) ?? null);
  const activeResult = $derived(app.results.find((r) => r.loadout.id === app.s.active));
  const isEmpty = $derived(active ? active.items.every((it) => it.lines.every((e) => !e.stat) && it.runes.every((e) => !e.rune)) && !active.orb.name : false);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const rollText = $derived(`lines ${pct(app.rolls.line)} · runes ${pct(app.rolls.rune)} · orb ${pct(app.rolls.orb)}`);

  let editingName = $state(false);

  // Orbs this unit can use; the Optimal search skips the unticked ones.
  const unitOrbs = $derived(candidates(unitFor(app.s.unit)).orbs);
  function toggleOrb(orb: string, on: boolean) {
    const rest = app.s.excludeOrbs.filter((o) => o !== orb);
    app.s.excludeOrbs = on ? rest : [...rest, orb];
  }
  const excludedHere = $derived(unitOrbs.filter((o) => app.s.excludeOrbs.includes(o)).length);
</script>

<section class="panel loadouts" aria-label="Loadouts">
  <div class="tabs" role="tablist">
    {#each app.s.loadouts as l (l.id)}
      <button role="tab" aria-selected={app.s.active === l.id} class={{ active: app.s.active === l.id }}
        onclick={() => { app.s.active = l.id; editingName = false; }}>{l.name}</button>
    {/each}
    {#if app.s.loadouts.length < MAX_LOADOUTS}
      <button class="add" onclick={() => app.addLoadout()} aria-label="Add loadout" title="Add loadout (copies the current one)">+</button>
    {/if}
    <span class="spacer"></span>
    <button role="tab" class={["optimal", { active: app.s.active === OPTIMAL }]} aria-selected={app.s.active === OPTIMAL}
      onclick={() => (app.s.active = OPTIMAL)}>🔒 Optimal</button>
  </div>

  <div class="content">
    {#if app.s.active === OPTIMAL}
      <div class="head">
        <h3>{app.optimalLabel}</h3>
        <button disabled={!app.optimalLoadout || app.s.loadouts.length >= MAX_LOADOUTS} onclick={() => app.copyOptimal()}>
          Copy to new loadout
        </button>
        <span class="spacer"></span>
        <ShareButton />
      </div>
      <div class="rolls">
        <label for="rollsrc" class="muted small">Roll quality from</label>
        <select id="rollsrc" bind:value={app.s.rollSource}>
          <option value="auto">Auto (first complete loadout)</option>
          <option value="max">Max rolls</option>
          {#each app.results as r (r.loadout.id)}
            <option value={r.loadout.id} disabled={!!r.missing}>{r.loadout.name}{r.missing ? ` — ${r.missing}` : ''}</option>
          {/each}
        </select>
        <span class="muted small">{rollText}</span>
        {#if app.rollLoadout.note}<span class="note small">{app.rollLoadout.note}</span>{/if}
      </div>
      {#if unitOrbs.length}
        <fieldset class="orbs">
          <legend class="muted small">Orbs to consider</legend>
          {#each unitOrbs as orb (orb)}
            <label><input type="checkbox" checked={!app.s.excludeOrbs.includes(orb)}
              onchange={(e) => toggleOrb(orb, (e.currentTarget as HTMLInputElement).checked)} /> {orbName(orb)}</label>
          {/each}
          {#if excludedHere === unitOrbs.length}<span class="note small">No orb allowed: Optimal uses none</span>{/if}
        </fieldset>
      {/if}
      {#if app.optimal.error}
        <p class="note">Could not compute the optimal loadout: {app.optimal.error}</p>
      {:else if app.optimalLoadout}
        <div class={{ stale: app.optimal.pending }}>
          <LoadoutEditor loadout={app.optimalLoadout} unitKey={app.s.unit} readonly />
        </div>
      {:else if app.optimal.pending}
        <p class="muted">Finding the optimal loadout…</p>
      {:else}
        <p class="muted">This unit can't hit the selected target.</p>
      {/if}
    {:else if active}
      <div class="head">
        {#if editingName}
          <!-- svelte-ignore a11y_autofocus -->
          <input class="name" bind:value={active.name} autofocus maxlength="24"
            onblur={() => { editingName = false; if (!active.name.trim()) active.name = 'Loadout'; }}
            onkeydown={(e) => e.key === 'Enter' && (editingName = false)} aria-label="Loadout name" />
        {:else}
          <h3>{active.name}</h3>
          <button class="ghost" onclick={() => (editingName = true)} aria-label="Rename loadout" title="Rename">✎</button>
        {/if}
        <span class="spacer"></span>
        {#if activeResult && activeResult.missing && !isEmpty}<span class="muted small">{activeResult.missing}</span>{/if}
        {#if !isEmpty}<ShareButton />{/if}
        <button class="ghost" onclick={() => app.removeLoadout(active.id)} aria-label="Delete loadout" title="Delete loadout">🗑</button>
      </div>
      {#if isEmpty}
        <div class="empty">
          <span class="muted">Enter your items, runes and orb below, or start from the optimal loadout.</span>
          <button class="primary" disabled={!app.optimalLoadout} onclick={() => app.fillFromOptimal(active.id)}>Fill from Optimal</button>
        </div>
      {/if}
      {#key active.id}
        <LoadoutEditor loadout={active} unitKey={app.s.unit} />
      {/key}
    {/if}
  </div>
</section>

<style>
  .orbs { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.9rem; border: none; margin: 0 0 0.8rem; padding: 0; }
  .orbs legend { float: left; margin-right: 0.3rem; padding: 0; }
  .orbs label { display: flex; align-items: center; gap: 0.35rem; }
  .tabs { display: flex; align-items: flex-end; gap: 2px; background: var(--panel-head); padding: 0.4rem 0.4rem 0; overflow-x: auto; }
  .tabs button {
    border-radius: 6px 6px 0 0; border-bottom: none; background: transparent; border-color: transparent;
    padding: 0.45rem 0.9rem; white-space: nowrap; color: var(--muted);
  }
  .tabs button.active { background: var(--panel); border-color: var(--line); color: var(--text); font-weight: 600; box-shadow: inset 0 2px 0 var(--accent); }
  .tabs .add { font-weight: 700; color: var(--accent-2); }
  .tabs .optimal.active { box-shadow: inset 0 2px 0 var(--good); }
  .spacer { flex: 1; }
  .content { padding: 0.8rem; display: flex; flex-direction: column; gap: 0.7rem; }
  .head { display: flex; align-items: center; gap: 0.4rem; min-height: 2rem; }
  h3 { margin: 0; font-size: 1.05rem; }
  .head .spacer { flex: 1; }
  .name { font-weight: 600; font-size: 1.05rem; width: 12rem; }
  .rolls { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.6rem; }
  .note { color: var(--amber); }
  .empty {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.6rem;
    border: 1px dashed var(--line); border-radius: 8px; padding: 0.6rem 0.8rem;
  }
  .stale { opacity: 0.6; transition: opacity 0.2s; }
</style>
