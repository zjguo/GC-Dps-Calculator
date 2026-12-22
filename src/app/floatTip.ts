/**
 * Tooltips (.tip > .tiptext) are placed against the window, not their panel, so a panel's overflow can't cut
 * them off. When one opens (hover or focus) it is moved below its button, or above when there is no room,
 * and kept inside the window.
 */
const GAP = 6;
const EDGE = 8;

function place(btn: HTMLElement): void {
  const tip = btn.querySelector<HTMLElement>(':scope > .tiptext');
  if (!tip) return;
  tip.style.position = 'fixed';
  tip.style.visibility = 'hidden';
  tip.style.right = 'auto';
  tip.style.bottom = 'auto';
  tip.style.left = '0px';
  tip.style.top = '0px';
  // measure once the :hover / :focus rule has shown it
  requestAnimationFrame(() => {
    const r = btn.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    if (!t.width) return; // closed again before it opened
    const wantsLeft = tip.classList.contains('right'); // right-aligned tooltips grow to the left
    let left = wantsLeft ? r.right - t.width : r.left;
    left = Math.min(Math.max(EDGE, left), window.innerWidth - t.width - EDGE);
    const preferUp = tip.classList.contains('up');
    const below = r.bottom + GAP;
    const above = r.top - GAP - t.height;
    let top = preferUp ? above : below;
    if (top < EDGE) top = below;
    if (top + t.height > window.innerHeight - EDGE) top = Math.max(EDGE, above);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.style.visibility = 'visible';
  });
}

export function installFloatTips(root: Document = document): () => void {
  const onEnter = (e: Event) => {
    const btn = (e.target as Element | null)?.closest?.('.tip');
    if (btn instanceof HTMLElement) place(btn);
  };
  root.addEventListener('pointerover', onEnter);
  root.addEventListener('focusin', onEnter);
  return () => {
    root.removeEventListener('pointerover', onEnter);
    root.removeEventListener('focusin', onEnter);
  };
}
