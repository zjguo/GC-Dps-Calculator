<script lang="ts">
  import { KIND_LABEL, UNIT_LIST, unitName, type UnitOption } from '../app/names';

  let { value = $bindable() }: { value: string } = $props();

  let open = $state(false);
  let query = $state('');
  let cursor = $state(0);
  let input: HTMLInputElement | undefined = $state();
  let root: HTMLDivElement | undefined = $state();

  const filtered: UnitOption[] = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return q ? UNIT_LIST.filter((u) => u.name.toLowerCase().includes(q) || u.key.toLowerCase().includes(q)) : UNIT_LIST;
  });

  function show() {
    open = true;
    query = '';
    cursor = Math.max(0, UNIT_LIST.findIndex((u) => u.key === value));
    queueMicrotask(() => {
      input?.focus();
      root?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' });
    });
  }

  function choose(u: UnitOption) {
    value = u.key;
    open = false;
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { cursor = Math.min(cursor + 1, filtered.length - 1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { cursor = Math.max(cursor - 1, 0); e.preventDefault(); }
    else if (e.key === 'Enter' && filtered[cursor]) { choose(filtered[cursor]); e.preventDefault(); }
    else if (e.key === 'Escape') { open = false; }
    else return;
    queueMicrotask(() => root?.querySelector('.cursor')?.scrollIntoView({ block: 'nearest' }));
  }

  $effect(() => {
    void query;
    cursor = 0;
  });

  function onDocClick(e: MouseEvent) {
    if (open && root && !root.contains(e.target as Node)) open = false;
  }
</script>

<svelte:document onclick={onDocClick} />

<div class="picker" bind:this={root}>
  <button class="current" onclick={() => (open ? (open = false) : show())} aria-haspopup="listbox" aria-expanded={open}>
    <span>{unitName(value)}</span>
    <span class="caret" aria-hidden="true">▾</span>
  </button>
  {#if open}
    <div class="pop">
      <input
        bind:this={input}
        bind:value={query}
        onkeydown={onKey}
        placeholder="Search units…"
        aria-label="Search units"
      />
      <ul role="listbox" aria-label="Units">
        {#each filtered as u, i (u.key)}
          {#if i === 0 || filtered[i - 1].kind !== u.kind}
            <li class="group" role="presentation">{KIND_LABEL[u.kind]}</li>
          {/if}
          <li
            role="option"
            aria-selected={u.key === value}
            class={{ cursor: i === cursor }}
            onclick={() => choose(u)}
            onkeydown={() => {}}
            onmouseenter={() => (cursor = i)}
          >
            {u.name}
            {#if u.element}<span class="el">{u.element}</span>{/if}
          </li>
        {:else}
          <li class="none">No unit matches “{query}”</li>
        {/each}
      </ul>
    </div>
  {/if}
</div>

<style>
  .picker { position: relative; }
  .current {
    display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
    min-width: 13rem; font-weight: 600; background: var(--input);
  }
  .caret { color: var(--muted); }
  .pop {
    position: absolute; z-index: 20; top: calc(100% + 4px); left: 0; width: min(20rem, 90vw);
    background: var(--panel); border: 1px solid var(--line); border-radius: 8px;
    box-shadow: 0 10px 30px #0009; padding: 0.4rem;
  }
  .pop input { width: 100%; margin-bottom: 0.3rem; }
  ul { list-style: none; margin: 0; padding: 0; max-height: 22rem; overflow-y: auto; }
  li { padding: 0.3rem 0.5rem; border-radius: 4px; cursor: pointer; display: flex; justify-content: space-between; }
  li.cursor { background: var(--panel-head); }
  li[aria-selected='true'] { color: var(--accent-2); font-weight: 600; }
  li.group {
    cursor: default; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em;
    color: var(--muted); padding-top: 0.6rem;
  }
  li.none { cursor: default; color: var(--muted); }
  .el { color: var(--muted); font-size: 0.8rem; font-weight: 400; }
</style>
