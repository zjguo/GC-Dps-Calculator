<script lang="ts">
  import { onMount } from 'svelte';
  import { installFloatTips } from './app/floatTip';
  import { DATA_VERSION } from './model/data';
  import { app, FIRST_VISIT } from './app/state.svelte';
  import { DEFAULTS, RESIST_HINTS } from './app/defaults';
  import UnitPicker from './components/UnitPicker.svelte';
  import SettingsDialog from './components/SettingsDialog.svelte';
  import PatchNotesDialog from './components/PatchNotesDialog.svelte';
  import TutorialDialog from './components/TutorialDialog.svelte';
  import { APP_VERSION } from './app/patchNotes';
  import LoadoutsPanel from './components/LoadoutsPanel.svelte';
  import UpgradesPanel from './components/UpgradesPanel.svelte';
  import SharedBanner from './components/SharedBanner.svelte';
  import ResultsPanel from './components/ResultsPanel.svelte';

  let settings: SettingsDialog | undefined = $state();
  let notes: PatchNotesDialog | undefined = $state();
  let tutorial: TutorialDialog | undefined = $state();
  onMount(() => {
    app.start();
    if (FIRST_VISIT && !app.viewing) tutorial?.open();
    return installFloatTips();
  });

  const targetLabel = $derived(
    app.s.flying && app.s.boss ? 'Flying boss' : app.s.flying ? 'Flying' : app.s.boss ? 'Boss' : 'Ground',
  );
  function setLevel(e: Event) {
    const v = (e.currentTarget as HTMLInputElement).valueAsNumber;
    if (Number.isFinite(v) && v >= 1) app.s.level = Math.round(v);
  }
  function setResist(e: Event) {
    const v = (e.currentTarget as HTMLInputElement).valueAsNumber;
    app.s.settings.resist = Number.isFinite(v) ? Math.max(0, v) : DEFAULTS.resist;
  }
</script>

<SharedBanner />

<header>
  <h1>GC DPS Calculator</h1>
  <div class="bar">
    <UnitPicker bind:value={() => app.s.unit, (u) => app.setUnit(u)} />
    <label class="level">
      <span class="muted small">Level</span>
      <input type="number" min="1" value={app.s.level} onchange={setLevel} aria-label="Unit level" />
    </label>
    <button class="settings" onclick={() => settings?.open()}>⚙ Settings</button>
  </div>
  <fieldset class="target">
    <legend class="muted small">Target: <strong>{targetLabel}</strong></legend>
    <label><input type="checkbox" bind:checked={app.s.flying} /> Flying</label>
    <label><input type="checkbox" bind:checked={app.s.boss} /> Boss</label>
    <span class="resist">
      <label for="resist" class="muted small">Resistance</label>
      <input id="resist" type="number" step="0.05" min="0" value={app.s.settings.resist} onchange={setResist} />
      <button type="button" class="tip ghost" aria-label="Typical resistance values">ⓘ
        <span class="tiptext">
          {#each RESIST_HINTS as [label, v]}<span>{label}</span><span class="num">{v}</span>{/each}
        </span>
      </button>
    </span>
    <span class="status">
      <label><input type="checkbox" bind:checked={app.s.settings.poisoned} /> Poisoned</label>
      <label><input type="checkbox" bind:checked={app.s.settings.slowed} /> Slowed</label>
      <label><input type="checkbox" bind:checked={app.s.settings.frozen} /> Frozen</label>
      <label><input type="checkbox" bind:checked={app.s.settings.stunned} /> Stunned</label>
    </span>
  </fieldset>
</header>

<main>
  <LoadoutsPanel />
  <div class="side">
    <ResultsPanel />
    <UpgradesPanel />
  </div>
</main>

<footer class="muted small">
  <span>Unofficial fan tool. Not affiliated with Raongames. Data: Grow Castle {DATA_VERSION}.</span>
  <div class="credits">Credits: MoistShrimp. Special thanks to Legend and Kampfpumpernickel from NVL for early feedback.</div>
  <button class="version ghost small" onclick={() => notes?.open()} title="Patch notes">v{APP_VERSION}</button>
</footer>

<SettingsDialog bind:this={settings} />
<PatchNotesDialog bind:this={notes} />
<TutorialDialog bind:this={tutorial} />

<style>
  header { padding: 0.8rem 1rem 0.4rem; max-width: 1400px; margin: 0 auto; }
  h1 { margin: 0 0 0.6rem; font-size: 1.25rem; letter-spacing: 0.01em; }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; }
  .level { display: flex; align-items: center; gap: 0.4rem; }
  .level input { width: 7rem; }
  .target {
    display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.8rem;
    border: none; margin: 0.6rem 0 0; padding: 0;
  }
  .target legend { float: left; margin-right: 0.2rem; padding: 0; }
  .target label { display: flex; align-items: center; gap: 0.35rem; }
  .resist { display: flex; align-items: center; gap: 0.4rem; }
  .resist input { width: 5rem; }
  .status { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.8rem; }
  .settings { margin-left: auto; }
  main {
    max-width: 1400px; margin: 0 auto; padding: 0.6rem 1rem;
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem; align-items: start;
  }
  .side { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
  footer { text-align: center; padding: 1rem 5.5rem; position: relative; }
  .credits { margin-top: 0.3rem; }
  .version { position: absolute; right: 1rem; bottom: 0.8rem; color: var(--muted); border: 1px solid var(--line); border-radius: 6px; padding: 0.2rem 0.55rem; }
  .version:hover { color: var(--text); }
  @media (max-width: 600px) { footer { padding: 1rem 1rem 2.8rem; } }
  @media (max-width: 900px) {
    main { grid-template-columns: minmax(0, 1fr); }
    .settings { margin-left: 0; }
  }
</style>
