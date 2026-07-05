import { LAYER_DEFS, LayerInstance } from './layers';
import { ICONS, iconForLayer } from './icons';

export interface StackCallbacks {
  onToggle(uid: string, enabled: boolean): void;
  onDelete(uid: string): void;
  onReset(uid: string): void;
  onDuplicate(uid: string): void;
  onReorderTo(uid: string, beforeUid: string | null): void;
  onAdd(): void;
  onCountChange(n: number): void;
  onPreview(uid: string | null): void;
  onSelect(uid: string | null): void;
  onRename(uid: string, name: string | null): void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export class StackUI {
  root: HTMLElement;
  private cb: StackCallbacks;
  private dragUid: string | null = null;
  private selectedUid: string | null = null;
  private lastUids = new Set<string>();
  private lastEmittedSelect: string | null | undefined = undefined;

  constructor(parent: HTMLElement, cb: StackCallbacks) {
    this.root = parent;
    this.cb = cb;
    parent.addEventListener('mouseleave', () => this.cb.onPreview(null));
  }

  getSelectedUid(): string | null { return this.selectedUid; }
  setSelectedUid(uid: string | null) {
    this.selectedUid = uid;
    this.root.querySelectorAll('.layer-card').forEach((c) => {
      const e = c as HTMLElement;
      e.classList.toggle('selected', e.dataset.uid === uid);
    });
    this.emitSelectIfChanged();
  }

  private emitSelectIfChanged() {
    if (this.selectedUid !== this.lastEmittedSelect) {
      this.lastEmittedSelect = this.selectedUid;
      this.cb.onSelect(this.selectedUid);
    }
  }

  render(stack: LayerInstance[]) {
    this.cb.onCountChange(stack.length);
    if (stack.length > 0 && !stack.find((l) => l.uid === this.selectedUid)) {
      this.selectedUid = stack[0].uid;
    }
    if (stack.length === 0) this.selectedUid = null;

    if (stack.length === 0) {
      this.root.innerHTML = `
        <div class="stack-empty">
          <span>No layers yet</span>
          <span class="sub">add one to begin</span>
        </div>
        <button class="add-layer">${ICONS.plus}<span class="grow">Add layer</span><span class="kbd">⌘K</span></button>`;
      this.wireAdd();
      this.emitSelectIfChanged();
      return;
    }

    const currentUids = new Set(stack.map((l) => l.uid));
    const newUids = new Set(stack.filter((l) => !this.lastUids.has(l.uid)).map((l) => l.uid));

    const cards = stack.map((inst) => this.renderCard(inst)).join('');
    this.root.innerHTML = `${cards}<button class="add-layer">${ICONS.plus}<span class="grow">Add layer</span><span class="kbd">⌘K</span></button>`;
    this.wire();

    this.root.querySelectorAll<HTMLElement>('.layer-card').forEach((card) => {
      if (newUids.has(card.dataset.uid!)) {
        card.classList.add('entering');
        setTimeout(() => card.classList.remove('entering'), 300);
      }
    });
    this.lastUids = currentUids;
    this.emitSelectIfChanged();
  }

  private renderCard(inst: LayerInstance): string {
    const def = LAYER_DEFS[inst.defId];
    if (!def) return '';
    const icon = iconForLayer(def.id);
    const selected = inst.uid === this.selectedUid ? ' selected' : '';
    const off = inst.enabled ? '' : ' off';
    const displayName = (inst.name && inst.name.trim()) || def.name;
    const renamed = inst.name && inst.name.trim() ? ' renamed' : '';
    const subtitle = inst.name && inst.name.trim() ? esc(def.name) : esc(def.category);
    return `<div class="layer-card${selected}${off}" data-uid="${inst.uid}" draggable="true">
      <div class="layer-head">
        <span class="layer-handle" data-handle data-tip="Drag to reorder" aria-label="Drag to reorder">${ICONS.drag}</span>
        <span class="layer-icon">${icon}</span>
        <div class="layer-meta">
          <span class="layer-name${renamed}" data-tip="Double-click to rename">${esc(displayName)}</span>
          <span class="layer-cat">${subtitle}</span>
        </div>
        <span class="layer-actions">
          <button class="lact${inst.enabled ? ' on' : ''}" data-act="toggle" data-tip="Enable / disable" aria-label="Enable or disable layer">${inst.enabled ? ICONS.power : ICONS.power_off}</button>
          <button class="lact" data-act="reset" data-tip="Reset to defaults" aria-label="Reset layer to defaults">${ICONS.reset}</button>
          <button class="lact" data-act="dup" data-tip="Duplicate · ⌘D" aria-label="Duplicate layer">${ICONS.duplicate}</button>
          <button class="lact danger" data-act="del" data-tip="Remove" aria-label="Remove layer">${ICONS.trash}</button>
        </span>
      </div>
    </div>`;
  }

  private wireAdd() {
    const btn = this.root.querySelector<HTMLButtonElement>('.add-layer');
    if (btn) btn.onclick = () => this.cb.onAdd();
  }

  private wire() {
    this.wireAdd();

    this.root.querySelectorAll<HTMLDivElement>('.layer-card').forEach((card) => {
      const uid = card.dataset.uid!;
      const handle = card.querySelector<HTMLElement>('[data-handle]');
      const head = card.querySelector<HTMLElement>('.layer-head')!;

      card.addEventListener('mouseenter', () => this.cb.onPreview(uid));

      head.addEventListener('click', (e) => {
        const t = e.target as HTMLElement;
        if (t.closest('.lact') || t.closest('.layer-handle')) return;
        this.selectedUid = uid;
        this.root.querySelectorAll('.layer-card').forEach((c) => c.classList.remove('selected'));
        card.classList.add('selected');
        this.emitSelectIfChanged();
      });

      // drag-and-drop
      card.addEventListener('dragstart', (e) => {
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        this.dragUid = uid;
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        this.dragUid = null;
        card.classList.remove('dragging');
        this.clearDropMarks();
      });
      card.addEventListener('dragover', (e) => {
        if (!this.dragUid || this.dragUid === uid) return;
        e.preventDefault();
        const r = card.getBoundingClientRect();
        const above = e.clientY < r.top + r.height / 2;
        this.clearDropMarks();
        card.classList.add(above ? 'drop-above' : 'drop-below');
      });
      card.addEventListener('dragleave', (e) => {
        if (!card.contains(e.relatedTarget as Node)) {
          card.classList.remove('drop-above', 'drop-below');
        }
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!this.dragUid || this.dragUid === uid) return;
        const r = card.getBoundingClientRect();
        const above = e.clientY < r.top + r.height / 2;
        const before = above ? uid : nextSiblingUid(card);
        this.cb.onReorderTo(this.dragUid, before);
        this.clearDropMarks();
      });
      card.addEventListener('mousedown', (e) => {
        const onHandle = handle && (e.target === handle || handle.contains(e.target as Node));
        card.draggable = !!onHandle;
      });
      card.addEventListener('mouseup', () => { card.draggable = true; });

      card.querySelectorAll<HTMLButtonElement>('.lact').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const act = btn.dataset.act!;
          if (act === 'toggle') this.cb.onToggle(uid, card.classList.contains('off'));
          else if (act === 'del') this.cb.onDelete(uid);
          else if (act === 'reset') this.cb.onReset(uid);
          else if (act === 'dup') this.cb.onDuplicate(uid);
        });
      });

      // Rename layer: double-click the name to edit inline.
      const nameEl = card.querySelector<HTMLElement>('.layer-name');
      if (nameEl) {
        nameEl.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          this.beginRename(uid, nameEl);
        });
      }
    });
  }

  private beginRename(uid: string, nameEl: HTMLElement) {
    const orig = nameEl.textContent ?? '';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'layer-name-input';
    input.value = orig;
    input.spellcheck = false;
    input.maxLength = 40;
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const commit = (save: boolean) => {
      if (done) return;
      done = true;
      const raw = input.value.trim();
      // Empty means restore default (defId's name).
      const next = save ? (raw === '' ? null : raw) : null;
      // Rebuild card by delegating to the parent handler; caller will re-render.
      if (save) this.cb.onRename(uid, next);
      // Restore the span even if we won't re-render (e.g., no-op).
      input.replaceWith(nameEl);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter')  { e.preventDefault(); commit(true); }
      if (e.key === 'Escape') { e.preventDefault(); commit(false); }
    });
    input.addEventListener('blur', () => commit(true));
  }

  private clearDropMarks() {
    this.root.querySelectorAll('.drop-above, .drop-below').forEach((el) => {
      el.classList.remove('drop-above', 'drop-below');
    });
  }
}

function nextSiblingUid(card: HTMLElement): string | null {
  const next = card.nextElementSibling as HTMLElement | null;
  if (next && next.classList.contains('layer-card')) return next.dataset.uid ?? null;
  return null;
}
