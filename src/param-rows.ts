import { LAYER_DEFS, LayerInstance, LayerDef, ParamDef } from './layers';
import { ColorPicker } from './picker';

export interface ParamRowsCallbacks {
  onChange(uid: string, idx: number, value: number): void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const fmt = (v: number, step: number): string => {
  const dec = step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step)));
  return v.toFixed(dec);
};

const to255 = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 255);

function sliderPct(v: number, min: number, max: number): string {
  if (max === min) return '50%';
  return `${(((v - min) / (max - min)) * 100).toFixed(2)}%`;
}

interface GroupPlan {
  kind: 'color' | 'plain';
  name?: string;
  startIdx: number;
  defs: ParamDef[];
}

function planParams(defs: ParamDef[], offset = 0): GroupPlan[] {
  const plans: GroupPlan[] = [];
  let i = 0;
  while (i < defs.length) {
    const d = defs[i];
    if (d.color && i + 2 < defs.length && defs[i + 1].color === d.color && defs[i + 2].color === d.color) {
      plans.push({ kind: 'color', name: d.color, startIdx: i + offset, defs: [defs[i], defs[i + 1], defs[i + 2]] });
      i += 3;
    } else {
      plans.push({ kind: 'plain', startIdx: i + offset, defs: [d] });
      i += 1;
    }
  }
  return plans;
}

// Module-scoped so collapse state survives when learn-view.ts spawns a fresh
// ParamRows instance (which it does on every stack change). Keyed by defId +
// section name — collapse "Inner color" on one radial layer and every radial
// layer follows suit, which matches how users think about parameter groups.
const _collapsedByDef = new Map<string, Set<string>>();

export class ParamRows {
  private host: HTMLElement;
  private cb: ParamRowsCallbacks;
  private layer: LayerInstance | null = null;
  private def: LayerDef | null = null;

  constructor(host: HTMLElement, cb: ParamRowsCallbacks) {
    this.host = host;
    this.cb = cb;
  }

  private isCollapsed(defId: string, section: string): boolean {
    return _collapsedByDef.get(defId)?.has(section) ?? false;
  }
  private toggleCollapsed(defId: string, section: string) {
    let set = _collapsedByDef.get(defId);
    if (!set) { set = new Set(); _collapsedByDef.set(defId, set); }
    if (set.has(section)) set.delete(section); else set.add(section);
  }

  setValue(idx: number, value: number) {
    if (!this.layer) return;
    this.layer.params[idx] = value;
    const row = this.host.querySelector<HTMLDivElement>(`.param-row[data-idx="${idx}"]`);
    if (!row) return;
    const slider = row.querySelector<HTMLInputElement>('.param-slider')!;
    const num = row.querySelector<HTMLInputElement>('.param-num')!;
    const step = parseFloat(slider.step || '0.01');
    const min = parseFloat(slider.min);
    const max = parseFloat(slider.max);
    slider.value = String(value);
    num.value = fmt(value, step);
    slider.style.setProperty('--val', sliderPct(value, min, max));
    this.updateSwatchFor(idx);
    this.updateModifiedFor(row, idx, value);
  }

  /** Apply a full variant params array, firing onChange for each. */
  applyVariant(params: number[]) {
    if (!this.layer) return;
    const uid = this.layer.uid;
    params.forEach((v, i) => {
      this.setValue(i, v);
      this.cb.onChange(uid, i, v);
    });
  }

  private updateModifiedFor(row: HTMLElement, idx: number, value: number) {
    if (!this.def) return;
    const p = this.def.paramDefs[idx];
    if (!p) return;
    const step = p.step ?? 0.01;
    const modified = Math.abs(value - p.default) > step / 2;
    row.classList.toggle('modified', modified);
  }

  render(layer: LayerInstance | null) {
    if (layer?.uid !== this.layer?.uid && layer) {
      // new layer — keep collapsed state across renders only if same uid
    }
    this.layer = layer;
    this.def = layer ? LAYER_DEFS[layer.defId] ?? null : null;
    if (!this.layer || !this.def) {
      this.host.innerHTML = '';
      return;
    }
    const def = this.def;
    const inst = this.layer;

    let body: string;
    if (def.sections && def.sections.length > 0) {
      body = def.sections.map((sec) => this.renderSection(inst.defId, sec, def, inst)).join('');
    } else {
      const plans = planParams(def.paramDefs, 0);
      body = plans.map((plan) => this.renderGroup(plan, inst)).join('');
    }
    this.host.innerHTML = body;
    this.wire();
  }

