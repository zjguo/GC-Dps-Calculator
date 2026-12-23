<script lang="ts">
  import { TA_WEAPONS } from '../model/model';
  import { TREASURES } from '../model/data';
  import {
    candidates, duplicateLine, duplicateRune, lineRangeDisplay, markLine, markOrb, markRune, runeOptions, orbRangeDisplay, rowOptions, runeRangeDisplay,
    runeStat, shapeOf, statUnit, unitFor, type Loadout, type Mark, type ValueUnit,
  } from '../app/loadout';
  import { orbName, runeName, statName, weaponName } from '../app/names';

  let { loadout, unitKey, readonly = false }: { loadout: Loadout; unitKey: string; readonly?: boolean } = $props();

  const unit = $derived(unitFor(unitKey, loadout));
  const c = $derived(candidates(unit));
  const shape = $derived(shapeOf(c));
  const isArcher = $derived(unitKey === 'TownArcher');
  const who = $derived(isArcher ? 'The town archer' : 'This unit');
  // AccessorySlot is "All" for every unit (any accessory fits)
  const slotNames = $derived([unit.d.WeaponSlot ? String(unit.d.WeaponSlot) : 'Weapon', 'Accessory']);

  // Poison Bow's own poison damage at max level (ArcherPoisonDamage)
  const pb = TREASURES.PoisonBow.Stat1;
  const bowPoison = pb.Value + pb.LevelPerValue * ((TREASURES.PoisonBow.MaxLevel ?? 1) - 1);
  const SUFFIX: Record<ValueUnit, string> = { pct: '%', sec: 's', int: '' };
  const fmtRange = ([a, b]: [number, number], u: ValueUnit) => `Roll range ${a}–${b}${SUFFIX[u]}`;

  interface Row { kind: 'line' | 'rune'; idx: number; options: string[]; red: string[]; mark: Mark; unit: ValueUnit; range: string; placeholder: string; why?: string }

  /** Per item: the visible line and rune rows with their options and validation marks. */
  const rows: Row[][] = $derived(
    loadout.items.map((item, i) => [
      ...item.lines.slice(0, shape.lines).map((e, row): Row => {
        const u = statUnit(e.stat || 'DamagePercent');
        return {
          kind: 'line', idx: row, options: rowOptions(c, shape, row, item.lines), red: c.red, mark: markLine(c, shape, row, e, item.lines), unit: u,
          why: duplicateLine(shape, row, item.lines) ? `${statName('CooldownInt')} can't go with two ${statName('Cooldown')} lines on one item — not counted` : undefined,
          range: e.stat ? fmtRange(lineRangeDisplay(e.stat), u) : '',
          placeholder: row === shape.redRow ? 'Line or red line…' : 'Line…',
        };
      }),
      ...item.runes.slice(0, shape.runes).map((e, k): Row => {
        const u = e.rune ? statUnit(runeStat(e.rune)) : 'pct';
        return {
          kind: 'rune', idx: k, options: runeOptions(c, i, k, item.runes.slice(0, shape.runes)), red: [], mark: markRune(c, e, i, k, item.runes), unit: u,
          why: duplicateRune(k, item.runes) ? `Only one ${runeName(e.rune)} rune per item — not counted` : undefined,
          range: e.rune ? fmtRange(runeRangeDisplay(e.rune), u) : '', placeholder: 'Rune…',
        };
      }),
    ]),
  );
  const orbMark = $derived(markOrb(c, loadout.orb.name, loadout.orb.value));

  function setNum(e: Event, apply: (v: number | null) => void) {
    const v = (e.currentTarget as HTMLInputElement).valueAsNumber;
    apply(Number.isFinite(v) ? v : null);
  }
  const label = (kind: 'line' | 'rune', key: string) => (kind === 'line' ? statName(key) : runeName(key));
</script>

