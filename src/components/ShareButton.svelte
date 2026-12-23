<script lang="ts">
  import { app } from '../app/state.svelte';

  let copied = $state(false);
  let manual = $state(''); // the link, when the browser won't let us copy it
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function share() {
    const url = app.shareUrl();
    if (!url) return;
    manual = '';
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
      clearTimeout(timer);
      timer = setTimeout(() => (copied = false), 2000);
    } catch {
      manual = url;
    }
  }
</script>

<span class="share">
  <button onclick={share} disabled={!app.activeLoadout && !app.optimalLoadout}
    title="Copy a link to this loadout, with its unit, level, target and your settings">{copied ? 'Link copied ✓' : '🔗 Share'}</button>
  {#if manual}
    <!-- svelte-ignore a11y_autofocus -->
    <input readonly value={manual} aria-label="Share link" autofocus onfocus={(e) => e.currentTarget.select()} onblur={() => (manual = '')} />
  {/if}
</span>

<style>
  .share { position: relative; }
  input { position: absolute; right: 0; top: calc(100% + 4px); width: 16rem; z-index: 20; }
</style>
