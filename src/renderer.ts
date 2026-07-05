import { LAYER_DEFS, LayerInstance, buildShader } from './layers';
import { makeDefaultImage } from './default-image';
import { AudioAnalyser } from './audio';
import type { FaceMeshTracker } from './face-mesh';
import type { DepthEstimator } from './depth';
import type { DiffusionEngine } from './diffusion';
import type { ParticleSystem } from './particles';

// Texture dims are hardcoded here so the (heavy) ML modules can be lazy-imported.
// Each module re-exports the same constants so they stay in sync.
const REGION_W = 256;
const REGION_H = 256;
const BODY_W = 256;
const BODY_H = 256;
const DEPTH_W = 256;
const DEPTH_H = 256;
const STYLE_W = 384;
const STYLE_H = 384;
const PARTICLES_W = 512;
const PARTICLES_H = 512;

export type Severity = 'error' | 'warning' | 'info';
export interface CompileError {
  layerUid: string;
  message: string;
  line?: number;
  col?: number;
}

type Events = {
  errors: CompileError[];
  fps: number;
  status: 'ready' | 'compiling' | 'live' | 'error';
  webcam: 'enabled' | 'denied' | 'disabled' | 'unsupported';
  video: 'file' | 'url' | 'screen' | 'denied' | 'cors' | 'failed' | 'unsupported';
  depth: 'loading' | 'ready' | 'failed' | 'disabled';
  audio: 'enabled' | 'denied' | 'disabled' | 'unsupported';
  diffusion: 'loading' | 'ready' | 'failed' | 'generating' | 'rendered' | 'disabled';
  depthProgress: { file: string; percent: number };
  diffusionProgress: { file: string; percent: number };
  depthBackend: 'webgpu' | 'wasm';
};
type Handler<K extends keyof Events> = (v: Events[K]) => void;

interface Pass {
  inst: LayerInstance;
  module: GPUShaderModule;
  pipeline: GPURenderPipeline;
  paramsBuf: GPUBuffer;
  paramsData: Float32Array;
}

interface Stage {
  uid: string;
  canvas: HTMLCanvasElement;
  context: GPUCanvasContext;
  width: number;
  height: number;
}

const THUMB_W = 192;
const THUMB_H = 120;
const THUMB_INTERVAL_MS = 110;

// Each row is a glyph family selected by face region (or row 0 by luminance only).
// Row 0: default luminance ramp  · Row 1: skin  · Row 2: eye sclera  · Row 3: eyebrow
// Row 4: nose                    · Row 5: mouth · Row 6: iris        · Row 7: reserved
const ASCII_RAMPS = [
  ' .:-=+*#%@8&BWM#',
  ' ..::--==++**##@',
  ' ..,oo000OOO@@@#',
  ' ..___---===----',
  ' ..||//||//||//#',
  ' ..__~~==--===##',
  ' ..**...@@@@####',
  ' ..++##**@@@@###',
];
const GLYPH_W = 16;
const GLYPH_H = 24;
const GLYPH_COUNT = 16;
const GLYPH_ROWS = ASCII_RAMPS.length;

