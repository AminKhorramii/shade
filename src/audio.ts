// Audio reactivity via Web Audio API. Mic stream → FFT → bass/mid/high/level uniforms.
// Started on user gesture (browser autoplay policy).
export class AudioAnalyser {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private stream: MediaStream | null = null;
  ready = false;

  level = 0;
  bass = 0;
  mid = 0;
  high = 0;

  async start(): Promise<boolean> {
    if (this.ready) return true;
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.ctx = new AudioContext();
      const src = this.ctx.createMediaStreamSource(stream);
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      src.connect(analyser);
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.stream = stream;
      this.ready = true;
      return true;
    } catch (e) {
      console.warn('Audio init failed', e);
      return false;
    }
  }

  update() {
    if (!this.ready || !this.analyser || !this.freqData) return;
    this.analyser.getByteFrequencyData(this.freqData);
    // 128 bins from FFT. Split: bass 0–15 (sub→low-mid), mid 16–79, high 80–127.
    let bass = 0, mid = 0, high = 0;
    for (let i = 0; i < 16; i++) bass += this.freqData[i];
    for (let i = 16; i < 80; i++) mid += this.freqData[i];
    for (let i = 80; i < 128; i++) high += this.freqData[i];
    this.bass = bass / 16 / 255;
    this.mid  = mid  / 64 / 255;
    this.high = high / 48 / 255;
    this.level = Math.min(1, this.bass * 0.55 + this.mid * 0.3 + this.high * 0.15);
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.analyser = null;
    this.stream = null;
    this.freqData = null;
    this.ready = false;
    this.level = this.bass = this.mid = this.high = 0;
  }
}
