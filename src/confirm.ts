// Lightweight confirmation dialog used to explain why a browser permission
// prompt is about to fire (webcam, mic, screen share). Remembers per-key
// consent in localStorage so users don't get double-prompted after they've
// already opted in.

const KEY_PREFIX = 'shade:consent:';

export interface ConfirmOptions {
  key: string;              // localStorage key suffix; identifies the consent scope
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

export function hasConsented(key: string): boolean {
  try { return localStorage.getItem(KEY_PREFIX + key) === '1'; } catch { return false; }
}

export function forgetConsent(key: string) {
  try { localStorage.removeItem(KEY_PREFIX + key); } catch {}
}

// Serialize dialogs so presets that request several permissions in one tick
// (e.g. webcam + mic) don't stack overlays where a single Enter/Escape leaks
// across multiple prompts.
let pendingChain: Promise<unknown> = Promise.resolve();

export function confirmPermission(opts: ConfirmOptions): Promise<boolean> {
  if (hasConsented(opts.key)) return Promise.resolve(true);
  const next = pendingChain.then(() => showConfirm(opts));
  pendingChain = next.catch(() => undefined);
  return next;
}

function showConfirm(opts: ConfirmOptions): Promise<boolean> {
  if (hasConsented(opts.key)) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const root = document.createElement('div');
    root.className = 'confirm-overlay';
    root.innerHTML = `
      <div class="confirm-frame" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 class="confirm-title" id="confirm-title">${escapeHtml(opts.title)}</h2>
        <p class="confirm-body">${escapeHtml(opts.body)}</p>
        <div class="confirm-actions">
          <button class="confirm-cancel" type="button">${escapeHtml(opts.cancelLabel ?? 'Cancel')}</button>
          <button class="confirm-ok" type="button">${escapeHtml(opts.confirmLabel ?? 'Continue')}</button>
        </div>
      </div>`;
    document.body.appendChild(root);
    requestAnimationFrame(() => root.classList.add('show'));

    const done = (ok: boolean) => {
      root.classList.remove('show');
      setTimeout(() => root.remove(), 220);
      if (ok) {
        try { localStorage.setItem(KEY_PREFIX + opts.key, '1'); } catch {}
      }
      window.removeEventListener('keydown', onKey);
      resolve(ok);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); done(false); }
      if (e.key === 'Enter')  { e.preventDefault(); done(true);  }
    };
    window.addEventListener('keydown', onKey);
    root.querySelector<HTMLButtonElement>('.confirm-ok')!.addEventListener('click', () => done(true));
    root.querySelector<HTMLButtonElement>('.confirm-cancel')!.addEventListener('click', () => done(false));
    root.addEventListener('click', (e) => { if (e.target === root) done(false); });
    // Focus the confirm button so Enter works from any starting state.
    requestAnimationFrame(() => {
      root.querySelector<HTMLButtonElement>('.confirm-ok')?.focus();
    });
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