function generateAsciiAtlas(device: GPUDevice): GPUTexture {
  const W = GLYPH_W * GLYPH_COUNT;
  const H = GLYPH_H * GLYPH_ROWS;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${GLYPH_H - 4}px "JetBrains Mono", "SF Mono", "Menlo", monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (let r = 0; r < GLYPH_ROWS; r++) {
    const ramp = ASCII_RAMPS[r];
    for (let i = 0; i < GLYPH_COUNT; i++) {
      const ch = ramp[i] ?? ' ';
      ctx.fillText(ch, i * GLYPH_W + GLYPH_W / 2, r * GLYPH_H + GLYPH_H / 2 + 1);
    }
  }
  const texture = device.createTexture({
    size: { width: W, height: H },
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const imgData = ctx.getImageData(0, 0, W, H);
  device.queue.writeTexture(
    { texture },
    imgData.data,
    { bytesPerRow: W * 4 },
    { width: W, height: H },
  );
  return texture;
}

export class Renderer {
  private canvas!: HTMLCanvasElement;
  private device!: GPUDevice;
  private ctx!: GPUCanvasContext;
  private format!: GPUTextureFormat;

  private uBuf!: GPUBuffer;
  // 12 floats: resolution(2), mouse(2), time, delta, frame, audio_level, audio_bass, audio_mid, audio_high, _pad
  private uData = new Float32Array(12);
  private sampler!: GPUSampler;
  private layout!: GPUBindGroupLayout;
  private pipelineLayout!: GPUPipelineLayout;
  private imageTex!: GPUTexture;
  private hasImage = false;
  private asciiTex!: GPUTexture;
  private webcamTex!: GPUTexture;
  private webcamW = 1;
  private webcamH = 1;
  private webcamVideo: HTMLVideoElement | null = null;
  private webcamStream: MediaStream | null = null;
  private webcamEnabled = false;
  // Active video source mode. 'webcam' = getUserMedia camera; 'file' | 'url' = HTMLVideoElement
  // playing local blob or remote URL; 'screen' = getDisplayMedia tab/window share.
  // All modes populate the same webcamTex + drive the same MediaPipe/depth/diffusion pipelines.
  private videoMode: 'off' | 'webcam' | 'file' | 'url' | 'screen' = 'off';
  private videoObjectUrl: string | null = null;
  private regionTex!: GPUTexture;
  private bodyTex!: GPUTexture;
  private faceMesh: FaceMeshTracker | null = null;
  private depthTex!: GPUTexture;
  private depthEstimator: DepthEstimator | null = null;
  private depthInflight = false;
  private depthLastUpload = 0;
  private audio = new AudioAnalyser();
  private styleTex!: GPUTexture;
  private diffusion: DiffusionEngine | null = null;
  private styleLastGen = 0;
  private styleParams = { promptIdx: 0, intervalSec: 10, seed: 1, streaming: false, strength: 0.55 };
  private styleEnabled = false;
  private streamCanvas!: HTMLCanvasElement;
  private streamCtx!: CanvasRenderingContext2D;
  private lastStreamSum = 0;
  private similarSkips = 0;
  private particles: ParticleSystem | null = null;
  private particlesTex!: GPUTexture;
  private particlesEnabled = false;

  // ping-pong intermediates for main pass
  private texA!: GPUTexture;
  private texB!: GPUTexture;
  private texW = 1;
  private texH = 1;

  // ping-pong thumbs
  private thumbA!: GPUTexture;
  private thumbB!: GPUTexture;

  // blit (sampler → canvas) for stage thumbnails
  private blitLayout!: GPUBindGroupLayout;
  private blitPipeline!: GPURenderPipeline;

  private passes: Pass[] = [];
  private stages = new Map<string, Stage>();
  private stack: LayerInstance[] = [];
  private previewUid: string | null = null;
  private paused = false;
  private pausedTime = 0;
  private inspectionBuf!: GPUBuffer;
  private pendingInspection: { x: number; y: number; cb: (rgb: [number, number, number]) => void } | null = null;
  private inspectionInFlight = false;

  private t0 = performance.now();
  private lastFrame = performance.now();
  private frame = 0;
  private mouse = { x: 0.5, y: 0.5 };

  private fpsAcc = 0;
  private fpsCount = 0;
  private fpsLast = performance.now();

  private lastThumb = 0;

  private listeners: Record<string, Set<(v: any) => void>> = {};
  on<K extends keyof Events>(k: K, h: Handler<K>) {
    (this.listeners[k] ??= new Set()).add(h as (v: any) => void);
    return () => this.listeners[k]?.delete(h as (v: any) => void);
  }
  private emit<K extends keyof Events>(k: K, v: Events[K]) {
    this.listeners[k]?.forEach((h) => h(v));
  }

  async init(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    if (!('gpu' in navigator)) throw new Error('WebGPU not available');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('No GPU adapter');
    this.device = await adapter.requestDevice();
    this.ctx = canvas.getContext('webgpu') as GPUCanvasContext;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({
      device: this.device,
      format: this.format,
      alphaMode: 'premultiplied',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    this.inspectionBuf = this.device.createBuffer({
      size: 256,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });

    this.uBuf = this.device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = this.device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });

    this.layout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 9, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 10, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 11, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    this.pipelineLayout = this.device.createPipelineLayout({ bindGroupLayouts: [this.layout] });

    // 1×1 white placeholder for image_tex — gets replaced by default portrait + user uploads
    this.imageTex = this.device.createTexture({
      size: { width: 1, height: 1 },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.writeTexture(
      { texture: this.imageTex },
      new Uint8Array([255, 255, 255, 255]),
      { bytesPerRow: 4 },
      { width: 1, height: 1 },
    );

    this.asciiTex = generateAsciiAtlas(this.device);

    // 1×1 black placeholder for webcam_tex — replaced when webcam enabled.
    this.webcamTex = this.device.createTexture({
      size: { width: 1, height: 1 },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture(
      { texture: this.webcamTex },
      new Uint8Array([0, 0, 0, 255]),
      { bytesPerRow: 4 },
      { width: 1, height: 1 },
    );

    // 256×256 face-region map. Background = 0; FaceMesh paints region IDs as gray values.
    this.regionTex = this.device.createTexture({
      size: { width: REGION_W, height: REGION_H },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture(
      { texture: this.regionTex },
      new Uint8Array(REGION_W * REGION_H * 4),
      { bytesPerRow: REGION_W * 4 },
      { width: REGION_W, height: REGION_H },
    );

    // 256×256 person/body silhouette mask from SelfieSegmenter. R = 1 if person, 0 if not.
    this.bodyTex = this.device.createTexture({
      size: { width: BODY_W, height: BODY_H },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture(
      { texture: this.bodyTex },
      new Uint8Array(BODY_W * BODY_H * 4),
      { bytesPerRow: BODY_W * 4 },
      { width: BODY_W, height: BODY_H },
    );

    // 256×256 depth map. Depth-Anything-V2 writes here; R channel holds normalized depth (0=far, 1=near).
    this.depthTex = this.device.createTexture({
      size: { width: DEPTH_W, height: DEPTH_H },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture(
      { texture: this.depthTex },
      new Uint8Array(DEPTH_W * DEPTH_H * 4),
      { bytesPerRow: DEPTH_W * 4 },
      { width: DEPTH_W, height: DEPTH_H },
    );

    // 512×512 diffusion-generated style frame. SDXL-Turbo snapshots write here.
    this.styleTex = this.device.createTexture({
      size: { width: STYLE_W, height: STYLE_H },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture(
      { texture: this.styleTex },
      new Uint8Array(STYLE_W * STYLE_H * 4),
      { bytesPerRow: STYLE_W * 4 },
      { width: STYLE_W, height: STYLE_H },
    );
    this.streamCanvas = document.createElement('canvas');
    this.streamCanvas.width = STYLE_W;
    this.streamCanvas.height = STYLE_H;
    this.streamCtx = this.streamCanvas.getContext('2d', { willReadFrequently: true })!;

    // 512² compute-shader particle target. Initialized empty until particles layer enables.
    this.particlesTex = this.device.createTexture({
      size: { width: PARTICLES_W, height: PARTICLES_H },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.writeTexture(
      { texture: this.particlesTex },
      new Uint8Array(PARTICLES_W * PARTICLES_H * 4),
      { bytesPerRow: PARTICLES_W * 4 },
      { width: PARTICLES_W, height: PARTICLES_H },
    );

    // Generate a procedural portrait so Photo / Photo Terminal presets render
    // something interesting out of the box. Replaced when the user drops their own.
    try {
      const placeholder = await makeDefaultImage();
      await this.setImage(placeholder);
      this.hasImage = false; // mark as default — not user-loaded
    } catch (e) {
      console.warn('default image generation failed', e);
    }

    this.blitLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    const blitPipelineLayout = this.device.createPipelineLayout({ bindGroupLayouts: [this.blitLayout] });
    const blitModule = this.blitModule();
    this.blitPipeline = this.device.createRenderPipeline({
      layout: blitPipelineLayout,
      vertex: { module: blitModule, entryPoint: 'vs_main' },
      fragment: { module: blitModule, entryPoint: 'fs_main', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
    });

    this.wireMouse();
    this.resize();
    let resizeRaf = 0;
    new ResizeObserver(() => {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; this.resize(); });
    }).observe(canvas.parentElement || canvas);
    this.allocThumbs();

    requestAnimationFrame(this.loop);
    this.emit('status', 'ready');
  }

  private wireMouse() {
    this.canvas.addEventListener('pointermove', (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) / r.width;
      this.mouse.y = 1 - (e.clientY - r.top) / r.height;
    });
  }

  private resize() {
    const parent = this.canvas.parentElement!;
    // Capped at 1.25× — half the pixel count of full Retina, 2× shader throughput,
    // visible quality loss is small thanks to ASCII / CRT compositing on top.
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    const w = Math.max(1, Math.floor(parent.clientWidth * dpr));
    const h = Math.max(1, Math.floor(parent.clientHeight * dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    if (w !== this.texW || h !== this.texH) {
      this.texW = w; this.texH = h;
      this.allocMainTextures();
    }
  }

  private allocMainTextures() {
    this.texA?.destroy();
    this.texB?.destroy();
    const desc: GPUTextureDescriptor = {
      size: { width: this.texW, height: this.texH },
      format: this.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    };
    this.texA = this.device.createTexture(desc);
    this.texB = this.device.createTexture(desc);
  }

  private allocThumbs() {
    this.thumbA?.destroy();
    this.thumbB?.destroy();
    const desc: GPUTextureDescriptor = {
      size: { width: THUMB_W, height: THUMB_H },
      format: this.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    };
    this.thumbA = this.device.createTexture(desc);
    this.thumbB = this.device.createTexture(desc);
  }

  async setStack(stack: LayerInstance[]): Promise<void> {
    this.stack = stack;
    this.emit('status', 'compiling');
    const errors: CompileError[] = [];
    const newPasses: Pass[] = [];
    for (const inst of stack) {
      const def = LAYER_DEFS[inst.defId];
      if (!def) continue;
      const code = buildShader(def);
      const module = this.device.createShaderModule({ code, label: `layer:${inst.defId}` });
      const info = await module.getCompilationInfo();
      for (const m of info.messages) {
        if (m.type === 'error') {
          errors.push({ layerUid: inst.uid, message: m.message, line: m.lineNum, col: m.linePos });
        }
      }
      if (info.messages.some((m) => m.type === 'error')) continue;

      const pipeline = this.device.createRenderPipeline({
        layout: this.pipelineLayout,
        vertex: { module, entryPoint: 'vs_main' },
        fragment: { module, entryPoint: 'fs_main', targets: [{ format: this.format }] },
        primitive: { topology: 'triangle-list' },
      });

      const paramsBuf = this.device.createBuffer({
        size: 64, // 16 f32
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      const paramsData = new Float32Array(16);
      inst.params.forEach((v, i) => (paramsData[i] = v));
      this.device.queue.writeBuffer(paramsBuf, 0, paramsData);

      newPasses.push({ inst, module, pipeline, paramsBuf, paramsData });
    }
    this.passes = newPasses;
    this.emit('errors', errors);
    this.emit('status', errors.length > 0 ? 'error' : 'live');
  }

  updateParam(uid: string, paramIdx: number, value: number) {
    const pass = this.passes.find((p) => p.inst.uid === uid);
    if (!pass) return;
    pass.inst.params[paramIdx] = value;
    pass.paramsData[paramIdx] = value;
    this.device.queue.writeBuffer(pass.paramsBuf, paramIdx * 4, pass.paramsData.buffer, paramIdx * 4, 4);
  }

  setEnabled(uid: string, enabled: boolean) {
    const inst = this.stack.find((l) => l.uid === uid);
    if (inst) inst.enabled = enabled;
  }

  setPreview(uid: string | null) { this.previewUid = uid; }

  requestPixelRead(x: number, y: number, cb: (rgb: [number, number, number]) => void) {
    if (this.inspectionInFlight) return;
    const px = Math.max(0, Math.min(this.texW - 1, Math.floor(x)));
    const py = Math.max(0, Math.min(this.texH - 1, Math.floor(y)));
    this.pendingInspection = { x: px, y: py, cb };
  }

  setPaused(p: boolean) {
    if (p === this.paused) return;
    this.paused = p;
    if (p) {
      this.pausedTime = (performance.now() - this.t0) / 1000;
    } else {
      this.t0 = performance.now() - this.pausedTime * 1000;
    }
  }
  isPaused() { return this.paused; }

  bindStage(uid: string, canvas: HTMLCanvasElement) {
    canvas.width = THUMB_W;
    canvas.height = THUMB_H;
    const context = canvas.getContext('webgpu') as GPUCanvasContext;
    context.configure({ device: this.device, format: this.format, alphaMode: 'premultiplied' });
    this.stages.set(uid, { uid, canvas, context, width: THUMB_W, height: THUMB_H });
  }

  unbindStage(uid: string) {
    this.stages.delete(uid);
  }

  clearStages() {
    this.stages.clear();
  }

  private _blitModule: GPUShaderModule | null = null;
  private blitModule(): GPUShaderModule {
    if (this._blitModule) return this._blitModule;
    const code = `@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4f {
  let x = f32(i32((vid << 1u) & 2u)) * 2.0 - 1.0;
  let y = f32(i32(vid & 2u)) * 2.0 - 1.0;
  return vec4f(x, y, 0.0, 1.0);
}
@fragment
fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(tex));
  let uv = pos.xy / vec2f(${THUMB_W}.0, ${THUMB_H}.0);
  return textureSample(tex, smp, uv);
}`;
    this._blitModule = this.device.createShaderModule({ code });
    return this._blitModule;
  }

  private uForRes(width: number, height: number, time: number, dt: number, frame: number): Float32Array {
    this.uData[0] = width;
    this.uData[1] = height;
    this.uData[2] = this.mouse.x;
    this.uData[3] = this.mouse.y;
    this.uData[4] = time;
    this.uData[5] = dt;
    this.uData[6] = frame;
    this.uData[7] = this.audio.level;
    this.uData[8] = this.audio.bass;
    this.uData[9] = this.audio.mid;
    this.uData[10] = this.audio.high;
    this.uData[11] = 0;
    return this.uData;
  }

  private loop = () => {
    const now = performance.now();
    const dt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    this.frame++;
    this.fpsAcc += dt; this.fpsCount++;
    if (now - this.fpsLast > 500) {
      this.emit('fps', this.fpsCount / this.fpsAcc);
      this.fpsAcc = 0; this.fpsCount = 0; this.fpsLast = now;
    }

    const t = this.paused ? this.pausedTime : (now - this.t0) / 1000;
    const tdt = this.paused ? 0 : dt;
    this.device.queue.writeBuffer(this.uBuf, 0, this.uForRes(this.texW, this.texH, t, tdt, this.frame));

    this.audio.update();
    this.uploadWebcamFrame();
    this.tickStyleFrame();
    this.dispatchParticles();
    this.renderMain();

    if (now - this.lastThumb > THUMB_INTERVAL_MS) {
      this.lastThumb = now;
      this.renderThumbnails(t, tdt);
    }

    requestAnimationFrame(this.loop);
  };

  private clearPass(enc: GPUCommandEncoder, view: GPUTextureView) {
    const p = enc.beginRenderPass({
      colorAttachments: [{
        view,
        clearValue: { r: 0.027, g: 0.024, b: 0.039, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    p.end();
  }

  private bindGroupFor(srcView: GPUTextureView, paramsBuf: GPUBuffer): GPUBindGroup {
    return this.device.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: { buffer: this.uBuf } },
        { binding: 1, resource: srcView },
        { binding: 2, resource: this.sampler },
        { binding: 3, resource: { buffer: paramsBuf } },
        { binding: 4, resource: this.imageTex.createView() },
        { binding: 5, resource: this.asciiTex.createView() },
        { binding: 6, resource: this.webcamTex.createView() },
        { binding: 7, resource: this.regionTex.createView() },
        { binding: 8, resource: this.depthTex.createView() },
        { binding: 9, resource: this.styleTex.createView() },
        { binding: 10, resource: this.bodyTex.createView() },
        { binding: 11, resource: (this.particles?.particleTex ?? this.particlesTex).createView() },
      ],
    });
  }

  isWebcamEnabled() { return this.webcamEnabled; }
  isVideoActive() { return this.videoMode !== 'off'; }
  getVideoMode() { return this.videoMode; }

  async enableWebcam(): Promise<boolean> {
    if (this.videoMode === 'webcam') return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.emit('webcam', 'unsupported');
      return false;
    }
    try {
      this._stopActiveSource();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      await this._waitForVideoReady(video);
      await video.play();
      await this._activateVideoElement(video, stream, 'webcam');
      this.emit('webcam', 'enabled');
      return true;
    } catch (e) {
      console.warn('webcam denied', e);
      this.emit('webcam', 'denied');
      return false;
    }
  }

  async enableVideoFile(file: File): Promise<boolean> {
    try {
      this._stopActiveSource();
      const url = URL.createObjectURL(file);
      this.videoObjectUrl = url;
      const video = document.createElement('video');
      video.src = url;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      await this._waitForVideoReady(video);
      await video.play();
      await this._activateVideoElement(video, null, 'file');
      this.emit('video', 'file');
      return true;
    } catch (e) {
      console.warn('video file load failed', e);
      this.emit('video', 'failed');
      return false;
    }
  }

  async enableVideoUrl(url: string): Promise<boolean> {
    try {
      this._stopActiveSource();
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.src = url;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      await this._waitForVideoReady(video);
      await video.play();
      await this._activateVideoElement(video, null, 'url');
      this.emit('video', 'url');
      return true;
    } catch (e) {
      console.warn('video URL load failed (likely CORS)', e);
      this.emit('video', 'cors');
      return false;
    }
  }

  async enableScreenCapture(): Promise<boolean> {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      this.emit('video', 'unsupported');
      return false;
    }
    try {
      this._stopActiveSource();
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      await this._waitForVideoReady(video);
      await video.play();
      // If the user stops sharing from the browser UI, tear down cleanly.
      stream.getVideoTracks()[0]?.addEventListener('ended', () => this.disableVideoSource());
      await this._activateVideoElement(video, stream, 'screen');
      this.emit('video', 'screen');
      return true;
    } catch (e) {
      console.warn('screen capture denied', e);
      this.emit('video', 'denied');
      return false;
    }
  }

  disableWebcam() { this.disableVideoSource(); }

  disableVideoSource() {
    if (this.videoMode === 'off') return;
    this._stopActiveSource();
    this.faceMesh?.dispose();
    this.faceMesh = null;

    const old = this.webcamTex;
    this.webcamTex = this.device.createTexture({
      size: { width: 1, height: 1 },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture(
      { texture: this.webcamTex },
      new Uint8Array([0, 0, 0, 255]),
      { bytesPerRow: 4 },
      { width: 1, height: 1 },
    );
    this.webcamW = 1;
    this.webcamH = 1;
    old.destroy();

    // Reset region + depth maps so leftover masks don't linger.
    this.device.queue.writeTexture(
      { texture: this.regionTex },
      new Uint8Array(REGION_W * REGION_H * 4),
      { bytesPerRow: REGION_W * 4 },
      { width: REGION_W, height: REGION_H },
    );
    this.device.queue.writeTexture(
      { texture: this.depthTex },
      new Uint8Array(DEPTH_W * DEPTH_H * 4),
      { bytesPerRow: DEPTH_W * 4 },
      { width: DEPTH_W, height: DEPTH_H },
    );

    this.emit('webcam', 'disabled');
    this.videoMode = 'off';
    this.webcamEnabled = false;
  }

  private _stopActiveSource() {
    this.webcamStream?.getTracks().forEach((t) => t.stop());
    this.webcamStream = null;
    if (this.videoObjectUrl) {
      URL.revokeObjectURL(this.videoObjectUrl);
      this.videoObjectUrl = null;
    }
    this.webcamVideo = null;
  }

  private _waitForVideoReady(video: HTMLVideoElement): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('video load timeout')), 15000);
      video.onloadedmetadata = () => { clearTimeout(timeout); resolve(); };
      video.onerror = () => { clearTimeout(timeout); reject(new Error('video error')); };
    });
  }

  private async _activateVideoElement(
    video: HTMLVideoElement,
    stream: MediaStream | null,
    mode: 'webcam' | 'file' | 'url' | 'screen',
  ) {
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const oldTex = this.webcamTex;
    this.webcamTex = this.device.createTexture({
      size: { width: w, height: h },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    oldTex.destroy();
    this.webcamW = w;
    this.webcamH = h;
    this.webcamVideo = video;
    this.webcamStream = stream;
    this.webcamEnabled = mode === 'webcam';
    this.videoMode = mode;

    // Lazy-init FaceMesh (works on any video element).
    if (!this.faceMesh) {
      const { FaceMeshTracker } = await import('./face-mesh');
      this.faceMesh = new FaceMeshTracker();
      this.faceMesh.init().catch(() => {});
    }
  }

  isDepthEnabled() { return this.depthEstimator !== null; }

  async enableDepth(): Promise<boolean> {
    if (this.depthEstimator) return true;
    const { DepthEstimator } = await import('./depth');
    this.depthEstimator = new DepthEstimator();
    this.emit('depth', 'loading');
    const ok = await this.depthEstimator.init((p) => {
      // transformers.js reports percent as 0–100.
      if (typeof p.progress === 'number' && p.file) {
        this.emit('depthProgress', { file: p.file, percent: p.progress });
      }
    });
    if (ok && this.depthEstimator.backend) {
      this.emit('depthBackend', this.depthEstimator.backend);
    }
    this.emit('depth', ok ? 'ready' : 'failed');
    return ok;
  }

  disableDepth() {
    if (!this.depthEstimator) return;
    this.depthEstimator.dispose();
    this.depthEstimator = null;
    this.device.queue.writeTexture(
      { texture: this.depthTex },
      new Uint8Array(DEPTH_W * DEPTH_H * 4),
      { bytesPerRow: DEPTH_W * 4 },
      { width: DEPTH_W, height: DEPTH_H },
    );
    this.emit('depth', 'disabled');
  }

  isParticlesEnabled() { return this.particlesEnabled; }

  async enableParticles(): Promise<boolean> {
    if (this.particlesEnabled) return true;
    const { ParticleSystem } = await import('./particles');
    this.particles = new ParticleSystem(this.device);
    this.particles.init();
    this.particlesEnabled = true;
    return true;
  }

  disableParticles() {
    if (!this.particlesEnabled) return;
    this.particles?.dispose();
    this.particles = null;
    this.particlesEnabled = false;
  }

  setParticleParams(tintR: number, tintG: number, tintB: number, size: number, audioDrive: number, attract: number) {
    this.particles?.setParams(tintR, tintG, tintB, size, audioDrive, attract);
  }

  isDiffusionEnabled() { return this.styleEnabled; }
  isDiffusionReady() { return this.diffusion?.ready ?? false; }

  async enableDiffusion(): Promise<boolean> {
    if (this.styleEnabled) return true;
    this.styleEnabled = true;
    this.emit('diffusion', 'loading');
    const { DiffusionEngine } = await import('./diffusion');
    this.diffusion = new DiffusionEngine();
    const ok = await this.diffusion.init((p: any) => {
      if (typeof p.progress === 'number' && p.file) {
        this.emit('diffusionProgress', { file: p.file, percent: p.progress });
      }
    });
    this.emit('diffusion', ok ? 'ready' : 'failed');
    return ok;
  }

  disableDiffusion() {
    if (!this.styleEnabled) return;
    this.diffusion?.dispose();
    this.diffusion = null;
    this.styleEnabled = false;
    this.styleLastGen = 0;
    this.device.queue.writeTexture(
      { texture: this.styleTex },
      new Uint8Array(STYLE_W * STYLE_H * 4),
      { bytesPerRow: STYLE_W * 4 },
      { width: STYLE_W, height: STYLE_H },
    );
    this.emit('diffusion', 'disabled');
  }

  // Called from main when style layer params change. Triggers an immediate regen on next tick.
  setStyleConfig(promptIdx: number, intervalSec: number, seed: number, streaming = false, strength = 0.55, forceRegen = false) {
    const promptChanged = Math.round(this.styleParams.promptIdx) !== Math.round(promptIdx);
    const seedChanged = Math.floor(this.styleParams.seed) !== Math.floor(seed);
    this.styleParams.promptIdx = promptIdx;
    this.styleParams.intervalSec = Math.max(2, intervalSec);
    this.styleParams.seed = seed;
    this.styleParams.streaming = streaming;
    this.styleParams.strength = strength;
    if (forceRegen || promptChanged || seedChanged) this.styleLastGen = 0;
  }

  private dispatchParticles() {
    if (!this.particles?.ready) return;
    const enc = this.device.createCommandEncoder({ label: 'particles' });
    this.particles.dispatch(enc, this.uBuf, this.bodyTex.createView(), this.sampler);
    this.device.queue.submit([enc.finish()]);
  }

  private tickStyleFrame() {
    if (!this.styleEnabled || !this.diffusion?.ready || this.diffusion.isBusy()) return;
    const now = performance.now();
    const streaming = this.styleParams.streaming;
    if (!streaming && now - this.styleLastGen < this.styleParams.intervalSec * 1000) return;

    // Stream mode: feed the latest mirrored webcam frame as init image.
    let initImg: HTMLCanvasElement | undefined;
    if (streaming && this.webcamVideo && this.webcamVideo.readyState >= 2) {
      const v = this.webcamVideo;
      this.streamCtx.save();
      this.streamCtx.translate(STYLE_W, 0);
      this.streamCtx.scale(-1, 1);
      // Cover-fit the video into the square canvas.
      const va = v.videoWidth / Math.max(1, v.videoHeight);
      let dw = STYLE_W, dh = STYLE_H, dx = 0, dy = 0;
      if (va >= 1) { dw = STYLE_H * va; dx = (STYLE_W - dw) / 2; }
      else         { dh = STYLE_W / va; dy = (STYLE_H - dh) / 2; }
      this.streamCtx.drawImage(v, dx, dy, dw, dh);
      this.streamCtx.restore();
      initImg = this.streamCanvas;

      // Stochastic similarity filter — skip inference if the frame barely changed.
      // Always regenerate every ~6 inferences regardless, so the seed-jitter still produces variety when still.
      const data = this.streamCtx.getImageData(0, 0, STYLE_W, STYLE_H).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 1024) sum += data[i] + data[i + 1] + data[i + 2];
      const diff = Math.abs(sum - this.lastStreamSum);
      this.lastStreamSum = sum;
      if (diff < 1500 && this.similarSkips < 6) {
        this.similarSkips++;
        return;
      }
      this.similarSkips = 0;
    }
    if (streaming && !initImg) return; // wait until webcam frame is available

    this.styleLastGen = now;
    this.emit('diffusion', 'generating');
    this.diffusion.generate(
      this.styleParams.promptIdx,
      streaming ? (this.styleParams.seed + Math.floor(now / 100)) : this.styleParams.seed,
      initImg,
      this.styleParams.strength,
    ).then((data) => {
      if (data) {
        this.device.queue.writeTexture(
          { texture: this.styleTex },
          data.data,
          { bytesPerRow: STYLE_W * 4 },
          { width: STYLE_W, height: STYLE_H },
        );
        this.emit('diffusion', 'rendered');
      } else {
        this.emit('diffusion', 'failed');
      }
    });
  }

  isAudioEnabled() { return this.audio.ready; }

  async enableAudio(): Promise<boolean> {
    if (this.audio.ready) return true;
    const ok = await this.audio.start();
    this.emit('audio', ok ? 'enabled' : 'denied');
    return ok;
  }

  disableAudio() {
    if (!this.audio.ready) return;
    this.audio.stop();
    this.emit('audio', 'disabled');
  }

  private uploadWebcamFrame() {
    if (!this.webcamEnabled || !this.webcamVideo) return;
    const v = this.webcamVideo;
    if (v.readyState < 2) return;
    try {
      this.device.queue.copyExternalImageToTexture(
        { source: v, flipY: false },
        { texture: this.webcamTex },
        { width: this.webcamW, height: this.webcamH },
      );
    } catch {
      // Frame not ready — skip this tick.
    }
    if (this.faceMesh?.ready) {
      const result = this.faceMesh.process(v);
      if (result) {
        // Each part is uploaded only when freshly computed (independent throttles).
        if (result.regions) {
          this.device.queue.writeTexture(
            { texture: this.regionTex },
            result.regions.data,
            { bytesPerRow: REGION_W * 4 },
            { width: REGION_W, height: REGION_H },
          );
        }
        if (result.body) {
          this.device.queue.writeTexture(
            { texture: this.bodyTex },
            result.body.data,
            { bytesPerRow: BODY_W * 4 },
            { width: BODY_W, height: BODY_H },
          );
        }
      }
    }
    // Depth estimation runs async; kick off when not in-flight and refresh tex when result lands.
    if (this.depthEstimator?.ready && !this.depthInflight) {
      const now = performance.now();
      if (now - this.depthLastUpload > 150) {
        this.depthInflight = true;
        this.depthEstimator.process(v).then((data) => {
          if (data) {
            this.device.queue.writeTexture(
              { texture: this.depthTex },
              data.data,
              { bytesPerRow: DEPTH_W * 4 },
              { width: DEPTH_W, height: DEPTH_H },
            );
            this.depthLastUpload = performance.now();
          }
          this.depthInflight = false;
        }).catch(() => { this.depthInflight = false; });
      }
    }
  }

  async setImage(bitmap: ImageBitmap) {
    const old = this.imageTex;
    this.imageTex = this.device.createTexture({
      size: { width: bitmap.width, height: bitmap.height },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.copyExternalImageToTexture(
      { source: bitmap },
      { texture: this.imageTex },
      { width: bitmap.width, height: bitmap.height },
    );
    this.hasImage = true;
    old.destroy();
  }

  clearImage() {
    const old = this.imageTex;
    this.imageTex = this.device.createTexture({
      size: { width: 1, height: 1 },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.writeTexture(
      { texture: this.imageTex },
      new Uint8Array([255, 255, 255, 255]),
      { bytesPerRow: 4 },
      { width: 1, height: 1 },
    );
    this.hasImage = false;
    old.destroy();
  }

  imageLoaded() { return this.hasImage; }

  private renderMain() {
    let enabledPasses: Pass[];
    if (this.previewUid) {
      const targetIdx = this.stack.findIndex((l) => l.uid === this.previewUid);
      if (targetIdx >= 0) {
        const allowed = new Set(
          this.stack
            .slice(0, targetIdx + 1)
            .filter((l) => l.enabled || l.uid === this.previewUid)
            .map((l) => l.uid)
        );
        enabledPasses = this.passes.filter((p) => allowed.has(p.inst.uid));
      } else {
        enabledPasses = this.passes.filter((p) => p.inst.enabled);
      }
    } else {
      enabledPasses = this.passes.filter((p) => p.inst.enabled);
    }
    const enc = this.device.createCommandEncoder();
    let srcTex = this.texA;
    let dstTex = this.texB;
    this.clearPass(enc, srcTex.createView());

    for (let i = 0; i < enabledPasses.length; i++) {
      const pass = enabledPasses[i];
      const isLast = i === enabledPasses.length - 1;
      const writeView = isLast ? this.ctx.getCurrentTexture().createView() : dstTex.createView();
      const bg = this.bindGroupFor(srcTex.createView(), pass.paramsBuf);
      const rp = enc.beginRenderPass({
        colorAttachments: [{
          view: writeView,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      rp.setPipeline(pass.pipeline);
      rp.setBindGroup(0, bg);
      rp.draw(3);
      rp.end();
      if (!isLast) {
        const tmp = srcTex; srcTex = dstTex; dstTex = tmp;
      }
    }

    const currentCanvasTex = enabledPasses.length === 0 ? this.ctx.getCurrentTexture() : null;
    if (enabledPasses.length === 0) {
      const p = enc.beginRenderPass({
        colorAttachments: [{
          view: currentCanvasTex!.createView(),
          clearValue: { r: 0.027, g: 0.024, b: 0.039, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      p.end();
    }

    let pendingCb: ((rgb: [number, number, number]) => void) | null = null;
    if (this.pendingInspection && !this.inspectionInFlight) {
      pendingCb = this.pendingInspection.cb;
      const tex = enabledPasses.length === 0 ? currentCanvasTex! : this.ctx.getCurrentTexture();
      enc.copyTextureToBuffer(
        { texture: tex, origin: { x: this.pendingInspection.x, y: this.pendingInspection.y } },
        { buffer: this.inspectionBuf, bytesPerRow: 256 },
        { width: 1, height: 1 },
      );
      this.pendingInspection = null;
      this.inspectionInFlight = true;
    }

    this.device.queue.submit([enc.finish()]);

    if (pendingCb) {
      this.inspectionBuf.mapAsync(GPUMapMode.READ).then(() => {
        const view = new Uint8Array(this.inspectionBuf.getMappedRange().slice(0, 4));
        this.inspectionBuf.unmap();
        const isBGRA = this.format === 'bgra8unorm';
        const r = view[isBGRA ? 2 : 0] / 255;
        const g = view[1] / 255;
        const b = view[isBGRA ? 0 : 2] / 255;
        this.inspectionInFlight = false;
        pendingCb!([r, g, b]);
      }).catch(() => { this.inspectionInFlight = false; });
    }
  }

  private renderThumbnails(t: number, dt: number) {
    const enc = this.device.createCommandEncoder();

    // Use a separate U write at thumb resolution for accurate uv math
    const uThumb = this.uForRes(THUMB_W, THUMB_H, t, dt, this.frame);
    this.device.queue.writeBuffer(this.uBuf, 0, uThumb);

    let srcTex = this.thumbA;
    let dstTex = this.thumbB;
    this.clearPass(enc, srcTex.createView());

    // Render every layer in stack order, write to dst, then blit dst into stage canvas, then swap.
    for (const inst of this.stack) {
      const pass = this.passes.find((p) => p.inst.uid === inst.uid);
      const stage = this.stages.get(inst.uid);
      if (!pass || !inst.enabled) {
        // Layer disabled — still update its stage with current src (pass-through)
        if (stage) this.blitTo(enc, srcTex.createView(), stage);
        continue;
      }
      const bg = this.bindGroupFor(srcTex.createView(), pass.paramsBuf);
      const rp = enc.beginRenderPass({
        colorAttachments: [{
          view: dstTex.createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      rp.setPipeline(pass.pipeline);
      rp.setBindGroup(0, bg);
      rp.draw(3);
      rp.end();

      if (stage) this.blitTo(enc, dstTex.createView(), stage);

      const tmp = srcTex; srcTex = dstTex; dstTex = tmp;
    }

    this.device.queue.submit([enc.finish()]);

    // Restore main U
    const uMain = this.uForRes(this.texW, this.texH, t, dt, this.frame);
    this.device.queue.writeBuffer(this.uBuf, 0, uMain);
  }

  private blitTo(enc: GPUCommandEncoder, srcView: GPUTextureView, stage: Stage) {
    const bg = this.device.createBindGroup({
      layout: this.blitLayout,
      entries: [
        { binding: 0, resource: srcView },
        { binding: 1, resource: this.sampler },
      ],
    });
    const rp = enc.beginRenderPass({
      colorAttachments: [{
        view: stage.context.getCurrentTexture().createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    rp.setPipeline(this.blitPipeline);
    rp.setBindGroup(0, bg);
    rp.draw(3);
    rp.end();
  }
}
