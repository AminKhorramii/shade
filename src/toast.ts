/** Floating toast notification at bottom-center. */
let host: HTMLDivElement | null = null;
let current: HTMLDivElement | null = null;
let hideTimer: number | null = null;

function ensure(): HTMLDivElement {
  if (host) return host;
  host = document.createElement('div');
  host.className = 'toast-host';
  document.body.appendChild(host);
  return host;
}

export function toast(message: string, opts: { duration?: number; tone?: 'default' | 'accent' | 'danger' } = {}) {
  const h = ensure();
  if (current) {
    current.classList.remove('show');
    setTimeout(() => current?.remove(), 200);
    if (hideTimer) clearTimeout(hideTimer);
  }
  const el = document.createElement('div');
  el.className = `toast tone-${opts.tone ?? 'default'}`;
  el.textContent = message;
  h.appendChild(el);
  current = el;
  requestAnimationFrame(() => el.classList.add('show'));
  hideTimer = window.setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => {
      if (current === el) { el.remove(); current = null; }
    }, 240);
  }, opts.duration ?? 1600);
}