  private renderSection(defId: string, sec: { name: string; from: number; to: number }, def: LayerDef, inst: LayerInstance): string {
    const subDefs = def.paramDefs.slice(sec.from, sec.to + 1);
    const plans = planParams(subDefs, sec.from);
    const content = plans.map((plan) => this.renderGroup(plan, inst)).join('');
    const collapsed = this.isCollapsed(defId, sec.name) ? ' collapsed' : '';
    return `<div class="layer-section${collapsed}" data-section="${esc(sec.name)}">
      <button class="section-head" data-toggle="${esc(sec.name)}" type="button">
        <svg class="section-chevron" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5 L6 8 L9 5"/></svg>
        <span class="section-name">${esc(sec.name)}</span>
      </button>
      <div class="section-body">${content}</div>
    </div>`;
  }

  private renderGroup(plan: GroupPlan, inst: LayerInstance): string {
    if (plan.kind === 'color') {
      const r = inst.params[plan.startIdx];
      const g = inst.params[plan.startIdx + 1];
      const b = inst.params[plan.startIdx + 2];
      const bg = `rgb(${to255(r)},${to255(g)},${to255(b)})`;
      const rows = plan.defs.map((d, k) => this.renderRow(d, inst, plan.startIdx + k)).join('');
      return `<div class="color-group" data-group="${esc(plan.name ?? '')}">
        <div class="color-group-title">${esc(plan.name ?? '')}</div>
        <div class="color-group-swatch" data-swatch="${esc(plan.name ?? '')}" style="background:${bg}"></div>
        <div class="color-rows">${rows}</div>
      </div>`;
    }
    return this.renderRow(plan.defs[0], inst, plan.startIdx);
  }

  private renderRow(p: ParamDef, inst: LayerInstance, idx: number): string {
    const st = p.step ?? 0.01;
    const v = inst.params[idx];
    const pct = sliderPct(v, p.min, p.max);
    const defPct = sliderPct(p.default, p.min, p.max);
    const tip = p.hint ? ` data-tip="${esc(p.hint)}"` : '';
    const modified = Math.abs(v - p.default) > st / 2 ? ' modified' : '';
    return `<div class="param-row${modified}" data-idx="${idx}" data-default="${p.default}">
      <span class="param-label" data-scrub${tip}>${esc(p.key)}</span>
      <span class="slider-wrap" style="--def:${defPct}">
        <input class="param-slider" type="range" min="${p.min}" max="${p.max}" step="${st}" value="${v}" style="--val:${pct}">
        <span class="slider-tick"></span>
      </span>
      <span class="num-wrap">
        <input class="param-num" type="number" min="${p.min}" max="${p.max}" step="${st}" value="${fmt(v, st)}">
        <span class="num-stepper">
          <button type="button" data-bump="up" tabindex="-1" aria-label="Increase">▲</button>
          <button type="button" data-bump="down" tabindex="-1" aria-label="Decrease">▼</button>
        </span>
      </span>
      <button class="param-reset" type="button" data-tip="Reset to default" tabindex="-1" aria-label="Reset to default">
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6 a4 4 0 1 0 1.3 -2.9 L2 4.5 M2 2.5 V4.5 H4"/></svg>
      </button>
    </div>`;
  }

