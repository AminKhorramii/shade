// Undo/redo stack. Structural mutations always get their own entries.
// Continuous parameter drags can opt into merging so rapid slider changes
// collapse into a single history entry.

export interface PushOptions {
  // Coalesce with the previous entry if it landed within `mergeWindowMs`.
  // Only slider drags should set this — structural edits must stay distinct.
  merge?: boolean;
  mergeWindowMs?: number;
}

export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private muted = false;
  private lastT = 0;
  private lastMergeable = false;
  private clone: (v: T) => T;
  private max: number;

  constructor(max: number, clone: (v: T) => T) {
    this.max = max;
    this.clone = clone;
  }

  reset(initial: T) {
    this.past = [this.clone(initial)];
    this.future = [];
    this.lastT = performance.now();
    this.lastMergeable = false;
  }

  push(state: T, opts: PushOptions = {}) {
    if (this.muted) return;
    const now = performance.now();
    const window = opts.mergeWindowMs ?? 140;
    const merge = !!opts.merge
      && this.lastMergeable
      && now - this.lastT < window
      && this.past.length > 0;
    this.lastT = now;
    this.lastMergeable = !!opts.merge;
    this.future = [];
    if (merge) {
      this.past[this.past.length - 1] = this.clone(state);
    } else {
      this.past.push(this.clone(state));
      if (this.past.length > this.max) this.past.shift();
    }
  }

  canUndo() { return this.past.length > 1; }
  canRedo() { return this.future.length > 0; }

  undo(): T | null {
    if (!this.canUndo()) return null;
    const cur = this.past.pop()!;
    this.future.push(cur);
    return this.clone(this.past[this.past.length - 1]);
  }

  redo(): T | null {
    if (!this.canRedo()) return null;
    const next = this.future.pop()!;
    this.past.push(next);
    return this.clone(next);
  }

  setMuted(v: boolean) { this.muted = v; }
}
