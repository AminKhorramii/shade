import { LAYER_DEFS, LayerInstance } from './layers';
import { iconForLayer } from './icons';
import { ParamRows, ParamRowsCallbacks } from './param-rows';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export interface LearnCallbacks {
  onSwitchLayer(uid: string): void;
  onToggleLayer?(uid: string, enabled: boolean): void;
}

// Layer types that drive a live ML / GPU pipeline. The number badge gets a
// pulsing dot while the layer is enabled — visual proof that the section
// is doing real work behind the scenes.
const LIVE_DEFIDS = new Set(['webcam', 'aura', 'depth', 'style', 'particles', 'audio_pulse']);

export class LearnView {
  root: HTMLElement;
  private stack: LayerInstance[] = [];
  private selectedUid: string | null = null;
  private expandedUid: string | null = null;
  private codeOpenUids = new Set<string>();
  private paramRowsByUid = new Map<string, ParamRows>();
  private paramCb: ParamRowsCallbacks;
  private learnCb: LearnCallbacks;

  constructor(parent: HTMLElement, paramCb: ParamRowsCallbacks, learnCb: LearnCallbacks) {
    this.root = parent;
    this.paramCb = paramCb;
    this.learnCb = learnCb;
    this.render();
  }

  setStack(stack: LayerInstance[]) {
    this.stack = stack;
    if (this.expandedUid && !stack.find((l) => l.uid === this.expandedUid)) {
      this.expandedUid = null;
    }
    this.render();
  }

  setSelected(uid: string | null) {
    if (uid === this.selectedUid) return;
    this.selectedUid = uid;
    if (uid) this.expandedUid = uid;
    this.render();
  }

  /** Push new param value to UI without re-rendering. */
  syncValue(idx: number, value: number) {
    if (!this.expandedUid) return;
    this.paramRowsByUid.get(this.expandedUid)?.setValue(idx, value);
  }

  private render() {
    this.paramRowsByUid.clear();

    if (this.stack.length === 0) {
      this.root.innerHTML = `
        <div class="acc-empty">
          <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="18" cy="18" r="14"/>
            <path d="M18 6 L30 18 L18 30 L6 18 Z"/>
            <circle cx="18" cy="18" r="1.6" fill="currentColor" stroke="none"/>
          </svg>
          <p>Add layers to inspect their parameters.</p>
        </div>`;
      return;
    }

    if (!this.expandedUid && this.selectedUid) this.expandedUid = this.selectedUid;
    if (!this.expandedUid && this.stack[0]) this.expandedUid = this.stack[0].uid;

    this.root.innerHTML = this.stack.map((l, i) => this.renderSection(l, i)).join('');

    this.wire();
  }

  private renderSection(layer: LayerInstance, index: number): string {
    const def = LAYER_DEFS[layer.defId];
    if (!def) return '';

    const open = layer.uid === this.expandedUid;
    const off = !layer.enabled;
    const codeOpen = this.codeOpenUids.has(layer.uid);

    const variants = def.variants ?? [];
    const explainer = def.explainer;

    const variantsHtml = variants.length ? `
      <h4 class="acc-sub-title">Variations</h4>
      <div class="acc-variants">
        ${variants.map((v, vi) => `<button class="lvar" data-vix="${vi}" type="button">${esc(v.name)}</button>`).join('')}
      </div>` : '';

    const codeHtml = open ? `
      <button class="acc-code-toggle ${codeOpen ? 'open' : ''}" type="button" data-action="toggle-code">
        <span>WGSL source</span>
      </button>
      <div class="acc-code">
        <pre class="learn-code">${highlightWgsl(def.body.trim().split('\n').map((l) => l.replace(/^\s{4,}/, '  ')).join('\n'))}</pre>
      </div>` : '';

    const live = !off && LIVE_DEFIDS.has(layer.defId);

    return `
      <section class="acc-section ${open ? 'open' : ''} ${off ? 'off' : ''}" data-uid="${layer.uid}">
        <button class="acc-head" type="button" data-action="expand">
          <span class="acc-num ${live ? 'live' : ''}">${String(index + 1).padStart(2, '0')}</span>
          <span class="acc-icon">${iconForLayer(def.id)}</span>
          <span class="acc-name">${esc(def.name)}</span>
          <span class="acc-cat">${esc(def.category)}</span>
        </button>
        ${open ? `
          <div class="acc-body">
            ${explainer ? `<p class="acc-summary">${esc(explainer.summary)}</p>` : ''}
            ${variantsHtml}
            <h4 class="acc-sub-title">Parameters</h4>
            <div class="acc-params" id="acc-params-${layer.uid}"></div>
            ${codeHtml}
          </div>` : ''}
      </section>`;
  }