  private wire() {
    if (!this.layer || !this.def) return;
    const uid = this.layer.uid;
    const defId = this.layer.defId;

    // section chevrons
    this.host.querySelectorAll<HTMLButtonElement>('.section-head').forEach((head) => {
      const name = head.dataset.toggle!;
      head.addEventListener('click', (e) => {
        e.stopPropagation();
        const section = head.closest('.layer-section') as HTMLElement;
        section.classList.toggle('collapsed');
        this.toggleCollapsed(defId, name);
      });
    });

    // color group swatches → picker
    this.host.querySelectorAll<HTMLDivElement>('.color-group-swatch').forEach((sw) => {
      sw.addEventListener('click', (e) => {
        e.stopPropagation();
        const group = sw.closest('.color-group') as HTMLElement | null;
        if (!group) return;
        const rows = group.querySelectorAll<HTMLDivElement>('.param-row');
        if (rows.length !== 3) return;
        const indices = Array.from(rows).map((r) => parseInt(r.dataset.idx!));
        const sliders = Array.from(rows).map((r) => r.querySelector('.param-slider') as HTMLInputElement);
        const nums = Array.from(rows).map((r) => r.querySelector('.param-num') as HTMLInputElement);
        const initial = {
          r: parseFloat(sliders[0].value),
          g: parseFloat(sliders[1].value),
          b: parseFloat(sliders[2].value),
        };
        new ColorPicker({
          anchor: sw,
          initial,
          onChange: (rgb) => {
            const vals = [rgb.r, rgb.g, rgb.b];
            vals.forEach((v, k) => {
              const sl = sliders[k]; const nm = nums[k];
              sl.value = String(v);
              nm.value = fmt(v, parseFloat(sl.step || '0.01'));
              const mn = parseFloat(sl.min); const mx = parseFloat(sl.max);
              sl.style.setProperty('--val', sliderPct(v, mn, mx));
              this.cb.onChange(uid, indices[k], v);
            });
            sw.style.background = `rgb(${to255(rgb.r)},${to255(rgb.g)},${to255(rgb.b)})`;
          },
        });
      });
    });

    // param rows: sliders, numbers, label scrub, stepper buttons
    this.host.querySelectorAll<HTMLDivElement>('.param-row').forEach((row) => {
      const idx = parseInt(row.dataset.idx!);
      const slider = row.querySelector('.param-slider') as HTMLInputElement;
      const num = row.querySelector('.param-num') as HTMLInputElement;
      const label = row.querySelector('.param-label') as HTMLElement;
      const min = parseFloat(slider.min);
      const max = parseFloat(slider.max);
      const step = parseFloat(slider.step || '0.01');

      const sync = (v: number, src: HTMLInputElement | HTMLElement) => {
        if (src !== slider) slider.value = String(v);
        if (src !== num) num.value = fmt(v, step);
        slider.style.setProperty('--val', sliderPct(v, min, max));
        this.updateSwatchFor(idx);
        this.updateModifiedFor(row, idx, v);
        this.cb.onChange(uid, idx, v);
      };

      slider.addEventListener('input', () => sync(parseFloat(slider.value), slider));
      num.addEventListener('input', () => {
        const v = parseFloat(num.value);
        if (!isFinite(v)) return;
        sync(v, num);
      });
      num.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const mult = e.shiftKey ? 10 : (e.metaKey || e.ctrlKey) ? 0.1 : 1;
        const dir = e.key === 'ArrowUp' ? 1 : -1;
        const cur = parseFloat(num.value) || 0;
        let v = cur + dir * step * mult;
        v = Math.max(min, Math.min(max, v));
        v = Math.round(v / step) * step;
        sync(v, num);
      });

      row.querySelectorAll<HTMLButtonElement>('.num-stepper button').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const dir = btn.dataset.bump === 'up' ? 1 : -1;
          const mult = e.shiftKey ? 10 : (e.metaKey || e.ctrlKey) ? 0.1 : 1;
          const cur = parseFloat(num.value) || 0;
          let v = cur + dir * step * mult;
          v = Math.max(min, Math.min(max, v));
          v = Math.round(v / step) * step;
          sync(v, num);
        });
      });

      // reset-to-default button
      const resetBtn = row.querySelector<HTMLButtonElement>('.param-reset');
      if (resetBtn) {
        resetBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const def = parseFloat(row.dataset.default || '0');
          sync(def, resetBtn);
        });
      }

      // label scrubbing
      let scrub: { x: number; v: number } | null = null;
      const onMove = (ev: PointerEvent) => {
        if (!scrub) return;
        const range = max - min;
        const pxPerRange = 240;
        const delta = ((ev.clientX - scrub.x) / pxPerRange) * range;
        let v = scrub.v + (ev.shiftKey ? delta * 4 : ev.metaKey || ev.ctrlKey ? delta * 0.1 : delta);
        v = Math.round(v / step) * step;
        v = Math.max(min, Math.min(max, v));
        sync(v, label);
      };
      const onUp = () => {
        scrub = null;
        document.body.classList.remove('scrubbing');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      label.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        scrub = { x: e.clientX, v: parseFloat(slider.value) };
        document.body.classList.add('scrubbing');
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    });
  }

  private updateSwatchFor(paramIdx: number) {
    const row = this.host.querySelector(`.param-row[data-idx="${paramIdx}"]`) as HTMLElement | null;
    if (!row) return;
    const group = row.closest('.color-group') as HTMLElement | null;
    if (!group) return;
    const rows = group.querySelectorAll<HTMLDivElement>('.param-row');
    if (rows.length !== 3) return;
    const vals = Array.from(rows).map((r) => parseFloat((r.querySelector('.param-slider') as HTMLInputElement).value));
    const swatch = group.querySelector<HTMLElement>('.color-group-swatch');
    if (swatch) swatch.style.background = `rgb(${to255(vals[0])},${to255(vals[1])},${to255(vals[2])})`;
  }
}
