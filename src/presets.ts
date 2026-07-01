import { LayerInstance, nextUid } from './layers';

export type PresetCategory = 'MESH' | 'GLASS' | 'WARM' | 'TEXTURE' | 'RETRO';

export interface Preset {
  id: string;
  name: string;
  tagline: string;
  category: PresetCategory;
  swatches: string[];
  layers: Array<{ defId: string; params: number[] }>;
  useFor?: string;
  tags?: string[];
  featured?: boolean;
}

export const PRESETS: Preset[] = [
  // ── PHOTO (starter) ──
  {
    id: 'photo',
    name: 'Photo',
    tagline: 'Drop an image. Add layers above to transform it.',
    category: 'TEXTURE',
    swatches: ['#888888', '#bbbbbb', '#444444', '#222222'],
    layers: [
      { defId: 'image',    params: [1.0, 1.0, 1.0] },
      { defId: 'vignette', params: [0.20, 1.6] },
    ],
    useFor: 'Photo manipulation, portrait treatment, image-based art',
    tags: ['image', 'photo', 'starter'],
  },
  {
    id: 'cartoon',
    name: 'Cartoon',
    tagline: 'Drop a photo. Flat cartoon shading, soft warm bloom, painterly grain.',
    category: 'TEXTURE',
    swatches: ['#f4d8a8', '#3a2a1c', '#e8b870', '#1a1410'],
    layers: [
      { defId: 'image',    params: [1.0, 1.10, 1.20] },
      { defId: 'blur',     params: [0.0018, 1.0] },
      { defId: 'dither',   params: [0.04, 1.0, 6] },
      { defId: 'bloom',    params: [0.68, 0.55, 0.028, 0.22, 1.0, 0.97, 0.86, 1.10] },
      { defId: 'grain',    params: [0.025, 1.0] },
      { defId: 'vignette', params: [0.22, 1.7] },
    ],
    useFor: 'Cartoonify portraits, animals, products, holiday photos. Reads as illustration without being one.',
    tags: ['image', 'photo', 'cartoon', 'posterize', 'cel-shade', 'illustration'],
    featured: true,
  },
  {
    id: 'mosaic',
    name: 'Mosaic',
    tagline: 'Drop a photo. Becomes a fine pixel mosaic with warm bloom. Hero-ready.',
    category: 'TEXTURE',
    swatches: ['#1a4ec8', '#f4d8a8', '#0a0a0c', '#ffeec8'],
    layers: [
      { defId: 'image',    params: [1.0, 1.05, 1.05] },
      { defId: 'pixelate', params: [4] },
      { defId: 'dither',   params: [0.10, 1.0, 0.0] },
      { defId: 'bloom',    params: [0.62, 0.85, 0.022, 0.20, 1.0, 0.95, 0.78, 1.05] },
      { defId: 'grain',    params: [0.04, 1.0] },
      { defId: 'vignette', params: [0.32, 1.8] },
    ],
    useFor: 'Website heroes, editorial covers, landing pages, art-direction posts. Looks great on saturated subjects (architecture, portraits, products).',
    tags: ['image', 'photo', 'hero', 'mosaic', 'pixel', 'editorial'],
    featured: true,
  },

  // ── RETRO / SHADER + ML ──
  {
    id: 'aura-lite-video',
    name: 'Aura Lite · Video',
    tagline: 'Aura Lite treatment on a video file, URL, or shared browser tab. Restyle any video with FaceMesh + body mask + ASCII + particles.',
    category: 'RETRO',
    swatches: ['#7ad4ff', '#1a3328', '#0a0a0c', '#ffe5b0'],
    layers: [
      { defId: 'plasma',    params: [3.0, 0.35, 0.0, 2.1, 4.2] },
      { defId: 'video',     params: [1.0, 0.0, 1.05, 1.0] },
      { defId: 'aura',      params: [10, 0.45, 0.10, 0.85, 1.0, 0.85, 0.55, 1.0, 0.7, 1.0, 0] },
      { defId: 'particles', params: [1.0, 0.85, 0.55, 0.005, 0.8, 1.0, 1.0, 0.85] },
      { defId: 'crt',       params: [0.28, 0.30, 0.35, 0.06, 1.6] },
      { defId: 'power_on',  params: [8.0, 0.5, 1.0, 0.02, 1.0] },
      { defId: 'grain',     params: [0.035, 1.0] },
    ],
    useFor: 'Restyle YouTube clips (via screen capture), local MP4 files, or CORS-permissive video URLs. Same pipeline as Aura Lite, video-source instead of webcam.',
    tags: ['aura', 'video', 'youtube', 'screen-capture', 'face', 'body', 'compute', 'particles'],
    featured: true,
  },
  {
    id: 'aura-lite',
    name: 'Aura Lite',
    tagline: 'Face + body + audio + GPU-compute particles haloing your silhouette. Plasma backdrop. 60fps.',
    category: 'RETRO',
    swatches: ['#ff9e3c', '#1a3328', '#0a0a0c', '#ffe5b0'],
    layers: [
      { defId: 'plasma',    params: [3.0, 0.35, 0.0, 2.1, 4.2] },
      { defId: 'webcam',    params: [1.0, 1.0, 1.05, 1.0] },
      { defId: 'aura',      params: [10, 0.45, 0.10, 0.85, 1.0, 0.85, 0.55, 1.0, 0.7, 1.0, 0] },
      { defId: 'particles', params: [1.0, 0.85, 0.55, 0.005, 0.8, 1.0, 1.0, 0.85] },
      { defId: 'crt',       params: [0.28, 0.30, 0.35, 0.06, 1.6] },
      { defId: 'power_on',  params: [8.0, 0.5, 1.0, 0.02, 1.0] },
      { defId: 'grain',     params: [0.035, 1.0] },
    ],
    useFor: 'The flagship lite preset. FaceMesh ASCII + SelfieSegmenter body mask + GPU-compute particle halo + audio + plasma. 60fps, no diffusion tax.',
    tags: ['aura', 'lite', 'fast', 'face', 'body', 'audio', 'compute', 'particles'],
    featured: true,
  },
  {
    id: 'aura',
    name: 'Aura',
    tagline: 'You as ASCII, against an AI-painted world that refreshes every 10s, edges glowing with your voice.',
    category: 'RETRO',
    swatches: ['#ff9e3c', '#7ad4ff', '#0a0a0c', '#ffe5b0'],
    layers: [
      { defId: 'webcam',     params: [1.0, 1.0, 1.05, 1.0] },
      { defId: 'style',      params: [1, 10, 1, 0.85, 1.05, 1.0, 0, 0.5] },
      { defId: 'aura',       params: [10, 0.45, 0.10, 0.85, 1.0, 0.85, 0.55, 1.0, 0.7, 1.0, 1] },
      { defId: 'crt',        params: [0.28, 0.30, 0.35, 0.06, 1.6] },
      { defId: 'power_on',   params: [8.0, 0.5, 1.0, 0.02, 1.0] },
      { defId: 'grain',      params: [0.035, 1.0] },
    ],
    useFor: 'The single-button "what is THIS" demo. Open, click, wait 30s for SDXL to warm up, look at the camera, react.',
    tags: ['aura', 'flagship', 'multimodal', 'diffusion', 'depth', 'face', 'audio', 'sota', '2026'],
    featured: true,
  },
  {
    id: 'swarm',
    name: 'Swarm',
    tagline: 'You as a glowing outline of 4096 GPU-compute particles attracted to your silhouette. Sing — they wake up.',
    category: 'RETRO',
    swatches: ['#ffc873', '#0a0a0c', '#ff9333', '#1a1410'],
    layers: [
      { defId: 'solid',     params: [0.0, 0.0, 0.0] },
      { defId: 'webcam',    params: [0.0, 1.0, 1.0, 1.0] },
      { defId: 'particles', params: [1.0, 0.78, 0.35, 0.006, 1.0, 1.2, 1.6, 1.0] },
      { defId: 'crt',       params: [0.25, 0.30, 0.35, 0.06, 1.6] },
      { defId: 'grain',     params: [0.035, 1.0] },
    ],
    useFor: 'Pure compute-shader showcase. Black canvas + your outline in fireflies. Audio reactive.',
    tags: ['compute', 'particles', 'webgpu', 'body', 'audio'],
    featured: true,
  },
  {
    id: 'terminal',
    name: 'Terminal',
    tagline: 'Plasma sampled into real ASCII. Powers on every 5s.',
    category: 'RETRO',
    swatches: ['#00ff9c', '#001a14', '#80ffd0', '#00a060'],
    layers: [
      { defId: 'solid',     params: [0.0, 0.022, 0.018] },
      { defId: 'plasma',    params: [3.2, 0.55, 0.0, 2.1, 4.2] },
      { defId: 'ascii',     params: [10, 1.7, 0.0, 1.0, 0.612, 1.0, 0.0, 1.0, 0.0, 1.0] },
      { defId: 'crt',       params: [0.45, 0.50, 0.55, 0.10, 1.6] },
      { defId: 'power_on',  params: [5.0, 0.45, 1.6, 0.018, 1.0] },
      { defId: 'grain',     params: [0.06, 1.0] },
    ],
    useFor: 'Devtool heroes, terminal apps, cyber editorial — Twitter-loop ready',
    tags: ['terminal', 'green', 'crt', 'ascii'],
    featured: true,
  },
  {
    id: 'face-terminal',
    name: 'Face Terminal',
    tagline: 'Live webcam. MediaPipe finds your face. ASCII gives each feature its own glyphs.',
    category: 'RETRO',
    swatches: ['#00ff9c', '#001a14', '#80ffd0', '#00a060'],
    layers: [
      { defId: 'webcam',    params: [1.0, 1.0, 1.15, 0.95] },
      { defId: 'ascii',     params: [9, 1.7, 0.0, 1.0, 0.612, 1.0, 0.0, 1.0, 1.0, 1.0] },
      { defId: 'crt',       params: [0.40, 0.40, 0.50, 0.08, 1.6] },
      { defId: 'power_on',  params: [6.0, 0.5, 1.4, 0.02, 1.0] },
      { defId: 'grain',     params: [0.05, 1.0] },
    ],
    useFor: 'Selfie-as-ASCII reveals, AI vision demos, "look what the model sees" posts',
    tags: ['webcam', 'face', 'ascii', 'mediapipe', 'cv'],
    featured: true,
  },
  {
    id: 'neural-terminal',
    name: 'Neural Terminal',
    tagline: 'Webcam → Depth-Anything-V2 + FaceMesh + Mic FFT, rendered as ASCII. Three neural nets and your voice in one loop.',
    category: 'RETRO',
    swatches: ['#00ff9c', '#ff6f3c', '#001a14', '#7ad4ff'],
    layers: [
      { defId: 'webcam',      params: [1.0, 1.0, 1.18, 0.95] },
      { defId: 'depth',       params: [0.6, 0.4, 0.35, 1.0, 0.55] },
      { defId: 'ascii',       params: [10, 1.7, 0.0, 1.0, 0.612, 1.0, 0.0, 1.0, 1.0, 1.0, 1.0, 0.7, 0.6] },
      { defId: 'crt',         params: [0.42, 0.45, 0.50, 0.09, 1.6] },
      { defId: 'audio_pulse', params: [0.85, 1.2, 1.0, 0.45, 1.0, 0.7, 0.85] },
      { defId: 'power_on',    params: [6.0, 0.5, 1.4, 0.02, 1.0] },
      { defId: 'grain',       params: [0.05, 1.0] },
    ],
    useFor: 'AI-vision demo posts. The "what a 2026 shader editor can do" flex.',
    tags: ['webcam', 'depth', 'face', 'audio', 'ml', 'neural', '2026'],
    featured: true,
  },
  {
    id: 'hyperreal-terminal',
    name: 'Hyperreal Terminal',
    tagline: 'SDXL-Turbo paints the scene · your face renders as ASCII over it · depth, face, audio in the loop.',
    category: 'RETRO',
    swatches: ['#ff6f3c', '#7ad4ff', '#0a0a0c', '#00ff9c'],
    layers: [
      { defId: 'style',       params: [0, 10, 1, 0.85, 1.15, 1.0, 0, 0.55] },
      { defId: 'webcam',      params: [0.55, 1.0, 1.15, 0.95] },
      { defId: 'depth',       params: [0.5, 0.4, 0.35, 1.0, 0.45] },
      { defId: 'ascii',       params: [11, 1.7, 0.86, 0.95, 1.0, 0.55, 0.0, 1.0, 1.0, 1.0, 1.0, 0.7, 0.5] },
      { defId: 'crt',         params: [0.35, 0.45, 0.40, 0.08, 1.6] },
      { defId: 'audio_pulse', params: [0.7, 1.0, 0.9, 0.55, 0.85, 1.0, 0.8] },
      { defId: 'power_on',    params: [8.0, 0.6, 1.2, 0.025, 1.0] },
      { defId: 'grain',       params: [0.045, 1.0] },
    ],
    useFor: 'The "you live inside an AI-painted world" demo. Four ML pipelines + WebGPU shader in real time.',
    tags: ['diffusion', 'sdxl', 'webcam', 'depth', 'face', 'audio', 'ml', 'neural', '2026', 'sota'],
    featured: true,
  },
  {
    id: 'stream-terminal',
    name: 'Stream Terminal',
    tagline: 'Continuous img2img — SDXL-Turbo restyles your face every ~2-5s, ASCII renders the latest frame.',
    category: 'RETRO',
    swatches: ['#ff3c6f', '#7ad4ff', '#0a0a0c', '#ffb84d'],
    layers: [
      { defId: 'webcam',      params: [1.0, 1.0, 1.0, 1.0] },
      { defId: 'style',       params: [1, 10, 1, 0.95, 1.05, 1.0, 1, 0.5] },
      { defId: 'depth',       params: [0.4, 0.3, 0.3, 1.0, 0.35] },
      { defId: 'ascii',       params: [10, 1.7, 0.86, 0.95, 1.0, 0.5, 0.0, 1.0, 1.0, 1.0, 1.0, 0.6, 0.5] },
      { defId: 'crt',         params: [0.30, 0.35, 0.35, 0.06, 1.6] },
      { defId: 'audio_pulse', params: [0.6, 1.0, 0.9, 0.55, 0.85, 1.0, 0.7] },
      { defId: 'grain',       params: [0.04, 1.0] },
    ],
    useFor: 'The "real-time AI restyling of you" demo. StreamDiffusion-class on WebGPU, honest about the 2-5s/frame ceiling.',
    tags: ['stream', 'img2img', 'sdxl', 'diffusion', 'webcam', 'depth', 'face', 'audio', 'ml', '2026', 'sota', 'bleeding-edge'],
    featured: true,
  },
];

export const CATEGORY_ORDER: PresetCategory[] = ['MESH', 'GLASS', 'WARM', 'TEXTURE', 'RETRO'];

export function instantiatePreset(p: Preset): LayerInstance[] {
  return p.layers.map((l) => {
    const params = new Array(16).fill(0);
    l.params.forEach((v, i) => (params[i] = v));
    return {
      uid: nextUid(),
      defId: l.defId,
      enabled: true,
      params,
    };
  });
}

export function findPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
