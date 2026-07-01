// Sparse, ritual sound design. Lazy AudioContext per browser policy.
let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(v: boolean) { muted = v; }
export function isMuted() { return muted; }

function ac(): AudioContext {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  return ctx;
}

function tone(freq: number, dur: number, gain = 0.08, type: OscillatorType = 'sine', delay = 0) {
  if (muted) return;
  const a = ac();
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

// closing iron door — short low thud
export function thud() {
  if (muted) return;
  tone(58, 0.18, 0.12, 'sine');
  tone(34, 0.22, 0.08, 'triangle');
}

// descending tritone on fail: F#5 → C5
export function fail() {
  if (muted) return;
  tone(740, 0.14, 0.05, 'sine', 0);
  tone(523, 0.32, 0.06, 'sine', 0.08);
}

// soft acknowledgement on save — single struck-tin tick
export function tick() {
  if (muted) return;
  tone(2200, 0.05, 0.025, 'square');
}
