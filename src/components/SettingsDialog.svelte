<script lang="ts">
  import { PSKILLS } from '../model/data';
  import { Ctx, type Settings } from '../model/model';
  import { DEFAULTS, RESIST_HINTS } from '../app/defaults';
  import { skillName } from '../app/names';
  import { app } from '../app/state.svelte';

  let dialog: HTMLDialogElement | undefined = $state();
  export function open() {
    dialog?.showModal();
  }

  const s = $derived(app.s.settings);
  const SKILLS = ['Damage', 'HeroDamage', 'CritChance', 'CritDamage', 'WindArrow',
    'FireMastery', 'IceMastery', 'LightningMastery', 'PoisonMastery', 'PhysicalMastery'];
  const defCtx = new Ctx(DEFAULTS);
  const defaultSkill = (k: string) => Math.round((defCtx.pskill[k] ?? 0) / PSKILLS[k].LevelPerValue);

  const GROUPS: Record<string, (keyof Settings)[]> = {
    target: ['resist', 'poisoned', 'slowed', 'frozen', 'stunned'],
    account: ['expHero', 'expTower', 'expArcher', 'treasures', 'playerSkillLevels', 'cde', 'guildLevel',
      'uniGuild', 'coloniesComplete', 'springWater', 'treeBridges'],
    team: ['pwCooldown', 'sharedSand', 'saraQuickPoison', 'darkSkeleton', 'teamArcherTrio'],
    archer: ['archerCount', 'costumeLevel'],
  };
  function reset(group: string) {
    for (const k of GROUPS[group]) (app.s.settings as unknown as Record<string, unknown>)[k] = structuredClone(DEFAULTS[k]);
  }

  // number input helpers: blank -> default (or null where null means "auto")
  function num(e: Event, fallback: number, min = -Infinity, max = Infinity): number {
    const v = (e.currentTarget as HTMLInputElement).valueAsNumber;
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  }
  function setSkill(k: string, e: Event) {
    const v = (e.currentTarget as HTMLInputElement).valueAsNumber;
    const next = { ...app.s.settings.playerSkillLevels };
    if (Number.isFinite(v)) next[k] = Math.max(0, Math.round(v));
    else delete next[k];
    app.s.settings.playerSkillLevels = next;
  }
</script>

