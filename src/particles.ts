// WebGPU compute-shader particle system.
// 4096 particles. Each frame:
//   1. Compute pass updates positions (attracted to body silhouette, energized by audio).
//   2. Render pass draws each particle as an additive Gaussian dot into a 512² texture.
// The main shader pipeline samples that texture via binding 11.
//
// This is genuinely rare for an art tool in 2026 — compute shaders for particle physics
// are barely used outside academic / engine contexts in browser.

export const PARTICLES_W = 512;
export const PARTICLES_H = 512;
const PARTICLE_COUNT = 4096;
const WORKGROUP_SIZE = 64;
const PARTICLE_BYTES = 16; // vec2 pos + vec2 vel = 4 × f32

export class ParticleSystem {
  private device: GPUDevice;
  private storageBuf!: GPUBuffer;
  private paramsBuf!: GPUBuffer;          // tint(rgb) + size + audio_drive
  private computeBindLayout!: GPUBindGroupLayout;
  private renderBindLayout!: GPUBindGroupLayout;
  private computePipeline!: GPUComputePipeline;
  private renderPipeline!: GPURenderPipeline;
  particleTex!: GPUTexture;
  ready = false;

  constructor(device: GPUDevice) {
    this.device = device;
  }

  init() {
    // ─── Particle storage ───
    const init = new Float32Array(PARTICLE_COUNT * 4);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      init[i * 4 + 0] = Math.random();
      init[i * 4 + 1] = Math.random();
      init[i * 4 + 2] = (Math.random() - 0.5) * 0.05;
      init[i * 4 + 3] = (Math.random() - 0.5) * 0.05;
    }
    this.storageBuf = this.device.createBuffer({
      size: PARTICLE_COUNT * PARTICLE_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(this.storageBuf, 0, init);

    // tint(rgb) + size + audio_drive + attract + _pad × 2 = 8 f32 = 32 bytes
    this.paramsBuf = this.device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.setParams(1.0, 0.8, 0.4, 0.006, 1.0, 0.6);

    // ─── Target texture ───
    this.particleTex = this.device.createTexture({
      size: { width: PARTICLES_W, height: PARTICLES_H },
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });

    // ─── Compute pipeline ───
    this.computeBindLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, sampler: {} },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      ],
    });
    const computeModule = this.device.createShaderModule({ code: COMPUTE_WGSL, label: 'particles.compute' });
    this.computePipeline = this.device.createComputePipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.computeBindLayout] }),
      compute: { module: computeModule, entryPoint: 'cs_main' },
    });

    // ─── Render pipeline (instanced quads, additive blending) ───
    this.renderBindLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      ],
    });
    const renderModule = this.device.createShaderModule({ code: RENDER_WGSL, label: 'particles.render' });
    this.renderPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.renderBindLayout] }),
      vertex: { module: renderModule, entryPoint: 'vs_main' },
      fragment: {
        module: renderModule,
        entryPoint: 'fs_main',
        targets: [{
          format: 'rgba8unorm',
          blend: {
            color: { srcFactor: 'src-alpha', dstFactor: 'one', operation: 'add' },
            alpha: { srcFactor: 'one',       dstFactor: 'one', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
    });

    this.ready = true;
  }

  setParams(tintR: number, tintG: number, tintB: number, size: number, audioDrive: number, attract: number) {
    if (!this.paramsBuf) return;
    const data = new Float32Array([tintR, tintG, tintB, size, audioDrive, attract, 0, 0]);
    this.device.queue.writeBuffer(this.paramsBuf, 0, data);
  }

  dispatch(
    encoder: GPUCommandEncoder,
    uBuf: GPUBuffer,
    bodyTexView: GPUTextureView,
    sampler: GPUSampler,
  ) {
    if (!this.ready) return;
    // Compute: update positions
    const computeBg = this.device.createBindGroup({
      layout: this.computeBindLayout,
      entries: [
        { binding: 0, resource: { buffer: uBuf } },
        { binding: 1, resource: bodyTexView },
        { binding: 2, resource: sampler },
        { binding: 3, resource: { buffer: this.storageBuf } },
        { binding: 4, resource: { buffer: this.paramsBuf } },
      ],
    });
    const cp = encoder.beginComputePass();
    cp.setPipeline(this.computePipeline);
    cp.setBindGroup(0, computeBg);
    cp.dispatchWorkgroups(Math.ceil(PARTICLE_COUNT / WORKGROUP_SIZE));
    cp.end();

    // Render: draw instanced glowing dots into particleTex
    const renderBg = this.device.createBindGroup({
      layout: this.renderBindLayout,
      entries: [
        { binding: 0, resource: { buffer: uBuf } },
        { binding: 1, resource: { buffer: this.storageBuf } },
        { binding: 2, resource: { buffer: this.paramsBuf } },
      ],
    });
    const rp = encoder.beginRenderPass({
      colorAttachments: [{
        view: this.particleTex.createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
    rp.setPipeline(this.renderPipeline);
    rp.setBindGroup(0, renderBg);
    rp.draw(6, PARTICLE_COUNT);
    rp.end();
  }

  dispose() {
    this.storageBuf?.destroy();
    this.particleTex?.destroy();
    this.ready = false;
  }
}

const COMPUTE_WGSL = `
struct Particle {
  pos: vec2f,
  vel: vec2f,
};
struct Uniforms {
  resolution: vec2f,
  mouse: vec2f,
  time: f32,
  delta: f32,
  frame: f32,
  audio_level: f32,
  audio_bass: f32,
  audio_mid: f32,
  audio_high: f32,
  _pad: f32,
};
struct ParticleParams {
  tint: vec3f,
  size: f32,
  audio_drive: f32,
  attract: f32,
  _pad1: f32,
  _pad2: f32,
};

@group(0) @binding(0) var<uniform> U: Uniforms;
@group(0) @binding(1) var body_tex: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(4) var<uniform> P: ParticleParams;

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

@compute @workgroup_size(${WORKGROUP_SIZE})
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= arrayLength(&particles)) { return; }
  var p = particles[i];
  let dt = clamp(U.delta, 0.001, 0.05);
  let rseed = vec2f(f32(i) * 0.013, U.time * 0.7);

  // 4-sample gradient of body mask. Center value tells us in/out, gradient points uphill.
  let here = textureSampleLevel(body_tex, smp, p.pos, 0.0).r;
  let s_px = textureSampleLevel(body_tex, smp, p.pos + vec2f(0.02, 0.0), 0.0).r;
  let s_mx = textureSampleLevel(body_tex, smp, p.pos - vec2f(0.02, 0.0), 0.0).r;
  let s_py = textureSampleLevel(body_tex, smp, p.pos + vec2f(0.0, 0.02), 0.0).r;
  let s_my = textureSampleLevel(body_tex, smp, p.pos - vec2f(0.0, 0.02), 0.0).r;
  let grad = vec2f((s_px - s_mx) * 0.5, (s_py - s_my) * 0.5);

  // Hard reset for particles lost in pure void (no body and no gradient — drifters).
  // Respawn somewhere body is likely (central region of canvas).
  if (here < 0.04 && length(grad) < 0.008) {
    p.pos = vec2f(0.25 + hash(rseed + vec2f(13.0)) * 0.5,
                  0.20 + hash(rseed + vec2f(29.0)) * 0.6);
    p.vel = vec2f(0.0);
    particles[i] = p;
    return;
  }

  // Converge on the edge (body mask ≈ 0.5). Inside particles push out, outside push in.
  // dist_from_edge: positive when inside, negative when outside.
  let dist_from_edge = here - 0.5;
  let edge_force = grad * (-dist_from_edge) * 90.0 * P.attract;

  // Small drift so particles aren't perfectly static at the edge.
  let noise = vec2f(hash(rseed) - 0.5, hash(rseed + vec2f(7.0)) - 0.5);
  let energy = 1.0 + U.audio_bass * P.audio_drive * 2.0 + U.audio_level * 0.3;

  // Force integration with damping.
  p.vel = p.vel * 0.90 + (edge_force + noise * 0.05) * dt * energy;
  let speed = length(p.vel);
  if (speed > 0.55) { p.vel = p.vel * (0.55 / speed); }

  p.pos = p.pos + p.vel * dt;

  // Off-canvas → respawn near centre.
  if (p.pos.x < -0.02 || p.pos.x > 1.02 || p.pos.y < -0.02 || p.pos.y > 1.02) {
    p.pos = vec2f(0.25 + hash(rseed + vec2f(53.0)) * 0.5,
                  0.20 + hash(rseed + vec2f(91.0)) * 0.6);
    p.vel = vec2f(0.0);
  }

  particles[i] = p;
}
`;

const RENDER_WGSL = `
struct Particle {
  pos: vec2f,
  vel: vec2f,
};
struct Uniforms {
  resolution: vec2f,
  mouse: vec2f,
  time: f32,
  delta: f32,
  frame: f32,
  audio_level: f32,
  audio_bass: f32,
  audio_mid: f32,
  audio_high: f32,
  _pad: f32,
};
struct ParticleParams {
  tint: vec3f,
  size: f32,
  audio_drive: f32,
  attract: f32,
  _pad1: f32,
  _pad2: f32,
};

@group(0) @binding(0) var<uniform> U: Uniforms;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;
@group(0) @binding(2) var<uniform> P: ParticleParams;

struct VSOut {
  @builtin(position) pos: vec4f,
  @location(0) quv: vec2f,
  @location(1) energy: f32,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32, @builtin(instance_index) iid: u32) -> VSOut {
  let particle = particles[iid];

  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f( 1.0, -1.0), vec2f(-1.0,  1.0),
    vec2f( 1.0, -1.0), vec2f( 1.0,  1.0), vec2f(-1.0,  1.0),
  );
  let qp = quad[vid];

  let speed = length(particle.vel);
  let r = P.size * (1.0 + speed * 8.0 + U.audio_high * 0.6);
  let world = particle.pos + qp * r;
  let ndc = world * 2.0 - 1.0;
  // Flip Y so y=0 is top (matches our UV convention)
  let ndc_flipped = vec2f(ndc.x, -ndc.y);

  var out: VSOut;
  out.pos = vec4f(ndc_flipped, 0.0, 1.0);
  out.quv = qp;
  out.energy = clamp(speed * 4.0 + U.audio_bass * P.audio_drive, 0.0, 2.5);
  return out;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4f {
  let d = length(in.quv);
  let alpha = exp(-d * d * 4.0);            // Gaussian falloff
  let glow_tint = P.tint * (0.55 + in.energy * 0.6);
  return vec4f(glow_tint * alpha, alpha);
}
`;
