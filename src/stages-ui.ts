import { LAYER_DEFS, LayerDef, LayerInstance } from './layers';
import { iconForLayer } from './icons';

export interface StagesCallbacks {
  onCanvasMounted(uid: string, canvas: HTMLCanvasElement): void;
  onCountChange(n: number): void;
  onPreview(uid: string | null): void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function captionFor(inst: LayerInstance, def: LayerDef): string {
  const nonColor = def.paramDefs
    .map((p, i) => ({ p, v: inst.params[i] }))
    .filter(({ p }) => !p.color);
  if (nonColor.length === 0) return def.description;
  const parts = nonColor.slice(0, 3).map(({ p, v }) => {
    const st = p.step ?? 0.01;
    const dec = st >= 1 ? 0 : Math.min(2, Math.ceil(-Math.log10(st)));
    return `${p.key} ${v.toFixed(dec)}`;
  });
  return parts.join(' · ');
}

export class StagesUI {
  root: HTMLElement;
  private cb: StagesCallbacks;

  constructor(parent: HTMLElement, cb: StagesCallbacks) {
    this.root = parent;
    this.cb = cb;
    parent.addEventListener('mouseleave', () => this.cb.onPreview(null));
  }

  render(stack: LayerInstance[]) {
    this.cb.onCountChange(stack.length);
    if (stack.length === 0) {
      this.root.innerHTML = `<div class="stages-empty">Add a layer and each step of the pipeline will appear here.</div>`;
      return;
    }
    const cards = stack.map((inst, i) => {
      const def = LAYER_DEFS[inst.defId];
      if (!def) return '';
      const cap = captionFor(inst, def);
      return `<div class="stage-card${inst.enabled ? '' : ' off'}" data-uid="${inst.uid}">
        <div class="stage-head">
          <span class="stage-idx">${String(i + 1).padStart(2, '0')}</span>
          <span class="layer-icon">${iconForLayer(def.id)}</span>
          <span class="stage-name">${esc(def.name)}</span>
        </div>
        <canvas class="stage-canvas" data-uid="${inst.uid}"></canvas>
        <div class="stage-cap">${esc(cap)}</div>
      </div>`;
    }).join('');
    this.root.innerHTML = cards;
    this.root.querySelectorAll<HTMLCanvasElement>('.stage-canvas').forEach((cv) => {
      const uid = cv.dataset.uid!;
      this.cb.onCanvasMounted(uid, cv);
    });
    this.root.querySelectorAll<HTMLDivElement>('.stage-card').forEach((card) => {
      const uid = card.dataset.uid!;
      card.addEventListener('mouseenter', () => this.cb.onPreview(uid));
    });
  }
}
