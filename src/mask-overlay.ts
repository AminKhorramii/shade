import type { LayerInstance } from './layers';

// Param indices that the LIQUID layer exposes for the spatial ellipse.
const PARAM_CX = 7;
const PARAM_CY = 8;
const PARAM_RX = 9;
const PARAM_RY = 10;
const PARAM_FALLOFF = 11;

type Mode = null | 'center' | 'rx' | 'ry';

export interface MaskOverlayCallbacks {
  onParamChange: (uid: string, paramIdx: number, value: number) => void;
}

export class MaskOverlay {
  private svg: SVGSVGElement;
  private group: SVGGElement;
  private centerEl: SVGGElement;
  private ellipseEl: SVGEllipseElement;
  private falloffEl: SVGEllipseElement;
  private hRxEl: SVGCircleElement;
  private hRyEl: SVGCircleElement;
  private current: LayerInstance | null = null;
  private mode: Mode = null;
  private pointerId = -1;
  private resizeObs: ResizeObserver;

  constructor(
    private canvas: HTMLCanvasElement,
    private host: HTMLElement,
    private callbacks: MaskOverlayCallbacks,
  ) {
    const NS = 'http://www.w3.org/2000/svg';
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.classList.add('mask-overlay');
    this.svg.style.display = 'none';
    this.group = document.createElementNS(NS, 'g');
    this.svg.appendChild(this.group);

    this.falloffEl = document.createElementNS(NS, 'ellipse');
    this.falloffEl.classList.add('mask-overlay-falloff');
    this.group.appendChild(this.falloffEl);

    this.ellipseEl = document.createElementNS(NS, 'ellipse');
    this.ellipseEl.classList.add('mask-overlay-ellipse');
    this.group.appendChild(this.ellipseEl);

    this.centerEl = document.createElementNS(NS, 'g');
    this.centerEl.classList.add('mask-overlay-center');
    const centerDisc = document.createElementNS(NS, 'circle');
    centerDisc.setAttribute('r', '10');
    centerDisc.classList.add('mask-overlay-center-disc');
    this.centerEl.appendChild(centerDisc);
    const crossH = document.createElementNS(NS, 'line');
    crossH.setAttribute('x1', '-14'); crossH.setAttribute('x2', '14');
    crossH.setAttribute('y1', '0'); crossH.setAttribute('y2', '0');
    crossH.classList.add('mask-overlay-cross');
    this.centerEl.appendChild(crossH);
    const crossV = document.createElementNS(NS, 'line');
    crossV.setAttribute('x1', '0'); crossV.setAttribute('x2', '0');
    crossV.setAttribute('y1', '-14'); crossV.setAttribute('y2', '14');
    crossV.classList.add('mask-overlay-cross');
    this.centerEl.appendChild(crossV);
    this.group.appendChild(this.centerEl);

    this.hRxEl = document.createElementNS(NS, 'circle');
    this.hRxEl.setAttribute('r', '7');
    this.hRxEl.classList.add('mask-overlay-handle', 'mask-overlay-handle-rx');
    this.group.appendChild(this.hRxEl);

    this.hRyEl = document.createElementNS(NS, 'circle');
    this.hRyEl.setAttribute('r', '7');
    this.hRyEl.classList.add('mask-overlay-handle', 'mask-overlay-handle-ry');
    this.group.appendChild(this.hRyEl);

    this.host.appendChild(this.svg);

    this.centerEl.addEventListener('pointerdown', (e) => this._startDrag(e as PointerEvent, 'center'));
    this.hRxEl.addEventListener('pointerdown', (e) => this._startDrag(e as PointerEvent, 'rx'));
    this.hRyEl.addEventListener('pointerdown', (e) => this._startDrag(e as PointerEvent, 'ry'));
    window.addEventListener('pointermove', (e) => this._onMove(e));
    window.addEventListener('pointerup', (e) => this._onUp(e));
    window.addEventListener('pointercancel', (e) => this._onUp(e));

    this.resizeObs = new ResizeObserver(() => this._syncSize());
    this.resizeObs.observe(this.canvas);
    this._syncSize();
  }

