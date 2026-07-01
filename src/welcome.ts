const KEY = 'shade:welcomed-v1';

export class Welcome {
  private root: HTMLDivElement;
  private open_ = false;

  constructor(parent: HTMLElement = document.body) {
    this.root = document.createElement('div');
    this.root.className = 'welcome';
    this.root.innerHTML = `
      <div class="welcome-frame">
        <div class="welcome-mark">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9"/>
            <path d="M12 4 L20 12 L12 20 L4 12 Z"/>
            <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>
          </svg>
          <span>Shade</span>
        </div>
        <h1 class="welcome-title">Learn shaders by composing them.</h1>
        <p class="welcome-lead">Every preset is a stack of small fragment shaders. Pull them apart, read the source, watch what each one does.</p>
        <ol class="welcome-steps">
          <li><span class="step-n">1</span><div><strong>Click any layer</strong> on the left — the Inspector opens to that layer's explanation, code, and controls.</div></li>
          <li><span class="step-n">2</span><div><strong>Drag a slider</strong> or scrub its label. Watch the canvas react in real time.</div></li>
          <li><span class="step-n">3</span><div><strong>Open the Inspector</strong> (right side) to see every layer's params, summary, and source. Press <kbd>I</kbd> to toggle.</div></li>
          <li><span class="step-n">4</span><div><strong>Press <kbd>⌘ K</kbd></strong> for presets and commands. <kbd>⌘ /</kbd> for shortcuts. <kbd>⌘ E</kbd> to export PNG.</div></li>
        </ol>
        <div class="welcome-actions">
          <button class="welcome-go" type="button">Continue</button>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.root.querySelector<HTMLButtonElement>('.welcome-go')?.addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (this.open_ && (e.key === 'Escape' || e.key === 'Enter')) {
        e.preventDefault();
        this.close();
      }
    });
  }

  shouldShow(): boolean {
    try { return !localStorage.getItem(KEY); } catch { return false; }
  }

  open() {
    if (this.open_) return;
    this.open_ = true;
    this.root.classList.add('show');
  }

  close() {
    if (!this.open_) return;
    this.open_ = false;
    this.root.classList.remove('show');
    try { localStorage.setItem(KEY, '1'); } catch {}
  }
}
