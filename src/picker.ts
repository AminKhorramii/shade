const PRESETS = [
  '#ffffff', '#0099ff', '#34d399', '#ec6f6f',
  '#f5b86e', '#a060e0', '#0a0a0c', '#5c5c5c',
];

export interface RGB { r: number; g: number; b: number }
interface HSV { h: number; s: number; v: number }

function rgbToHsv({ r, g, b }: RGB): HSV {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const v = max;
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, v };
}

function hsvToRgb({ h, s, v }: HSV): RGB {
  const c = v * s;
  const hp = (h / 60) % 6;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const m = v - c;
  return { r: r + m, g: g + m, b: b + m };
}

function rgbToHex({ r, g, b }: RGB): string {
  const c = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}

function hexToRgb(hex: string): RGB | null {
  const m = hex.replace(/^#/, '').match(/^([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: ((n >> 16) & 0xff) / 255, g: ((n >> 8) & 0xff) / 255, b: (n & 0xff) / 255 };
}

export interface PickerOpts {
  anchor: HTMLElement;
  initial: RGB;
  onChange: (rgb: RGB) => void;
}

let openInstance: ColorPicker | null = null;

export class ColorPicker {
  private root: HTMLDivElement;
  private opts: PickerOpts;
  private hsv: HSV;
  private alive = true;

  private svEl!: HTMLDivElement;
  private svHandle!: HTMLDivElement;
  private hueEl!: HTMLInputElement;
  private hexEl!: HTMLInputElement;
  private swatchEl!: HTMLDivElement;

  constructor(opts: PickerOpts) {
    if (openInstance) openInstance.close();
    openInstance = this;
    this.opts = opts;
    this.hsv = rgbToHsv(opts.initial);

    this.root = document.createElement('div');
    this.root.className = 'picker';
    document.body.appendChild(this.root);

    this.render();
    this.position();
    requestAnimationFrame(() => this.root.classList.add('show'));

    document.addEventListener('pointerdown', this.onOutside, true);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('scroll', this.onResize, true);
  }

  private onOutside = (e: PointerEvent) => {
    if (!this.alive) return;
    if (this.root.contains(e.target as Node)) return;
    if (this.opts.anchor.contains(e.target as Node)) return;
    this.close();
  };
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); this.close(); }
  };
  private onResize = () => this.position();

  private position() {
    const a = this.opts.anchor.getBoundingClientRect();
    const W = 256;
    const H = this.root.offsetHeight || 340;
    let left = a.right + 10;
    let top = a.top - 6;
    if (left + W > window.innerWidth - 12) left = a.left - W - 10;
    if (top + H > window.innerHeight - 12) top = window.innerHeight - 12 - H;
    if (top < 12) top = 12;
    this.root.style.left = left + 'px';
    this.root.style.top = top + 'px';
  }

  private fire() {
    this.opts.onChange(hsvToRgb(this.hsv));
  }

  private render() {
    const rgb = hsvToRgb(this.hsv);
    const hex = rgbToHex(rgb).toUpperCase();
    this.root.innerHTML = `
      <div class="picker-card">
        <div class="picker-sv" style="--hue:${this.hsv.h.toFixed(1)}">
          <div class="picker-sv-handle"></div>
        </div>
        <div class="picker-hue-wrap">
          <input class="picker-hue" type="range" min="0" max="360" step="0.5" value="${this.hsv.h.toFixed(1)}">
        </div>
        <div class="picker-readout">
          <div class="picker-swatch-lg" style="background:${hex}"></div>
          <div class="picker-hex-wrap">
            <span class="picker-hash">#</span>
            <input class="picker-hex" type="text" value="${hex.slice(1)}" maxlength="6" spellcheck="false" autocomplete="off">
          </div>
        </div>
        <div class="picker-presets">
          ${PRESETS.map((p) => `<button class="picker-preset" data-hex="${p}" style="background:${p}" title="${p.toUpperCase()}"></button>`).join('')}
        </div>
      </div>`;

    this.svEl = this.root.querySelector('.picker-sv') as HTMLDivElement;
    this.svHandle = this.root.querySelector('.picker-sv-handle') as HTMLDivElement;
    this.hueEl = this.root.querySelector('.picker-hue') as HTMLInputElement;
    this.hexEl = this.root.querySelector('.picker-hex') as HTMLInputElement;
    this.swatchEl = this.root.querySelector('.picker-swatch-lg') as HTMLDivElement;

    this.updateHandle();
    this.wire();
  }

  private updateHandle() {
    const rect = this.svEl.getBoundingClientRect();
    const W = rect.width || 232;
    const H = rect.height || 156;
    this.svHandle.style.left = (this.hsv.s * W) + 'px';
    this.svHandle.style.top = ((1 - this.hsv.v) * H) + 'px';
    this.svHandle.style.background = rgbToHex(hsvToRgb(this.hsv));
  }

  private refreshSwatchHex() {
    const hex = rgbToHex(hsvToRgb(this.hsv)).toUpperCase();
    this.swatchEl.style.background = hex;
    this.hexEl.value = hex.slice(1);
    this.svEl.style.setProperty('--hue', this.hsv.h.toFixed(1));
    this.updateHandle();
  }

  private wire() {
    // S/V square — pointer drag
    let dragging = false;
    const handleSV = (clientX: number, clientY: number) => {
      const rect = this.svEl.getBoundingClientRect();
      const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
      this.hsv.s = s;
      this.hsv.v = v;
      this.refreshSwatchHex();
      this.fire();
    };
    this.svEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      this.svEl.setPointerCapture(e.pointerId);
      handleSV(e.clientX, e.clientY);
    });
    this.svEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      handleSV(e.clientX, e.clientY);
    });
    const stop = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try { this.svEl.releasePointerCapture(e.pointerId); } catch {}
    };
    this.svEl.addEventListener('pointerup', stop);
    this.svEl.addEventListener('pointercancel', stop);

    // Hue slider
    this.hueEl.addEventListener('input', () => {
      this.hsv.h = parseFloat(this.hueEl.value);
      this.refreshSwatchHex();
      this.fire();
    });

    // Hex input
    this.hexEl.addEventListener('input', () => {
      const v = this.hexEl.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
      if (v.length === 6) {
        const rgb = hexToRgb('#' + v);
        if (rgb) {
          this.hsv = rgbToHsv(rgb);
          this.hueEl.value = String(this.hsv.h.toFixed(1));
          this.svEl.style.setProperty('--hue', this.hsv.h.toFixed(1));
          this.swatchEl.style.background = '#' + v.toUpperCase();
          this.updateHandle();
          this.fire();
        }
      }
    });
    this.hexEl.addEventListener('focus', () => this.hexEl.select());

    // Presets
    this.root.querySelectorAll<HTMLButtonElement>('.picker-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rgb = hexToRgb(btn.dataset.hex!);
        if (!rgb) return;
        this.hsv = rgbToHsv(rgb);
        this.hueEl.value = String(this.hsv.h.toFixed(1));
        this.refreshSwatchHex();
        this.fire();
      });
    });
  }

  close() {
    if (!this.alive) return;
    this.alive = false;
    if (openInstance === this) openInstance = null;
    this.root.classList.remove('show');
    document.removeEventListener('pointerdown', this.onOutside, true);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onResize, true);
    setTimeout(() => this.root.remove(), 200);
  }
}
