<script lang="ts">
  import { onMount } from 'svelte';
  import { DATA_VERSION } from './model/data';
  import { app } from './app/state.svelte';
  import UnitPicker from './components/UnitPicker.svelte';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import LoadoutsPanel from './components/LoadoutsPanel.svelte';
  import ResultsPanel from './components/ResultsPanel.svelte';

  let settings: SettingsDialog | undefined = $state();
  onMount(() => app.start());

  const targetLabel = $derived(
    app.s.flying && app.s.boss ? 'Flying boss' : app.s.flying ? 'Flying' : app.s.boss ? 'Boss' : 'Ground',
  );
  function setLevel(e: Event) {
    const v = (e.currentTarget as HTMLInputElement).valueAsNumber;
    if (Number.isFinite(v) && v >= 1) app.s.level = Math.round(v);
  }
</script>

<header>
  <h1>GC DPS Calculator</h1>
  <div class="bar">
    <UnitPicker bind:value={app.s.unit} />
    <label class="level">
      <span class="muted small">Level</span>
      <input type="number" min="1" value={app.s.level} onchange={setLevel} aria-label="Unit level" />
    </label>
    <fieldset class="target">
      <legend class="muted small">Target: <strong>{targetLabel}</strong></legend>
      <label><input type="checkbox" bind:checked={app.s.flying} /> Flying</label>
      <label><input type="checkbox" bind:checked={app.s.boss} /> Boss</label>
    </fieldset>
    <button class="settings" onclick={() => settings?.open()}>⚙ Settings</button>
  </div>
</header>

<main>
  <LoadoutsPanel />
  <ResultsPanel />
</main>

<footer class="muted small">
  Unofficial fan tool. Not affiliated with Raongames. Data: Grow Castle {DATA_VERSION}.
</footer>

<SettingsDialog bind:this={settings} />

<style>
  header { padding: 0.8rem 1rem 0.4rem; max-width: 1400px; margin: 0 auto; }
  h1 { margin: 0 0 0.6rem; font-size: 1.25rem; letter-spacing: 0.01em; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; }
  .level { display: flex; align-items: center; gap: 0.4rem; }
  .level input { width: 7rem; }
  .target { display: flex; align-items: center; gap: 0.8rem; border: none; margin: 0; padding: 0; }
  .target legend { float: left; margin-right: 0.4rem; padding: 0; }
  .target label { display: flex; align-items: center; gap: 0.35rem; }
  .settings { margin-left: auto; }
  main {
    max-width: 1400px; margin: 0 auto; padding: 0.6rem 1rem;
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; align-items: start;
  }
  footer { text-align: center; padding: 1rem; }
  @media (max-width: 900px) {
    main { grid-template-columns: minmax(0, 1fr); }
    .settings { margin-left: 0; }
  }
</style>
