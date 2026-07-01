// Lightweight tooltip primitive — apply `data-tip="text"` to any element.
let active: HTMLElement | null = null;
let timer: number | null = null;
let tipEl: HTMLDivElement | null = null;

function ensure(): HTMLDivElement {
  if (tipEl) return tipEl;
  tipEl = document.createElement('div');
  tipEl.className = 'tip';
  document.body.appendChild(tipEl);
  return tipEl;
}

function position(target: HTMLElement) {
  const t = ensure();
  const r = target.getBoundingClientRect();
  // Make tip visible first to measure
  t.style.left = '0px';
  t.style.top = '-9999px';
  const tr = t.getBoundingClientRect();
  let left = r.left + r.width / 2 - tr.width / 2;
  let top = r.bottom + 8;
  if (top + tr.height > window.innerHeight - 8) top = r.top - tr.height - 8;
  left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, left));
  t.style.left = left + 'px';
  t.style.top = top + 'px';
}

function show(target: HTMLElement) {
  const text = target.dataset.tip;
  if (!text) return;
  const t = ensure();
  t.textContent = text;
  t.classList.add('show');
  position(target);
}

function hide() {
  if (tipEl) tipEl.classList.remove('show');
}

export function initTooltips() {
  document.addEventListener('pointerover', (e) => {
    const target = (e.target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null;
    if (!target || target === active) return;
    active = target;
    if (timer) clearTimeout(timer);
    timer = window.setTimeout(() => show(target), 380);
  });
  document.addEventListener('pointerout', (e) => {
    const target = (e.target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null;
    if (target && target === active) {
      active = null;
      if (timer) { clearTimeout(timer); timer = null; }
      hide();
    }
  });
  document.addEventListener('scroll', () => { if (timer) clearTimeout(timer); hide(); }, true);
  document.addEventListener('pointerdown', () => { if (timer) clearTimeout(timer); hide(); }, true);
  window.addEventListener('blur', () => hide());
}
