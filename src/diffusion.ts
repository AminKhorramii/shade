// Diffusion via transformers.js — two modes:
//   • Snapshot: text-to-image, regenerates every N seconds.
//   • Stream:   img2img on the live webcam, ~2-5fps in WebGPU on consumer GPUs.
// StreamDiffusion's published 50fps needs custom CUDA kernels; on WebGPU the realistic
// ceiling is single-digit fps. We run it continuously anyway and let the shader composite
// over the latest available frame.

import { pipeline, RawImage } from '@huggingface/transformers';

export const STYLE_W = 384;
export const STYLE_H = 384;

// Indexed by the style layer's "preset" param (rounded to int).
export const STYLE_PROMPTS = [
  'cyberpunk neon city at night, vivid signs, wet asphalt, cinematic',
  'studio ghibli anime landscape, soft pastel sky, floating clouds',
  'oil painting interior, warm lamplight, impressionist brushwork',
  'hand-drawn pencil sketch, white background, crosshatching, detailed',
  '8-bit pixel art scene, retro game, vibrant palette',
  'film noir interior, dramatic shadows, vintage 1940s, black and white',
  'mystical forest at dawn, fog, soft light beams, dreamy',
  'abstract liquid metal, chrome reflections, gradient backdrop, hyperreal',
] as const;

// Model: SD-Turbo (distilled Stable Diffusion 1.5). ~1.5GB instead of SDXL-Turbo's ~3.5GB,
// and roughly 2-3× faster inference because the UNet is half the params. Quality is lower
// for portrait detail but the speedup is the point — Aura's whole experience hinges on it.
// First-run download cached in IndexedDB.
const MODEL_ID = 'Xenova/sd-turbo';

export class DiffusionEngine {
  private generator: any = null;
  private busy = false;
  private outputCanvas: HTMLCanvasElement;
  private outputCtx: CanvasRenderingContext2D;
  ready = false;
  lastError: string | null = null;

  constructor() {
    this.outputCanvas = document.createElement('canvas');
    this.outputCanvas.width = STYLE_W;
    this.outputCanvas.height = STYLE_H;
    this.outputCtx = this.outputCanvas.getContext('2d', { willReadFrequently: true })!;
  }

  async init(onProgress?: (p: any) => void): Promise<boolean> {
    if (this.ready) return true;
    try {
      const opts: any = { device: 'webgpu', dtype: 'fp16' };
      if (onProgress) opts.progress_callback = onProgress;
      this.generator = await pipeline('text-to-image' as any, MODEL_ID, opts);
      this.ready = true;
      this.lastError = null;
      return true;
    } catch (e: any) {
      this.lastError = e?.message ?? String(e);
      console.warn('Diffusion init failed', e);
      return false;
    }
  }

  isBusy() { return this.busy; }

  async generate(
    promptIdx: number,
    seed: number,
    initImage?: HTMLCanvasElement,
    strength = 0.55,
  ): Promise<ImageData | null> {
    if (!this.ready || !this.generator || this.busy) return null;
    const prompt = STYLE_PROMPTS[Math.max(0, Math.min(STYLE_PROMPTS.length - 1, Math.round(promptIdx)))];
    this.busy = true;
    try {
      const args: any = {
        num_inference_steps: initImage ? Math.max(1, Math.round(2 / Math.max(0.2, strength))) : 2,
        guidance_scale: 0.0,
        width: STYLE_W,
        height: STYLE_H,
        seed: Math.floor(seed) | 0,
      };
      if (initImage) {
        // img2img mode — pass the live webcam frame as the latent seed.
        args.image = await RawImage.fromCanvas(initImage);
        args.strength = Math.max(0.1, Math.min(0.95, strength));
      }
      const result = await this.generator(prompt, args);
      const img: RawImage = Array.isArray(result) ? result[0] : result;
      const canvas: HTMLCanvasElement = img.toCanvas();
      this.outputCtx.clearRect(0, 0, STYLE_W, STYLE_H);
      this.outputCtx.drawImage(canvas, 0, 0, STYLE_W, STYLE_H);
      return this.outputCtx.getImageData(0, 0, STYLE_W, STYLE_H);
    } catch (e: any) {
      this.lastError = e?.message ?? String(e);
      console.warn('Diffusion generate error', e);
      return null;
    } finally {
      this.busy = false;
    }
  }

  dispose() {
    this.generator = null;
    this.ready = false;
  }
}
