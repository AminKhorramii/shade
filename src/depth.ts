import { pipeline, RawImage } from '@huggingface/transformers';

export const DEPTH_W = 256;
export const DEPTH_H = 256;

const MODEL_ID = 'onnx-community/depth-anything-v2-small';

export type ModelBackend = 'webgpu' | 'wasm';
export interface ModelProgress {
  status: string;      // 'downloading' | 'ready' | 'progress' | 'done' | 'initiate'
  file?: string;
  loaded?: number;     // bytes
  total?: number;      // bytes
  progress?: number;   // 0–100 (transformers.js reports as percent)
}
export type ProgressCallback = (p: ModelProgress) => void;

// Depth-Anything-V2-Small. ~80MB. First-load caches via IndexedDB.
// Runs on WebGPU at ~5–10fps on consumer GPUs; falls back to WASM if needed.
export class DepthEstimator {
  private estimator: any = null;
  private inputCanvas: HTMLCanvasElement;
  private inputCtx: CanvasRenderingContext2D;
  private outputCanvas: HTMLCanvasElement;
  private outputCtx: CanvasRenderingContext2D;
  private lastTime = 0;
  private busy = false;
  ready = false;
  backend: ModelBackend | null = null;

  constructor() {
    this.inputCanvas = document.createElement('canvas');
    this.inputCanvas.width = DEPTH_W;
    this.inputCanvas.height = DEPTH_H;
    this.inputCtx = this.inputCanvas.getContext('2d', { willReadFrequently: true })!;
    this.outputCanvas = document.createElement('canvas');
    this.outputCanvas.width = DEPTH_W;
    this.outputCanvas.height = DEPTH_H;
    this.outputCtx = this.outputCanvas.getContext('2d', { willReadFrequently: true })!;
  }

  async init(onProgress?: ProgressCallback): Promise<boolean> {
    if (this.ready) return true;
    const cb = onProgress ? (p: any) => onProgress(p as ModelProgress) : undefined;
    try {
      this.estimator = await pipeline('depth-estimation', MODEL_ID,
        cb ? { device: 'webgpu', dtype: 'fp16', progress_callback: cb } as any
           : { device: 'webgpu', dtype: 'fp16' });
      this.backend = 'webgpu';
      this.ready = true;
      return true;
    } catch (e) {
      console.warn('Depth WebGPU init failed, trying WASM', e);
      try {
        this.estimator = await pipeline('depth-estimation', MODEL_ID,
          cb ? { progress_callback: cb } as any : undefined);
        this.backend = 'wasm';
        this.ready = true;
        return true;
      } catch (e2) {
        console.warn('Depth init failed entirely', e2);
        return false;
      }
    }
  }

  async process(video: HTMLVideoElement): Promise<ImageData | null> {
    if (!this.ready || !this.estimator || this.busy) return null;
    if (video.readyState < 2) return null;
    const now = performance.now();
    if (now - this.lastTime < 320) return null; // ~3fps cap — frees GPU for diffusion
    this.lastTime = now;
    this.busy = true;
    try {
      // Draw mirrored video so depth map aligns with mirrored webcam display.
      this.inputCtx.save();
      this.inputCtx.translate(DEPTH_W, 0);
      this.inputCtx.scale(-1, 1);
      this.inputCtx.drawImage(video, 0, 0, DEPTH_W, DEPTH_H);
      this.inputCtx.restore();

      const raw = new RawImage(
        new Uint8Array(this.inputCtx.getImageData(0, 0, DEPTH_W, DEPTH_H).data.buffer),
        DEPTH_W, DEPTH_H, 4,
      );

      const result = await this.estimator(raw);
      const depthCanvas: HTMLCanvasElement = result.depth.toCanvas();
      this.outputCtx.drawImage(depthCanvas, 0, 0, DEPTH_W, DEPTH_H);
      return this.outputCtx.getImageData(0, 0, DEPTH_W, DEPTH_H);
    } catch (e) {
      console.warn('Depth inference error', e);
      return null;
    } finally {
      this.busy = false;
    }
  }

  dispose() {
    this.estimator = null;
    this.ready = false;
  }
}
