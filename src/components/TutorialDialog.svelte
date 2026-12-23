<script lang="ts">
  let dialog: HTMLDialogElement | undefined = $state();
  export function open() {
    dialog?.showModal();
  }
</script>

<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog?.close()} aria-label="Tutorial">
  <div class="body">
    <p>First time? Make sure your settings matches your account! Pick a character at the top left and see how good your items really are!</p>
    <button onclick={() => dialog?.close()}>Got it</button>
  </div>
</dialog>

<style>
  dialog {
    width: min(26rem, 92vw); padding: 0; border: 1px solid var(--line); border-radius: 10px;
    background: var(--panel); color: var(--text);
  }
  dialog::backdrop { background: #000a; }
  .body { padding: 1.2rem; text-align: center; }
  p { margin: 0 0 1rem; line-height: 1.5; }
</style>