  private wire() {
    this.root.querySelectorAll<HTMLElement>('.acc-section').forEach((sec) => {
      const uid = sec.dataset.uid!;
      const layer = this.stack.find((l) => l.uid === uid);
      if (!layer) return;

      const head = sec.querySelector<HTMLButtonElement>('.acc-head')!;
      head.addEventListener('click', () => this.toggleExpand(uid));

      // Wire variants
      sec.querySelectorAll<HTMLButtonElement>('.lvar').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const vix = parseInt(btn.dataset.vix!);
          const variants = LAYER_DEFS[layer.defId]?.variants ?? [];
          const v = variants[vix];
          if (v) this.paramRowsByUid.get(uid)?.applyVariant(v.params);
        });
      });

      // Wire code toggle
      sec.querySelectorAll<HTMLButtonElement>('[data-action="toggle-code"]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.codeOpenUids.has(uid)) this.codeOpenUids.delete(uid);
          else this.codeOpenUids.add(uid);
          btn.classList.toggle('open');
        });
      });

      // Mount params if expanded
      if (uid === this.expandedUid) {
        const host = sec.querySelector<HTMLElement>(`#acc-params-${uid}`);
        if (host) {
          const rows = new ParamRows(host, this.paramCb);
          rows.render(layer);
          this.paramRowsByUid.set(uid, rows);
        }
      }
    });
  }

  private toggleExpand(uid: string) {
    if (this.expandedUid === uid) {
      // Collapse all
      this.expandedUid = null;
    } else {
      this.expandedUid = uid;
      this.learnCb.onSwitchLayer(uid);
    }
    this.render();
  }
}

// ─── WGSL syntax highlighter (kept inline so the file is self-contained) ───
const KEYWORDS = new Set([
  'fn', 'var', 'let', 'return', 'struct', 'if', 'else', 'for', 'while', 'loop',
  'continue', 'break', 'in', 'out', 'true', 'false', 'const',
]);
const TYPES = new Set([
  'f32', 'i32', 'u32', 'bool',
  'vec2f', 'vec3f', 'vec4f', 'vec2i', 'vec3i', 'vec4i', 'vec2u', 'vec3u', 'vec4u',
  'mat2x2f', 'mat3x3f', 'mat4x4f', 'mat2x2', 'mat3x3', 'mat4x4',
  'array', 'sampler', 'texture_2d',
]);
const BUILTINS = new Set([
  'sin', 'cos', 'tan', 'abs', 'floor', 'ceil', 'fract', 'round', 'mix', 'clamp',
  'smoothstep', 'step', 'length', 'distance', 'dot', 'cross', 'normalize',
  'min', 'max', 'pow', 'exp', 'log', 'sqrt', 'textureSample', 'select',
]);

export function highlightWgsl(src: string): string {
  const lines = src.split('\n').map((line) => {
    const c = line.indexOf('//');
    const code = c >= 0 ? line.slice(0, c) : line;
    const comment = c >= 0 ? line.slice(c) : '';
    return tokenize(code) + (comment ? `<span class="cmt">${esc(comment)}</span>` : '');
  });
  return lines.map((l, i) => `<span class="ln">${String(i + 1).padStart(2, ' ')}</span><span class="lc">${l || ' '}</span>`).join('\n');
}

function tokenize(s: string): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j++;
      out += `<span class="str">${esc(s.slice(i, j + 1))}</span>`;
      i = j + 1; continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] ?? ''))) {
      let j = i;
      while (j < s.length && /[0-9.eE+\-fhui]/.test(s[j])) j++;
      out += `<span class="num">${esc(s.slice(i, j))}</span>`;
      i = j; continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z0-9_]/.test(s[j])) j++;
      const w = s.slice(i, j);
      let cls = '';
      if (KEYWORDS.has(w)) cls = 'kw';
      else if (TYPES.has(w)) cls = 'ty';
      else if (BUILTINS.has(w)) cls = 'bi';
      out += cls ? `<span class="${cls}">${esc(w)}</span>` : esc(w);
      i = j; continue;
    }
    if (ch === '@') {
      let j = i + 1;
      while (j < s.length && /[a-zA-Z0-9_]/.test(s[j])) j++;
      out += `<span class="at">${esc(s.slice(i, j))}</span>`;
      i = j; continue;
    }
    out += esc(ch);
    i++;
  }
  return out;
}
