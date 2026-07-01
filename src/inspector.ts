export class PixelInspector {
  private el: HTMLDivElement;
  private visible = false;
  private lastRGB: [number, number, number] = [0, 0, 0];
  private lastX = 0;
  private lastY = 0;

  constructor(parent: HTMLElement = document.body) {
    this.el = document.createElement('div');
    this.el.className = 'inspector';
    parent.appendChild(this.el);
  }

  setPosition(clientX: number, clientY: number) {
    if (!this.visible) return;
    const W = this.el.offsetWidth || 160;
    const H = this.el.offsetHeight || 72;
    let left = clientX + 18;
    let top = clientY + 18;
    if (left + W > window.innerWidth - 12) left = clientX - W - 18;
    if (top + H > window.innerHeight - 12) top = clientY - H - 18;
    this.el.style.left = left + 'px';
    this.el.style.top = top + 'px';
  }

  show() {
    if (this.visible) return;
    this.visible = true;
    this.el.classList.add('show');
    this.paint();
  }

  hide() {
    this.visible = false;
    this.el.classList.remove('show');
  }

  update(x: number, y: number, rgb: [number, number, number]) {
    this.lastX = x;
    this.lastY = y;
    this.lastRGB = rgb;
    if (this.visible) this.paint();
  }

  private paint() {
    const hex = '#' + this.lastRGB.map((c) =>
      Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')
    ).join('').toUpperCase();
    const [r, g, b] = this.lastRGB.map((c) => Math.round(c * 255));
    this.el.innerHTML = `
      <div class="inspector-head">
        <span class="inspector-swatch" style="background:${hex}"></span>
        <span class="inspector-hex">${hex}</span>
      </div>
      <div class="inspector-rows">
        <div class="inspector-row"><span class="k">RGB</span><span>${r} · ${g} · ${b}</span></div>
        <div class="inspector-row"><span class="k">XY</span><span>${this.lastX} · ${this.lastY}</span></div>
      </div>
    `;
  }
}