{#snippet valueInput(value: number | null, u: ValueUnit, mark: Mark, title: string, aria: string, apply: (v: number | null) => void)}
  <span class="val">
    <input
      type="number" step={u === 'int' ? 1 : u === 'sec' ? 0.01 : 0.1} inputmode="decimal" value={value ?? ''} disabled={readonly}
      class={{ 'mark-range': mark === 'range' }} {title} aria-label={aria}
      oninput={(e) => setNum(e, apply)}
    />
    <span class="suffix">{SUFFIX[u]}</span>
  </span>
{/snippet}

{#snippet picker(value: string, r: Row, aria: string, apply: (v: string) => void)}
  <select
    {value} disabled={readonly} aria-label={aria}
    class={{ 'mark-invalid': r.mark === 'invalid', red: r.red.includes(value), rune: r.kind === 'rune' }}
    title={r.mark === 'invalid' ? (r.why ?? `${who} can't use ${label(r.kind, value)} here — not counted`) : ''}
    onchange={(e) => apply((e.currentTarget as HTMLSelectElement).value)}
  >
    <option value="">{r.placeholder}</option>
    {#each r.options as o}
      <option value={o} class={{ red: r.red.includes(o) }}>{r.kind === 'rune' ? '◆ ' : ''}{label(r.kind, o)}{r.red.includes(o) ? ' (red)' : ''}</option>
    {/each}
    {#if value && !r.options.includes(value)}<option value={value}>{label(r.kind, value)} (can't use)</option>{/if}
  </select>
{/snippet}

{#snippet entryRow(e: { value: number | null; stat?: string; rune?: string }, r: Row, slot: string)}
  <div class="line">
    {@render picker((r.kind === 'line' ? e.stat : e.rune) ?? '', r, `${slot} ${r.kind} ${r.idx + 1}`, (v) => {
      if (r.kind === 'line') e.stat = v;
      else e.rune = v;
      // a new pick starts at its max roll
      e.value = !v ? null : (r.kind === 'line' ? lineRangeDisplay(v) : runeRangeDisplay(v))[1];
    })}
    {@render valueInput(e.value, r.unit, r.mark, r.range, `${slot} ${r.kind} ${r.idx + 1} value`, (v) => (e.value = v))}
  </div>
{/snippet}

<div class="editor">
  {#if isArcher}
    <div class="archer">
      <label>
        <span class="muted small">Weapon</span>
        <select value={loadout.weapon} disabled={readonly} onchange={(e) => (loadout.weapon = (e.currentTarget as HTMLSelectElement).value)}>
          {#each TA_WEAPONS as w}<option value={w}>{weaponName(w)}</option>{/each}
        </select>
        {#if loadout.weapon === 'PoisonBow'}<button type="button" class="tip ghost srcbtn" aria-label="Poison Bow poison damage: details">+{(bowPoison * 100).toFixed(2)}% poison
          <span class="tiptext box">
            <span>Poison Bow poison damage</span><span class="num">+{(bowPoison * 100).toFixed(2)}%</span>
            <span class="muted note">A separate damage over time that ignores resistance.</span>
          </span></button>{/if}
      </label>
      <label>
        <span class="muted small">Item layout</span>
        <select value={loadout.taLayout} disabled={readonly}
          onchange={(e) => (loadout.taLayout = (e.currentTarget as HTMLSelectElement).value as Loadout['taLayout'])}>
          <option value="lines">3 lines + 1 rune</option>
          <option value="runes">2 lines + 2 runes</option>
        </select>
      </label>
    </div>
  {/if}

  {#each loadout.items as item, i}
    <section class="card">
      <h4>{slotNames[i]}</h4>
      {#each rows[i] ?? [] as r (r.kind + r.idx)}
        {@render entryRow(r.kind === 'line' ? item.lines[r.idx] : item.runes[r.idx], r, slotNames[i])}
      {/each}
    </section>
  {/each}

  <section class="card">
    <h4>Orb</h4>
    <div class="line">
      {@render picker(loadout.orb.name, {
        kind: 'line', idx: 0, options: c.orbs, red: [], mark: orbMark, unit: 'pct', range: '', placeholder: 'Orb…',
      }, 'Orb', (v) => { loadout.orb.name = v; loadout.orb.value = v ? orbRangeDisplay(v)[1] : null; })}
      {@render valueInput(loadout.orb.value, 'pct', orbMark,
        loadout.orb.name ? fmtRange(orbRangeDisplay(loadout.orb.name), 'pct') : '', 'Orb value', (v) => (loadout.orb.value = v))}
    </div>
  </section>
</div>

<style>
  .editor { display: flex; flex-direction: column; gap: 0.7rem; }
  .archer { display: flex; gap: 0.8rem; flex-wrap: wrap; }
  .archer label { display: flex; flex-direction: column; gap: 0.2rem; }
  .card { background: var(--panel-2); border: 1px solid var(--line); border-radius: 8px; padding: 0.6rem 0.7rem 0.7rem; }
  h4 { margin: 0 0 0.45rem; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
  .line { display: grid; grid-template-columns: 1fr 7.5rem; gap: 0.45rem; margin-top: 0.35rem; }
  .line :global(select) { width: 100%; }
  select.rune { color: #c9b8ff; }
  select.red { color: #ff8a80; }
  .srcbtn { color: var(--text); font: inherit; font-size: 0.85rem; padding: 0 0 0 0.4rem; text-decoration: underline dotted var(--muted); text-underline-offset: 3px; }
  .tiptext.box { white-space: normal; width: max-content; max-width: min(20rem, calc(100vw - 3rem)); }
  .tiptext .num { white-space: nowrap; text-align: right; }
  .tiptext .note { grid-column: 1 / -1; border-top: 1px solid var(--line); padding-top: 0.25rem; }
  option { color: var(--text); background: var(--panel); }
  option.red { color: #ff8a80; }
  .val { display: flex; align-items: center; gap: 0.25rem; }
  .val input { width: 100%; text-align: right; }
  .suffix { width: 0.9rem; color: var(--muted); font-size: 0.85rem; }
  @media (max-width: 600px) { .line { grid-template-columns: 1fr 5.8rem; } }
</style>
