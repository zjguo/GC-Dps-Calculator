<script lang="ts">
  import { app, MAX_LOADOUTS } from '../app/state.svelte';
</script>

{#if app.viewing}
  <div class="banner" role="status">
    <span><strong>Viewing a shared loadout</strong> with its sender's target and settings. Your own loadouts and settings are untouched.</span>
    <span class="acts">
      <button class="primary" disabled={!app.canKeep} onclick={() => app.leaveShared(true)}
        title="Add this loadout to yours. Your own target and settings stay.">Save to my loadouts</button>
      <button onclick={() => app.leaveShared(false)}>Back to mine</button>
    </span>
    {#if !app.canKeep}<span class="note small">You already have {MAX_LOADOUTS} loadouts for this unit. Delete one to save this.</span>{/if}
  </div>
{:else if app.badLink}
  <div class="banner" role="alert">
    <span>This share link is damaged or was made by a newer version, so it can't be opened.</span>
    <button onclick={() => (app.badLink = false)}>OK</button>
  </div>
{/if}

<style>
  .banner {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.5rem 1rem;
    padding: 0.6rem 1rem; background: var(--panel-head); border-bottom: 1px solid var(--accent);
  }
  .acts { display: flex; gap: 0.5rem; }
  .note { color: var(--amber); }
</style>