<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog?.close()} aria-label="Settings">
  <div class="head">
    <h2>Settings</h2>
    <button class="ghost" onclick={() => dialog?.close()} aria-label="Close settings">✕</button>
  </div>

  <div class="body">
    <details open>
      <summary>Target <button class="reset ghost small" onclick={(e) => { e.preventDefault(); reset('target'); }}>Reset</button></summary>
      <div class="grid">
        <label for="resist">
          Element resistance
          <button type="button" class="tip ghost" aria-label="Typical resistance values">ⓘ
            <span class="tiptext">
              {#each RESIST_HINTS as [label, v]}<span>{label}</span><span class="num">{v}</span>{/each}
            </span>
          </button>
        </label>
        <input id="resist" type="number" step="0.05" min="0" value={s.resist}
          onchange={(e) => (app.s.settings.resist = num(e, DEFAULTS.resist, 0))} />
      </div>
      <div class="checks">
        <span class="muted small">Target is kept</span>
        <label><input type="checkbox" bind:checked={app.s.settings.poisoned} /> Poisoned</label>
        <label><input type="checkbox" bind:checked={app.s.settings.slowed} /> Slowed</label>
        <label><input type="checkbox" bind:checked={app.s.settings.frozen} /> Frozen</label>
        <label><input type="checkbox" bind:checked={app.s.settings.stunned} /> Stunned</label>
      </div>
    </details>

    <details>
      <summary>Account <button class="reset ghost small" onclick={(e) => { e.preventDefault(); reset('account'); }}>Reset</button></summary>
      <h3>EXP levels</h3>
      <div class="grid">
        <label for="eh">Hero damage</label>
        <input id="eh" type="number" min="0" value={s.expHero} onchange={(e) => (app.s.settings.expHero = num(e, 0, 0))} />
        <label for="et">Tower damage</label>
        <input id="et" type="number" min="0" value={s.expTower} onchange={(e) => (app.s.settings.expTower = num(e, 0, 0))} />
        <label for="ea">Archer damage</label>
        <input id="ea" type="number" min="0" value={s.expArcher} onchange={(e) => (app.s.settings.expArcher = num(e, 0, 0))} />
      </div>
      <h3>Treasure levels</h3>
      <div class="grid">
        {#each [['PowerGlove', 'Power Glove'], ['GoldenHeart', 'Golden Heart'], ['GoldBar', 'Gold Bar']] as [k, label]}
          <label for={'t' + k}>{label}</label>
          <input id={'t' + k} type="number" min="0" max="11" value={s.treasures[k]}
            onchange={(e) => (app.s.settings.treasures = { ...app.s.settings.treasures, [k]: num(e, 11, 0, 11) })} />
        {/each}
      </div>
      <h3>Player skill levels <span class="muted small">(blank = max)</span></h3>
      <div class="grid">
        {#each SKILLS as k}
          <label for={'ps' + k}>{skillName(k)}</label>
          <input id={'ps' + k} type="number" min="0" placeholder={String(defaultSkill(k))}
            value={s.playerSkillLevels[k] ?? ''} onchange={(e) => setSkill(k, e)} />
        {/each}
        <label for="cde">Cooldown skill from E lines + rune</label>
        <input id="cde" type="number" min="0" max="26" value={s.cde} onchange={(e) => (app.s.settings.cde = num(e, 26, 0, 26))} />
      </div>
      <h3>Guild, town and tree</h3>
      <div class="grid">
        <label for="gl">Guild skill level</label>
        <input id="gl" type="number" min="0" max="20" value={s.guildLevel} onchange={(e) => (app.s.settings.guildLevel = num(e, 20, 0, 20))} />
      </div>
      <div class="checks col">
        <label><input type="checkbox" bind:checked={app.s.settings.uniGuild} /> Uni Guild built</label>
        <label><input type="checkbox" bind:checked={app.s.settings.coloniesComplete} /> All Hell and Elf colonies complete</label>
        <label><input type="checkbox" bind:checked={app.s.settings.springWater} /> Spring Water built</label>
        <label><input type="checkbox" bind:checked={app.s.settings.treeBridges} /> Passive tree: include Bridge nodes</label>
      </div>
    </details>

    <details>
      <summary>Team <button class="reset ghost small" onclick={(e) => { e.preventDefault(); reset('team'); }}>Reset</button></summary>
      <div class="grid">
        <label for="pw">Pure Wizard Hourglass cooldown (s) <span class="muted small">blank = from account, 0 = none</span></label>
        <input id="pw" type="number" min="0" step="0.01" placeholder="auto" value={s.pwCooldown ?? ''}
          onchange={(e) => {
            const v = (e.currentTarget as HTMLInputElement).valueAsNumber;
            app.s.settings.pwCooldown = Number.isFinite(v) ? Math.max(0, v) : null;
          }} />
        <label for="trio">Archer Trio from a teammate</label>
        <input id="trio" type="number" min="0" step="0.1" value={s.teamArcherTrio}
          onchange={(e) => (app.s.settings.teamArcherTrio = num(e, 0, 0))} />
      </div>
      <div class="checks col">
        <label><input type="checkbox" bind:checked={app.s.settings.sharedSand} /> Shared Sand</label>
        <label><input type="checkbox" bind:checked={app.s.settings.saraQuickPoison} /> Sara equipped as leader (Quick Poison)</label>
        <label><input type="checkbox" bind:checked={app.s.settings.darkSkeleton} /> Dark Skeleton III in team (archer bonus and Pointed Bone)</label>
      </div>
    </details>

    <details>
      <summary>Town archer <button class="reset ghost small" onclick={(e) => { e.preventDefault(); reset('archer'); }}>Reset</button></summary>
      <div class="grid">
        <label for="ac">Number of archers</label>
        <input id="ac" type="number" min="1" value={s.archerCount} onchange={(e) => (app.s.settings.archerCount = num(e, 1, 1))} />
        <label for="cl">Costume level</label>
        <input id="cl" type="number" min="1" max="6" value={s.costumeLevel} onchange={(e) => (app.s.settings.costumeLevel = num(e, 6, 1, 6))} />
      </div>
    </details>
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
  h3 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 0.9rem 0 0.4rem; }
  .body { padding: 0.5rem 1rem 1rem; }
  details { border-bottom: 1px solid var(--line); padding: 0.5rem 0 0.8rem; }
  summary { font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: space-between; padding: 0.3rem 0; }
  summary::-webkit-details-marker { display: none; }
  summary::before { content: '▸'; color: var(--muted); margin-right: 0.4rem; }
  details[open] > summary::before { content: '▾'; }
  summary { justify-content: flex-start; }
  .reset { margin-left: auto; color: var(--muted); padding: 0.15rem 0.5rem; }
  .grid { display: grid; grid-template-columns: 1fr 7rem; gap: 0.4rem 0.8rem; align-items: center; }
  .grid input { width: 100%; }
  .checks { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: center; margin-top: 0.7rem; }
  .checks.col { flex-direction: column; align-items: flex-start; }
  .checks label { display: flex; align-items: center; gap: 0.4rem; }
  .tip { position: relative; color: var(--accent-2); cursor: help; margin-left: 0.2rem; padding: 0 0.25rem; }
  .tiptext {
    display: none; position: absolute; left: 0; top: 1.4rem; z-index: 5; white-space: nowrap;
    background: var(--panel-head); border: 1px solid var(--line); border-radius: 6px; padding: 0.5rem 0.7rem;
    color: var(--text); font-size: 0.85rem; grid-template-columns: auto auto; gap: 0.2rem 1rem;
  }
  .tip:hover .tiptext, .tip:focus .tiptext { display: grid; }
</style>
