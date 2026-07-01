export interface CommandPreview {
  swatches?: string[];
  description?: string;
  useFor?: string;
  tags?: string[];
  meta?: string;
  actionHint?: string;
}

export interface Command {
  id: string;
  label: string;
  hint?: string;
  group?: string;
  icon?: string;          // inline SVG html
  iconColor?: string;     // accent the icon container with this background
  preview?: CommandPreview;
  run: () => void | Promise<void>;
}

function score(query: string, label: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const s = label.toLowerCase();
  if (s === q) return 1000;
  if (s.startsWith(q)) return 500 - s.length;
  let qi = 0, sc = 0, lastIdx = -2;
  for (let i = 0; i < s.length && qi < q.length; i++) {
    if (s[i] === q[qi]) {
      sc += i === 0 || /\W/.test(s[i - 1]) ? 8 : 3;
      if (i === lastIdx + 1) sc += 4;
      lastIdx = i;
      qi++;
    }
  }
  return qi === q.length ? sc : 0;
}

export class Palette {
  private root: HTMLDivElement;
  private input!: HTMLInputElement;
  private list!: HTMLDivElement;
  private preview!: HTMLDivElement;
  private commands: Command[] = [];
  private filtered: { cmd: Command; sc: number }[] = [];
  private cursor = 0;
  private open_ = false;
  private restoreFocus: HTMLElement | null = null;

