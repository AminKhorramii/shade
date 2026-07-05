interface Section { title: string; rows: Array<[string, string]> }

const SECTIONS: Section[] = [
  {
    title: 'Command',
    rows: [
      ['⌘ K', 'Open command palette'],
      ['⌘ /', 'Show this help sheet'],
      ['ESC', 'Close any sheet or popover'],
    ],
  },
  {
    title: 'File',
    rows: [
      ['⌘ S', 'Save shader to URL'],
      ['⌘ L', 'Copy share link'],
      ['⌘ E', 'Export canvas as PNG'],
    ],
  },
  {
    title: 'Edit',
    rows: [
      ['⌘ Z', 'Undo'],
      ['⌘ ⇧ Z', 'Redo'],
    ],
  },
  {
    title: 'Layers',
    rows: [
      ['Click card', 'Select / expand a layer'],
      ['Dbl-click name', 'Rename layer'],
      ['⌘ D', 'Duplicate selected layer'],
      ['Drag handle', 'Reorder layers'],
      ['Hover', 'Preview layer in canvas'],
    ],
  },
  {
    title: 'Numbers',
    rows: [
      ['⌥ drag label', 'Scrub a value'],
      ['↑ ↓ in field', 'Adjust by step'],
      ['⇧ ↑ ↓', 'Step × 10'],
      ['⌘ ↑ ↓', 'Step × 0.1'],
      ['Click swatch', 'Open color picker'],
    ],
  },
  {
    title: 'View & Audio',
    rows: [
      ['P', 'Pause time'],
      ['⌘ ⇧ Q', 'Toggle audio'],
      ['Hover canvas', 'Pixel inspector'],
    ],
  },
];

export class KeyboardHelp {
  private root: HTMLDivElement;
  private open_ = false;

  constructor(parent: HTMLElement = document.body) {
    this.root = document.createElement('div');
    this.root.className = 'help-sheet';
    this.root.innerHTML = `
      <div class="help-frame">
        <div class="help-head">
          <span class="help-title">Keyboard Shortcuts</span>
          <span class="help-marker">⌘ /</span>
        </div>
        <div class="help-cols">
          ${SECTIONS.map((s) => `
            <section class="help-section">
              <h4>${s.title}</h4>
              ${s.rows.map(([k, label]) => `
                <div class="help-row">
                  <span class="help-keys">${k.split(' ').map((c) => `<kbd>${c}</kbd>`).join('')}</span>
                  <span class="help-label">${label}</span>
                </div>`).join('')}
            </section>`).join('')}
        </div>
        <div class="help-foot">
          <span>Shade · web shader editor</span>
          <span class="grow"></span>
          <span>Press <kbd>ESC</kbd> to close</span>
        </div>
      </div>
    `;
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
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
  }
  toggle() { this.open_ ? this.close() : this.open(); }
  isOpen() { return this.open_; }
}
