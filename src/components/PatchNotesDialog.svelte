<script lang="ts">
  import { RELEASES } from '../app/patchNotes';

  let dialog: HTMLDialogElement | undefined = $state();
  export function open() {
    dialog?.showModal();
  }
</script>

<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog?.close()} aria-label="Patch notes">
  <div class="head">
    <h2>Patch notes</h2>
    <button class="ghost" onclick={() => dialog?.close()} aria-label="Close patch notes">✕</button>
  </div>
  <div class="body">
    {#each RELEASES as r (r.version)}
      <section>
        <h3>v{r.version}</h3>
        {#each r.notes.filter((n) => typeof n !== 'string') as g}
          <h4>{g.title}</h4>
          <ul>
            {#each g.notes as n}<li>{n}</li>{/each}
          </ul>
        {/each}
        {#if r.notes.some((n) => typeof n === 'string')}
          <ul>
            {#each r.notes.filter((n) => typeof n === 'string') as n}<li>{n}</li>{/each}
          </ul>
        {/if}
      </section>
    {/each}
  </div>
</dialog>

<style>
  dialog {
    width: min(34rem, 96vw); max-height: 90vh; padding: 0; border: 1px solid var(--line); border-radius: 10px;
    background: var(--panel); color: var(--text);
  }
  dialog::backdrop { background: #000a; }
  .head {
    display: flex; justify-content: space-between; align-items: center; padding: 0.6rem 1rem;
    background: var(--panel-head); position: sticky; top: 0; z-index: 1;
  }
  h2 { margin: 0; font-size: 1.1rem; }
  h3 { font-size: 0.95rem; margin: 0.9rem 0 0.3rem; color: var(--accent-2); }
  h4 { font-size: 0.9rem; margin: 0.5rem 0 0.2rem; }
  .body { padding: 0.2rem 1rem 1rem; }
  section + section { border-top: 1px solid var(--line); }
  ul { margin: 0 0 0.6rem; padding-left: 1.2rem; }
  li { margin: 0.3rem 0; line-height: 1.4; }
</style>