  private _syncSize(): void {
    const cr = this.canvas.getBoundingClientRect();
    const hr = this.host.getBoundingClientRect();
    this.svg.style.left = (cr.left - hr.left) + 'px';
    this.svg.style.top = (cr.top - hr.top) + 'px';
    this.svg.style.width = cr.width + 'px';
    this.svg.style.height = cr.height + 'px';
    if (this.current) this._render();
  }

  private _startDrag(e: PointerEvent, mode: Exclude<Mode, null>): void {
    if (!this.current) return;
    e.preventDefault();
    e.stopPropagation();
    this.mode = mode;
    this.pointerId = e.pointerId;
    try { (e.target as Element).setPointerCapture(e.pointerId); } catch {}
  }

  private _onMove(e: PointerEvent): void {
    if (!this.current || !this.mode || e.pointerId !== this.pointerId) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || h <= 0) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (this.mode === 'center') {
      const cx = clamp01(x / w);
      const cy = clamp01(y / h);
      this._set(PARAM_CX, cx);
      this._set(PARAM_CY, cy);
    } else if (this.mode === 'rx') {
      const cx_px = this.current.params[PARAM_CX] * w;
      const rx = Math.abs(x - cx_px) / h;
      this._set(PARAM_RX, Math.max(0.01, Math.min(1.5, rx)));
    } else if (this.mode === 'ry') {
      const cy_px = this.current.params[PARAM_CY] * h;
      const ry = Math.abs(y - cy_px) / h;
      this._set(PARAM_RY, Math.max(0.01, Math.min(1.5, ry)));
    }
    this._render();
  }

  private _onUp(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    this.mode = null;
    this.pointerId = -1;
  }

  private _set(idx: number, v: number): void {
    if (!this.current) return;
    this.current.params[idx] = v;
    this.callbacks.onParamChange(this.current.uid, idx, v);
  }

  show(layer: LayerInstance): void {
    this.current = layer;
    this.svg.style.display = 'block';
    this._syncSize();
  }

  hide(): void {
    this.current = null;
    this.svg.style.display = 'none';
  }

  update(layer: LayerInstance): void {
    if (this.current && this.current.uid === layer.uid) {
      this.current = layer;
      this._render();
    }
  }

  private _render(): void {
    if (!this.current) return;
    const cr = this.canvas.getBoundingClientRect();
    const w = cr.width;
    const h = cr.height;

    const cx = this.current.params[PARAM_CX];
    const cy = this.current.params[PARAM_CY];
    const rx = this.current.params[PARAM_RX];
    const ry = this.current.params[PARAM_RY];
    const falloff = this.current.params[PARAM_FALLOFF] ?? 0;

    const cx_px = cx * w;
    const cy_px = cy * h;
    const rx_px = rx * h;
    const ry_px = ry * h;

    this.ellipseEl.setAttribute('cx', String(cx_px));
    this.ellipseEl.setAttribute('cy', String(cy_px));
    this.ellipseEl.setAttribute('rx', String(rx_px));
    this.ellipseEl.setAttribute('ry', String(ry_px));

    const fx = rx_px * (1 + falloff * 0.5);
    const fy = ry_px * (1 + falloff * 0.5);
    this.falloffEl.setAttribute('cx', String(cx_px));
    this.falloffEl.setAttribute('cy', String(cy_px));
    this.falloffEl.setAttribute('rx', String(fx));
    this.falloffEl.setAttribute('ry', String(fy));

    this.centerEl.setAttribute('transform', `translate(${cx_px}, ${cy_px})`);
    this.hRxEl.setAttribute('cx', String(cx_px + rx_px));
    this.hRxEl.setAttribute('cy', String(cy_px));
    this.hRyEl.setAttribute('cx', String(cx_px));
    this.hRyEl.setAttribute('cy', String(cy_px + ry_px));
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