  constructor(parent: HTMLElement = document.body) {
    this.root = document.createElement('div');
    this.root.className = 'palette';
    this.root.innerHTML = `
      <div class="palette-frame">
        <div class="palette-input-row">
          <span class="palette-marker">⌘K</span>
          <input class="palette-input" placeholder="Type a preset, layer, or command…" autocomplete="off" spellcheck="false" />
        </div>
        <div class="palette-content">
          <div class="palette-list" role="listbox"></div>
          <div class="palette-preview"></div>
        </div>
        <div class="palette-foot">
          <span><span class="k">↑</span><span class="k">↓</span> Navigate</span>
          <span><span class="k">↩</span> Apply</span>
          <span class="grow"></span>
          <span><span class="k">ESC</span> Close</span>
        </div>
      </div>
    `;
    parent.appendChild(this.root);
    this.input = this.root.querySelector('.palette-input') as HTMLInputElement;
    this.list = this.root.querySelector('.palette-list') as HTMLDivElement;
    this.preview = this.root.querySelector('.palette-preview') as HTMLDivElement;

    this.input.addEventListener('input', () => this.refilter());
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  register(cmd: Command) { this.commands.push(cmd); }

  open(prefill = '') {
    if (this.open_) return;
    this.open_ = true;
    this.restoreFocus = document.activeElement as HTMLElement;
    this.input.value = prefill;
    this.cursor = 0;
    this.root.classList.add('show');
    this.refilter();
    requestAnimationFrame(() => { this.input.focus(); this.input.select(); });
  }

  close() {
    if (!this.open_) return;
    this.open_ = false;
    this.root.classList.remove('show');
    this.restoreFocus?.focus();
  }

  toggle() { this.open_ ? this.close() : this.open(); }

  private refilter() {
    const q = this.input.value.trim();
    const scored = this.commands
      .map((cmd) => ({ cmd, sc: score(q, cmd.label) }))
      .filter((r) => r.sc > 0)
      .sort((a, b) => b.sc - a.sc);
    this.filtered = scored;
    this.cursor = 0;
    this.rerender();
  }

  private rerender() {
    let html = '';
    let lastGroup: string | undefined = undefined;
    this.filtered.forEach((r, i) => {
      const g = r.cmd.group;
      if (g && g !== lastGroup) {
        html += `<div class="palette-group">${escapeHtml(g)}</div>`;
        lastGroup = g;
      }
      const icon = r.cmd.icon
        ? `<span class="palette-icon"${r.cmd.iconColor ? ` style="background:${r.cmd.iconColor}"` : ''}>${r.cmd.icon}</span>`
        : `<span class="palette-icon empty"></span>`;
      html += `<div class="palette-item${i === this.cursor ? ' on' : ''}" data-i="${i}" role="option">
        ${icon}
        <span class="palette-label">${escapeHtml(r.cmd.label)}</span>
        ${r.cmd.hint ? `<span class="palette-hint">${escapeHtml(r.cmd.hint)}</span>` : ''}
      </div>`;
    });
    if (this.filtered.length === 0) {
      html = `<div class="palette-empty">No results.</div>`;
    }
    this.list.innerHTML = html;
    this.list.querySelectorAll<HTMLDivElement>('.palette-item').forEach((el) => {
      el.addEventListener('mouseenter', () => {
        this.cursor = parseInt(el.dataset.i!);
        this.updateCursor();
      });
      el.addEventListener('click', () => {
        this.cursor = parseInt(el.dataset.i!);
        this.invoke();
      });
    });
    this.renderPreview();
    this.scrollCursorIntoView();
  }

  private renderPreview() {
    const hasAny = this.filtered.some((r) => r.cmd.preview);
    if (!hasAny) {
      this.preview.classList.remove('show');
      this.preview.innerHTML = '';
      this.root.classList.remove('has-preview');
      return;
    }
    this.root.classList.add('has-preview');
    this.preview.classList.add('show');
    const r = this.filtered[this.cursor];
    if (!r || !r.cmd.preview) {
      this.preview.innerHTML = `<div class="palette-preview-empty">No preview for this command.</div>`;
      return;
    }
    const p = r.cmd.preview;
    const icon = r.cmd.icon
      ? `<div class="palette-preview-icon"${r.cmd.iconColor ? ` style="background:${r.cmd.iconColor}"` : ''}>${r.cmd.icon}</div>`
      : '';
    const swatches = p.swatches
      ? `<div class="palette-preview-strip">${p.swatches.map((s) => `<span style="background:${s}"></span>`).join('')}</div>`
      : '';
    const useFor = p.useFor
      ? `<div class="palette-preview-section">
          <span class="palette-preview-key">Good for</span>
          <span class="palette-preview-val">${escapeHtml(p.useFor)}</span>
        </div>` : '';
    const tags = p.tags && p.tags.length
      ? `<div class="palette-preview-tags">${p.tags.map((t) => `<span class="ptag">${escapeHtml(t)}</span>`).join('')}</div>` : '';
    this.preview.innerHTML = `
      ${swatches || icon}
      <h3 class="palette-preview-title">${escapeHtml(r.cmd.label)}</h3>
      ${p.description ? `<p class="palette-preview-desc">${escapeHtml(p.description)}</p>` : ''}
      ${useFor}
      ${tags}
      ${p.meta ? `<div class="palette-preview-meta">${escapeHtml(p.meta)}</div>` : ''}
      <button class="palette-apply" type="button">
        <span>${escapeHtml(p.actionHint ?? 'Apply')}</span>
        <span class="palette-apply-kbd">↩</span>
      </button>
    `;
    const applyBtn = this.preview.querySelector<HTMLButtonElement>('.palette-apply');
    if (applyBtn) {
      applyBtn.addEventListener('click', () => this.invoke());
    }
  }

  private updateCursor() {
    this.list.querySelectorAll<HTMLDivElement>('.palette-item').forEach((el) => {
      el.classList.toggle('on', parseInt(el.dataset.i!) === this.cursor);
    });
    this.renderPreview();
    this.scrollCursorIntoView();
  }

  private scrollCursorIntoView() {
    const el = this.list.querySelector<HTMLDivElement>(`.palette-item[data-i="${this.cursor}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }

  private onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.cursor = Math.min(this.filtered.length - 1, this.cursor + 1);
      this.updateCursor();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.cursor = Math.max(0, this.cursor - 1);
      this.updateCursor();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      this.invoke();
      return;
    }
  }

  private async invoke() {
    const r = this.filtered[this.cursor];
    if (!r) return;
    this.close();
    await r.cmd.run();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
