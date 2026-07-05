export interface ParamDef {
  key: string;        // human label
  default: number;
  min: number;
  max: number;
  step?: number;
  color?: string;     // if set, consecutive params with same value form an RGB color group
  hint?: string;      // short tooltip explaining the parameter
}

export interface LayerSection { name: string; from: number; to: number }

export interface LayerExplainer {
  summary: string;            // one-paragraph plain-english description
  concept?: string;           // the shader-programming idea this layer demonstrates
  tips?: string[];            // 1-3 short usage tips
}

export interface LayerVariant {
  name: string;
  params: number[];
}

export interface LayerDef {
  id: string;
  name: string;
  category: 'BASE' | 'COLOR' | 'OPTICS' | 'GRAIN' | 'PATTERN';
  description: string;
  paramDefs: ParamDef[];           // up to 8
  body: string;                    // WGSL body — uses uv, prev_color, U, P; returns vec4f
  helpers?: string;                // optional module-level WGSL declared above fn layer
  sections?: LayerSection[];       // optional collapsible groups, inclusive indices
  explainer?: LayerExplainer;      // learning content shown in the layer card
  variants?: LayerVariant[];       // one-click parameter recipes
}

export interface LayerInstance {
  uid: string;
  defId: string;
  enabled: boolean;
  params: number[];  // length 8, padded with zeros
  name?: string;     // user-supplied override; falls back to LayerDef.name in UI
}

let _uid = 0;
export const nextUid = () => `L${++_uid}`;

export function instantiate(defId: string): LayerInstance {
  const def = LAYER_DEFS[defId];
  const params = new Array(16).fill(0);
  def.paramDefs.forEach((p, i) => (params[i] = p.default));
  return { uid: nextUid(), defId, enabled: true, params };
}

export const LAYER_DEFS: Record<string, LayerDef> = {
  solid: {
    id: 'solid',
    name: 'SOLID',
    category: 'BASE',
    description: 'Lay down a single colour. The ground beneath everything.',
    paramDefs: [
      { key: 'R', default: 0.027, min: 0, max: 1, step: 0.001, color: 'tint' },
      { key: 'G', default: 0.024, min: 0, max: 1, step: 0.001, color: 'tint' },
      { key: 'B', default: 0.039, min: 0, max: 1, step: 0.001, color: 'tint' },
    ],
    body: `return vec4f(P.p0, P.p1, P.p2, 1.0);`,
    explainer: {
      summary: 'Fills the canvas with one flat colour. The simplest possible shader — every pixel returns the same vec4.',
      concept: 'Constant return — the simplest possible fragment shader.',
      tips: ['Use as the bottom of a stack to anchor what follows.', 'A near-black solid makes glow and grain pop on top.'],
    },
    variants: [
      { name: 'Coal',  params: [0.027, 0.024, 0.039] },
      { name: 'Bone',  params: [0.910, 0.886, 0.831] },
      { name: 'Ember', params: [0.627, 0.094, 0.094] },
      { name: 'Ocean', params: [0.040, 0.080, 0.180] },
    ],
  },
  radial: {
    id: 'radial',
    name: 'RADIAL',
    category: 'BASE',
    description: 'A circular bleed from centre outward.',
    paramDefs: [
      { key: 'R', default: 0.627, min: 0, max: 1, step: 0.001, color: 'inner' },
      { key: 'G', default: 0.094, min: 0, max: 1, step: 0.001, color: 'inner' },
      { key: 'B', default: 0.094, min: 0, max: 1, step: 0.001, color: 'inner' },
      { key: 'R', default: 0.027, min: 0, max: 1, step: 0.001, color: 'outer' },
      { key: 'G', default: 0.024, min: 0, max: 1, step: 0.001, color: 'outer' },
      { key: 'B', default: 0.039, min: 0, max: 1, step: 0.001, color: 'outer' },
      { key: 'falloff', default: 1.40,  min: 0.2, max: 4, step: 0.01, hint: 'How sharply the inner colour fades to the outer. Smaller = tighter glow, larger = soft bloom.' },
    ],
    sections: [
      { name: 'Inner color', from: 0, to: 2 },
      { name: 'Outer color', from: 3, to: 5 },
      { name: 'Shape',       from: 6, to: 6 },
    ],
    explainer: {
      summary: 'Two colours blended from the centre outward by distance. The mathematical building-block of every glow, sunset, and spotlight.',
      concept: 'Distance fields — describing geometry by how far each point is from a feature.',
      tips: ['Pair with grain or dither to break up the smooth gradient.', 'Push falloff above 2 for a tight halo, below 1 for a soft wash.'],
    },
    variants: [
      { name: 'Tight halo', params: [1.0, 0.80, 0.50, 0.02, 0.02, 0.05, 0.40] },
      { name: 'Default',    params: [0.627, 0.094, 0.094, 0.027, 0.024, 0.039, 1.40] },
      { name: 'Soft wash',  params: [0.85, 0.85, 0.95, 0.55, 0.55, 0.75, 3.00] },
      { name: 'Inverted',   params: [0.05, 0.05, 0.05, 0.85, 0.85, 0.95, 1.40] },
    ],
    body: `
      let p = uv * 2.0 - 1.0;
      let r = length(p);
      let inner = vec3f(P.p0, P.p1, P.p2);
      let outer = vec3f(P.p3, P.p4, P.p5);
      let t = smoothstep(0.0, P.p6, r);
      return vec4f(mix(inner, outer, t), 1.0);
    `,
  },
  plasma: {
    id: 'plasma',
    name: 'PLASMA',
    category: 'BASE',
    description: 'Animated harmonic field. Drifts at U.time.',
    paramDefs: [
      { key: 'frequency', default: 2.5, min: 0.1, max: 12, step: 0.01, hint: 'How many waves fit across the canvas. Higher = denser pattern.' },
      { key: 'speed',     default: 0.6, min: 0,   max: 4,  step: 0.01, hint: 'How fast the waves drift. 0 freezes the pattern.' },
      { key: 'red shift', default: 0.0, min: 0,   max: 6.28, step: 0.01, hint: 'Phase offset for the red channel. Shifting one channel desyncs the colours.' },
      { key: 'grn shift', default: 2.1, min: 0,   max: 6.28, step: 0.01, hint: 'Phase offset for green. Try 2π/3 (~2.1) for evenly spaced channels.' },
      { key: 'blu shift', default: 4.2, min: 0,   max: 6.28, step: 0.01, hint: 'Phase offset for blue. Try 4π/3 (~4.2) for evenly spaced channels.' },
    ],
    body: `
      let p = uv * 2.0 - 1.0;
      let t = U.time * P.p1;
      let v = sin(p.x * P.p0 + t) + sin(p.y * P.p0 + t * 1.3) + sin((p.x + p.y) * P.p0 * 0.7 - t);
      let col = vec3f(
        0.5 + 0.5 * sin(v + P.p2),
        0.5 + 0.5 * sin(v + P.p3),
        0.5 + 0.5 * sin(v + P.p4)
      );
      return vec4f(col, 1.0);
    `,
    explainer: {
      summary: 'A field of overlapping sine waves drifting at U.time. Cheap to compute, infinitely expressive — the workhorse of generative shaders.',
      concept: 'Trigonometric composition — sine waves stacked into infinite variation.',
      tips: ['Low frequency + slow speed = ambient drift.', 'Use Hue afterward to remap the rainbow into your palette.'],
    },
    variants: [
      { name: 'Calm',    params: [0.5, 0.05, 0.0, 2.0, 4.0] },
      { name: 'Default', params: [2.5, 0.60, 0.0, 2.1, 4.2] },
      { name: 'Wild',    params: [8.0, 2.00, 0.0, 1.0, 2.0] },
      { name: 'Frozen',  params: [3.0, 0.00, 0.0, 2.0, 4.0] },
    ],
  },
  crt: {
    id: 'crt',
    name: 'CRT',
    category: 'OPTICS',
    description: 'Scanlines, chromatic split, barrel curve. The dead-channel cathode look.',
    paramDefs: [
      { key: 'scanlines',  default: 0.35, min: 0, max: 1,    step: 0.01, hint: 'Darkness of the alternating bright/dim rows.' },
      { key: 'chromatic',  default: 0.40, min: 0, max: 4,    step: 0.01, hint: 'How far red and blue split apart, in pixels of horizontal offset.' },
      { key: 'vignette',   default: 0.45, min: 0, max: 1.5,  step: 0.01, hint: 'Strength of the corner darkening that frames the screen.' },
      { key: 'curvature',  default: 0.12, min: 0, max: 0.5,  step: 0.001, hint: 'Barrel distortion that bows the image outward, like a real CRT tube.' },
      { key: 'scan freq',  default: 1.4,  min: 0.1, max: 4,  step: 0.01, hint: 'How tightly packed the scanlines are.' },
    ],
    sections: [
      { name: 'Beam',  from: 0, to: 1 },
      { name: 'Frame', from: 2, to: 4 },
    ],
    explainer: {
      summary: 'Simulates the look of a cathode-ray-tube monitor: scanlines from alternating beam rows, chromatic split from misaligned phosphors, barrel curvature from the curved glass.',
      concept: 'Per-channel sampling — chromatic split comes from reading R, G, B at slightly different positions.',
      tips: ['Always place this NEAR THE END of your stack — it samples whatever rendered before.', 'Push chromatic + scanlines high for a broken-signal look.'],
    },
    variants: [
      { name: 'Subtle',    params: [0.15, 0.10, 0.20, 0.04, 1.2] },
      { name: 'Default',   params: [0.35, 0.40, 0.45, 0.12, 1.4] },
      { name: 'Heavy',     params: [0.85, 1.00, 0.70, 0.20, 2.0] },
      { name: 'Broken',    params: [0.95, 3.50, 0.65, 0.18, 2.4] },
    ],
    body: `
      var c_uv = uv * 2.0 - 1.0;
      let r2 = dot(c_uv, c_uv);
      c_uv = c_uv * (1.0 + P.p3 * r2);
      let suv = (c_uv + 1.0) * 0.5;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) {
        return vec4f(0.0, 0.0, 0.0, 1.0);
      }
      let r = textureSample(prev_tex, prev_sampler, suv + vec2f(P.p1 * 0.003, 0.0)).r;
      let g = textureSample(prev_tex, prev_sampler, suv).g;
      let b = textureSample(prev_tex, prev_sampler, suv - vec2f(P.p1 * 0.003, 0.0)).b;
      var col = vec3f(r, g, b);
      let scan = 0.5 + 0.5 * sin(suv.y * U.resolution.y * P.p4);
      col = col * (1.0 - P.p0 * (1.0 - scan));
      let vign = clamp(1.0 - P.p2 * r2, 0.0, 1.0);
      return vec4f(col * vign, 1.0);
    `,
  },
  dither: {
    id: 'dither',
    name: 'DITHER',
    category: 'GRAIN',
    description: 'Ordered Bayer noise. Pixel-grain quantisation.',
    paramDefs: [
      { key: 'amount',  default: 0.12, min: 0, max: 1,  step: 0.001, hint: 'How much noise is added on top of the colour.' },
      { key: 'scale',   default: 1.0,  min: 1, max: 12, step: 1, hint: 'Size of each dither pixel relative to a real pixel.' },
      { key: 'posterise', default: 0.0, min: 0, max: 12, step: 1, hint: 'Force colours into N steps (0 = off). Smaller numbers = chunkier banding.' },
    ],
    body: `
      var bayer: array<f32, 16> = array<f32, 16>(
        0.0,  8.0,  2.0, 10.0,
       12.0,  4.0, 14.0,  6.0,
        3.0, 11.0,  1.0,  9.0,
       15.0,  7.0, 13.0,  5.0
      );
      let s = max(1.0, P.p1);
      let ix = i32(floor(uv.x * U.resolution.x / s));
      let iy = i32(floor(uv.y * U.resolution.y / s));
      let bx = (ix % 4 + 4) % 4;
      let by = (iy % 4 + 4) % 4;
      let t = bayer[by * 4 + bx] / 16.0 - 0.5;
      var col = prev_color.rgb + t * P.p0;
      if (P.p2 > 0.5) {
        let n = max(1.0, P.p2);
        col = floor(col * n) / n;
      }
      return vec4f(col, prev_color.a);
    `,
    explainer: {
      summary: 'Adds an ordered 4×4 Bayer-noise pattern to break up smooth gradients into visible texture. Posterise quantises the colour into N flat steps.',
      concept: 'Spatial quantisation — ordered noise turns gradients into texture.',
      tips: ['Combine with low posterise (3-6) for a poster / risograph look.', 'Stack right before a Threshold to dither the binary cut.'],
    },
    variants: [
      { name: 'Off',        params: [0.00, 1, 0] },
      { name: 'Light',      params: [0.05, 1, 0] },
      { name: 'Risograph',  params: [0.10, 2, 4] },
      { name: 'Halftone',   params: [0.20, 4, 8] },
    ],
  },
  pixelate: {
    id: 'pixelate',
    name: 'PIXELATE',
    category: 'OPTICS',
    description: 'Snap to a coarser grid. Resampled, not blurred.',
    paramDefs: [
      { key: 'size',  default: 6.0, min: 1, max: 64, step: 1, hint: 'Width of each chunky pixel cell, in screen pixels.' },
    ],
    body: `
      let s = max(1.0, P.p0);
      let cell = floor(uv * U.resolution / s) * s / U.resolution + 0.5 * s / U.resolution;
      let c = textureSample(prev_tex, prev_sampler, cell);
      return c;
    `,
    explainer: {
      summary: 'Snaps each fragment to the centre of a coarser grid cell, then resamples. Hard chunky pixels, no blur.',
      concept: 'Discretisation — snapping continuous coordinates to a grid.',
      tips: ['Put before CRT to get that "1987 broadcast" feel.', 'Use size 1 to disable, 12-32 for chunky retro.'],
    },
    variants: [
      { name: 'Off',         params: [1] },
      { name: 'Soft pixel',  params: [4] },
      { name: '8-bit',       params: [12] },
      { name: 'Chunky',      params: [32] },
    ],
  },
  vignette: {
    id: 'vignette',
    name: 'VIGNETTE',
    category: 'OPTICS',
    description: 'Edges fall away. The frame closes in.',
    paramDefs: [
      { key: 'amount', default: 0.55, min: 0, max: 1.5, step: 0.01, hint: 'How dark the corners go. Above 1 crushes them to black.' },
      { key: 'power',  default: 1.6,  min: 0.2, max: 6, step: 0.01, hint: 'Falloff sharpness. Low = gentle wash, high = tight black corners.' },
    ],
    body: `
      let p = uv * 2.0 - 1.0;
      let v = clamp(1.0 - P.p0 * pow(dot(p, p), P.p1), 0.0, 1.0);
      return vec4f(prev_color.rgb * v, prev_color.a);
    `,
    explainer: {
      summary: 'Multiplies the colour by 1 minus a power of the distance-squared from centre, darkening the corners.',
      concept: 'Distance-based attenuation — multiplying by a falloff curve.',
      tips: ['Use lightly (0.2-0.4) to focus the eye on the centre.', 'A heavy vignette makes any composition feel cinematic.'],
    },
    variants: [
      { name: 'Subtle',    params: [0.20, 2.0] },
      { name: 'Default',   params: [0.55, 1.6] },
      { name: 'Cinematic', params: [0.70, 1.4] },
      { name: 'Tight',     params: [0.85, 0.8] },
    ],
  },
  hue: {
    id: 'hue',
    name: 'HUE / SAT / LUM',
    category: 'COLOR',
    description: 'Rotate hue in YIQ. Pull saturation. Scale luminance.',
    paramDefs: [
      { key: 'hue (turns)', default: 0.0, min: 0,  max: 1,  step: 0.001, hint: 'Rotate all colours around the colour wheel. 0 = no shift, 0.5 = opposite, 1 = full circle.' },
      { key: 'saturation',  default: 1.0, min: 0,  max: 2,  step: 0.01, hint: '0 = grayscale, 1 = unchanged, 2 = oversaturated.' },
      { key: 'luminance',   default: 1.0, min: 0,  max: 2,  step: 0.01, hint: 'Multiply overall brightness. 0 = black, 1 = unchanged.' },
    ],
    body: `
      let c = prev_color.rgb;
      let y = dot(c, vec3f(0.299, 0.587, 0.114));
      let i = dot(c, vec3f(0.596, -0.275, -0.321));
      let q = dot(c, vec3f(0.212, -0.523, 0.311));
      let h = P.p0 * 6.2831853;
      let i2 = i * cos(h) - q * sin(h);
      let q2 = i * sin(h) + q * cos(h);
      let r = y + 0.956 * i2 + 0.621 * q2;
      let g = y - 0.272 * i2 - 0.647 * q2;
      let b = y - 1.106 * i2 + 1.703 * q2;
      var col = vec3f(r, g, b);
      col = mix(vec3f(y), col, P.p1);
      col = col * P.p2;
      return vec4f(col, prev_color.a);
    `,
    explainer: {
      summary: 'Converts to YIQ colour space, rotates the colour vector around the luma axis, then scales saturation and luminance.',
      concept: 'Colour-space transformation — operating in YIQ then converting back to RGB.',
      tips: ['Use after Plasma to retint the rainbow into your palette.', 'Saturation = 0 → instant black-and-white version of anything below.'],
    },
    variants: [
      { name: 'No change',     params: [0.00, 1.0, 1.0] },
      { name: 'Warmer',        params: [0.05, 1.10, 1.0] },
      { name: 'Cooler',        params: [0.55, 1.10, 1.0] },
      { name: 'Black & white', params: [0.00, 0.0, 1.0] },
    ],
  },
  stripes: {
    id: 'stripes',
    name: 'STRIPES',
    category: 'PATTERN',
    description: 'Vertical bands. Thickness, frequency, blend.',
    paramDefs: [
      { key: 'frequency', default: 12.0, min: 0.5, max: 80, step: 0.1, hint: 'How many stripes fit across the canvas.' },
      { key: 'thickness', default: 0.5,  min: 0, max: 1, step: 0.001, hint: 'Fraction of each cycle filled by the stripe. 0.5 = equal bars.' },
      { key: 'mix',       default: 0.30, min: 0, max: 1, step: 0.001, hint: 'How strongly the stripes replace the underlying colour.' },
      { key: 'angle',     default: 0.0,  min: 0, max: 6.28, step: 0.001, hint: 'Rotation in radians. 0 = vertical, π/2 (1.57) = horizontal.' },
    ],
    body: `
      let p = uv - 0.5;
      let c = cos(P.p3); let s = sin(P.p3);
      let q = vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
      let band = step(P.p1, fract(q.x * P.p0));
      let col = mix(prev_color.rgb, vec3f(band), P.p2);
      return vec4f(col, prev_color.a);
    `,
    explainer: {
      summary: 'Generates parallel bands at any angle and blends them with the underlying colour. Pure geometric pattern.',
      concept: 'Periodic functions — step(t, fract(x)) gives clean infinite repetition.',
      tips: ['Stack two stripes at perpendicular angles to make a grid.', 'Lower frequency = bigger bands; combine with low mix for a subtle texture.'],
    },
    variants: [
      { name: 'Subtle texture',   params: [40, 0.05, 0.15, 1.5708] },
      { name: 'Default',           params: [12, 0.50, 0.30, 0.0] },
      { name: 'Bold horizontal',   params: [10, 0.50, 0.50, 1.5708] },
      { name: 'Diagonal',          params: [8,  0.40, 0.60, 0.7854] },
    ],
  },
  grain: {
    id: 'grain',
    name: 'GRAIN',
    category: 'GRAIN',
    description: 'Animated film-grain noise.',
    paramDefs: [
      { key: 'amount', default: 0.10, min: 0, max: 0.6, step: 0.001, hint: 'Intensity of the noise added per pixel.' },
      { key: 'speed',  default: 1.0,  min: 0, max: 4,   step: 0.01, hint: 'How fast the noise re-rolls per second. 0 = static frozen noise.' },
    ],
    body: `
      let t = floor(U.time * 60.0 * P.p1);
      let h = fract(sin(dot(uv * U.resolution + t, vec2f(12.9898, 78.233))) * 43758.5453);
      let g = (h - 0.5) * P.p0;
      return vec4f(prev_color.rgb + g, prev_color.a);
    `,
    explainer: {
      summary: 'Pseudo-random noise per pixel per frame, like film grain. Computed from a hash of position and time.',
      concept: 'Hashed pseudo-randomness — turning coordinates into deterministic noise.',
      tips: ['Tiny amount (0.03-0.08) on top of any preset adds life.', 'Set speed to 0 to freeze the grain in place.'],
    },
    variants: [
      { name: 'Subtle',     params: [0.03, 0.4] },
      { name: 'Default',    params: [0.10, 1.0] },
      { name: 'Film grain', params: [0.18, 0.8] },
      { name: 'Static',     params: [0.50, 2.0] },
    ],
  },
  threshold: {
    id: 'threshold',
    name: 'THRESHOLD',
    category: 'COLOR',
    description: 'Two-tone cut. Above the line: tone B. Below: tone A.',
    paramDefs: [
      { key: 'cut',  default: 0.5, min: 0, max: 1, step: 0.001, hint: 'Luminance value at which the image is split. Above = high colour, below = low.' },
      { key: 'soft', default: 0.04, min: 0, max: 0.5, step: 0.001, hint: 'Width of the gradient between low and high. 0 = hard cut, larger = smooth blend.' },
      { key: 'R', default: 0.027, min: 0, max: 1, step: 0.001, color: 'low' },
      { key: 'G', default: 0.024, min: 0, max: 1, step: 0.001, color: 'low' },
      { key: 'B', default: 0.039, min: 0, max: 1, step: 0.001, color: 'low' },
      { key: 'R', default: 0.941, min: 0, max: 1, step: 0.001, color: 'high' },
      { key: 'G', default: 0.627, min: 0, max: 1, step: 0.001, color: 'high' },
      { key: 'B', default: 0.251, min: 0, max: 1, step: 0.001, color: 'high' },
    ],
    sections: [
      { name: 'Cut',        from: 0, to: 1 },
      { name: 'Low colour', from: 2, to: 4 },
      { name: 'High colour',from: 5, to: 7 },
    ],
    body: `
      let y = dot(prev_color.rgb, vec3f(0.299, 0.587, 0.114));
      let t = smoothstep(P.p0 - P.p1, P.p0 + P.p1, y);
      let a = vec3f(P.p2, P.p3, P.p4);
      let b = vec3f(P.p5, P.p6, P.p7);
      return vec4f(mix(a, b, t), prev_color.a);
    `,
    explainer: {
      summary: 'Computes pixel luminance (Y in YIQ), then maps dark pixels to one flat colour and light pixels to another. Powerful for posterised or duotone looks.',
      concept: 'Conditional rendering — picking output based on input value.',
      tips: ['Soft = 0 gives crisp screenprint edges; large soft gives a gradient between the two tones.', 'Place after Plasma for instant lava-lamp duotone.'],
    },
    variants: [
      { name: 'Soft duo',     params: [0.50, 0.25, 0.027, 0.024, 0.039, 0.95, 0.90, 0.85] },
      { name: 'Sharp B&W',    params: [0.50, 0.01, 0.0, 0.0, 0.0, 1.0, 1.0, 1.0] },
      { name: 'Sepia cut',    params: [0.45, 0.15, 0.15, 0.10, 0.05, 0.95, 0.78, 0.55] },
      { name: 'Cyan / Magenta', params: [0.50, 0.05, 0.05, 0.40, 0.55, 1.00, 0.30, 0.80] },
    ],
  },

  distort: {
    id: 'distort',
    name: 'DISTORT',
    category: 'OPTICS',
    description: 'Shifts each sample point by a sinusoidal field. The cheapest refraction.',
    paramDefs: [
      { key: 'amount',    default: 0.04, min: 0,   max: 0.30, step: 0.001, hint: 'How far each pixel is pushed, as a fraction of the canvas.' },
      { key: 'frequency', default: 6.0,  min: 0.5, max: 24,   step: 0.1,   hint: 'How tight the warp ripples are. Higher = more chaotic.' },
      { key: 'speed',     default: 0.6,  min: 0,   max: 4,    step: 0.01,  hint: 'How fast the warp animates. 0 freezes the displacement.' },
      { key: 'swirl',     default: 0.30, min: 0,   max: 1,    step: 0.01,  hint: 'How much the field curls vs. translates. 0 = pure wave, 1 = swirly.' },
    ],
    body: `
      let t = U.time * P.p2;
      let dx = sin(uv.y * P.p1 * 6.2831 + t) * P.p0;
      let dy = cos(uv.x * P.p1 * 6.2831 - t * 1.3) * P.p0;
      let p = uv * 2.0 - 1.0;
      let sx = sin(p.x * P.p1 * 3.1416 + uv.y * P.p1 * 3.1416 + t * 0.7) * P.p3 * P.p0;
      let sy = cos(p.y * P.p1 * 3.1416 + uv.x * P.p1 * 3.1416 - t * 0.7) * P.p3 * P.p0;
      let new_uv = clamp(uv + vec2f(dx + sx, dy + sy), vec2f(0.0), vec2f(1.0));
      return textureSample(prev_tex, prev_sampler, new_uv);
    `,
    explainer: {
      summary: 'Perturbs the sample position before reading from the previous layer. Each pixel asks "what would the layer below look like, just a little to the left and up?" — fast, dirt-cheap fake refraction.',
      concept: 'UV-space transformation — the most powerful idea in fragment shaders.',
      tips: ['Pair with a soft Radial below for instant heat-haze.', 'Set Speed = 0 and the warp freezes into glassy ridges.'],
    },
    variants: [
      { name: 'Subtle', params: [0.01, 2.0, 0.3, 0.2] },
      { name: 'Glass',  params: [0.04, 4.0, 0.4, 0.5] },
      { name: 'Liquid', params: [0.08, 6.0, 0.8, 0.5] },
      { name: 'Chaos',  params: [0.20, 10.0, 1.5, 1.0] },
    ],
  },

  liquid: {
    id: 'liquid',
    name: 'LIQUID',
    category: 'OPTICS',
    description: 'Flow-noise displacement masked by brightness AND a spatial ellipse. The subject ripples; the cursor disturbs it like a finger through water.',
    paramDefs: [
      { key: 'amount',    default: 0.020, min: 0,    max: 0.10,  step: 0.001, hint: 'How far each pixel ripples, as a fraction of the canvas.' },
      { key: 'scale',     default: 3.5,   min: 0.5,  max: 20,    step: 0.1,   hint: 'Size of the flow cells. Larger = wider, slower swells.' },
      { key: 'speed',     default: 0.35,  min: 0,    max: 3,     step: 0.01,  hint: 'How fast the ripple animates. 0 freezes the flow.' },
      { key: 'threshold', default: 0.28,  min: 0,    max: 1.5,   step: 0.001, hint: 'Brightness above which a pixel starts to ripple. Lower = more becomes liquid.' },
      { key: 'softness',  default: 0.22,  min: 0,    max: 0.5,   step: 0.001, hint: 'How softly the brightness mask edge fades.' },
      { key: 'chromatic', default: 0.30,  min: 0,    max: 1,     step: 0.001, hint: 'Per-channel displacement split — gives prismatic refraction inside the ripple.' },
      { key: 'mix',       default: 1.0,   min: 0,    max: 1,     step: 0.001, hint: 'Blend with the source. 1 = full liquid, 0 = pass through.' },
      { key: 'center X',  default: 0.50,  min: 0,    max: 1,     step: 0.001, hint: 'Horizontal centre of the spatial mask (0 = left, 1 = right).' },
      { key: 'center Y',  default: 0.55,  min: 0,    max: 1,     step: 0.001, hint: 'Vertical centre of the spatial mask (0 = top, 1 = bottom).' },
      { key: 'radius X',  default: 0.22,  min: 0.01, max: 1.5,   step: 0.001, hint: 'Horizontal half-width of the ellipse, in canvas-height units. Narrow for standing figures.' },
      { key: 'radius Y',  default: 0.45,  min: 0.01, max: 1.5,   step: 0.001, hint: 'Vertical half-height of the ellipse, in canvas-height units. Tall for standing figures.' },
      { key: 'falloff',   default: 0.30,  min: 0,    max: 1,     step: 0.001, hint: 'How softly the ellipse edge fades. 0 = hard cut, 1 = very gradual halo.' },
      { key: 'cursor',    default: 0,     min: 0,    max: 2,     step: 0.001, hint: 'Cursor push strength. 0 = off, 0.6 = nice drag, 1.5 = strong wake. Pushes liquid radially away from the mouse.' },
      { key: 'cursor radius', default: 0.18, min: 0.02, max: 0.6, step: 0.001, hint: 'Size of the cursor disturbance, in canvas-height units. Larger = wider wake.' },
    ],
    sections: [
      { name: 'Flow',            from: 0,  to: 2 },
      { name: 'Brightness mask', from: 3,  to: 4 },
      { name: 'Look',            from: 5,  to: 6 },
      { name: 'Spatial mask',    from: 7,  to: 11 },
      { name: 'Cursor',          from: 12, to: 13 },
    ],
    helpers: `
fn liq_hash21(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}
fn liq_vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = liq_hash21(i);
  let b = liq_hash21(i + vec2f(1.0, 0.0));
  let c = liq_hash21(i + vec2f(0.0, 1.0));
  let d = liq_hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn liq_luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.299, 0.587, 0.114));
}
`,
    body: `
      let amount = max(0.0, P.p0);
      let scale = max(0.1, P.p1);
      let speed = max(0.0, P.p2);
      let threshold = P.p3;
      let soft = max(0.001, P.p4);
      let chrom = clamp(P.p5, 0.0, 1.0);
      let mix_amt = clamp(P.p6, 0.0, 1.0);
      let center = vec2f(P.p7, P.p8);
      let rx = max(0.001, P.p9);
      let ry = max(0.001, P.p10);
      let falloff = max(0.0, P.p11);
      let cursor_strength = P.p12;
      let cursor_radius = max(0.01, P.p13);

      let aspect = U.resolution.y / max(1.0, U.resolution.x);
      let t = U.time * speed;
      let p = uv * scale;

      // Flow vector field — two independent noise samples.
      let nx = liq_vnoise(p + vec2f(0.0, t));
      let ny = liq_vnoise(p + vec2f(t, 5.3));
      let flow_noise = vec2f(nx, ny) * 2.0 - 1.0;

      // Cursor disturbance — radial wake away from the mouse, gaussian falloff.
      // U.mouse uses y-up convention; flip to match uv (y-down).
      let mouse_uv = vec2f(U.mouse.x, 1.0 - U.mouse.y);
      let m_d = (uv - mouse_uv) * vec2f(1.0 / max(0.0001, aspect), 1.0);
      let m_dist = length(m_d);
      let m_falloff = exp(-m_dist * m_dist / (cursor_radius * cursor_radius));
      let m_dir = m_d / max(0.0001, m_dist);
      let cursor_flow = m_dir * m_falloff * cursor_strength;

      let flow = flow_noise + cursor_flow;

      // Brightness mask.
      let base = textureSample(prev_tex, prev_sampler, uv).rgb;
      let lum = liq_luma(base);
      let luma_mask = smoothstep(threshold - soft, threshold + soft, lum);

      // Elliptical spatial mask, aspect-corrected so the ellipse stays circular in screen space.
      let d_aspect = (uv - center) * vec2f(1.0 / max(0.0001, aspect), 1.0);
      let d_norm = d_aspect / vec2f(rx, ry);
      let ellip = length(d_norm);
      let spatial_mask = 1.0 - smoothstep(1.0 - falloff * 0.5, 1.0 + falloff * 0.5, ellip);

      let mask = luma_mask * spatial_mask;

      let aspect_corr = vec2f(aspect, 1.0);
      let displace = flow * amount * mask * aspect_corr;

      let r_off = displace * (1.0 + chrom * 0.30);
      let g_off = displace;
      let b_off = displace * (1.0 - chrom * 0.30);

      let r = textureSample(prev_tex, prev_sampler, clamp(uv + r_off, vec2f(0.0), vec2f(1.0))).r;
      let g = textureSample(prev_tex, prev_sampler, clamp(uv + g_off, vec2f(0.0), vec2f(1.0))).g;
      let b = textureSample(prev_tex, prev_sampler, clamp(uv + b_off, vec2f(0.0), vec2f(1.0))).b;

      let displaced = vec3f(r, g, b);
      return vec4f(mix(base, displaced, mix_amt), 1.0);
    `,
    explainer: {
      summary: 'Displaces each pixel by a flow-noise vector + a cursor wake — but only inside the intersection of TWO masks: a brightness mask AND a spatial ellipse. The subject ripples; everything else stays locked; the mouse pushes the liquid around like a finger.',
      concept: 'Compound masking — multiply a luminance mask by a radial mask. Add a gaussian cursor force to the noise field.',
      tips: ['Centre X/Y positions the ellipse over your subject. Default (0.5, 0.55) suits standing figures.', 'Radii are in canvas-height units. For a tall narrow figure: rx ≈ 0.20, ry ≈ 0.45. For full-frame ripple: both ≥ 1.2.', 'Set cursor > 0 to make the mouse drag the liquid. Move the cursor over the canvas — disturbance follows.', 'For lying / horizontal subjects, swap the rx and ry values.'],
    },
    variants: [
      { name: 'Standing figure', params: [0.020, 3.5, 0.35, 0.28, 0.22, 0.30, 1.0, 0.50, 0.55, 0.22, 0.45, 0.30, 0,    0.18, 0, 0] },
      { name: 'Interactive',     params: [0.018, 3.5, 0.30, 0.30, 0.22, 0.30, 1.0, 0.50, 0.55, 0.22, 0.45, 0.30, 0.70, 0.18, 0, 0] },
      { name: 'Centre object',   params: [0.020, 3.0, 0.40, 0.30, 0.25, 0.30, 1.0, 0.50, 0.50, 0.30, 0.30, 0.25, 0,    0.18, 0, 0] },
      { name: 'Full image',      params: [0.020, 3.0, 0.30, 0.30, 0.25, 0.30, 1.0, 0.50, 0.50, 1.50, 1.50, 0.20, 0,    0.18, 0, 0] },
      { name: 'Mercury',         params: [0.035, 2.5, 0.60, 0.30, 0.20, 0.50, 1.0, 0.50, 0.55, 0.25, 0.50, 0.30, 0,    0.18, 0, 0] },
    ],
  },

  blur: {
    id: 'blur',
    name: 'BLUR',
    category: 'OPTICS',
    description: 'A small cross-shaped 5-tap blur. Cheap softness for glass.',
    paramDefs: [
      { key: 'amount', default: 0.010, min: 0, max: 0.05, step: 0.0005, hint: 'Sample offset radius as a fraction of the canvas. Tiny goes a long way.' },
    ],
    body: `
      let r = P.p0;
      let c0 = textureSample(prev_tex, prev_sampler, uv);
      let c1 = textureSample(prev_tex, prev_sampler, uv + vec2f( r, 0.0));
      let c2 = textureSample(prev_tex, prev_sampler, uv + vec2f(-r, 0.0));
      let c3 = textureSample(prev_tex, prev_sampler, uv + vec2f(0.0,  r));
      let c4 = textureSample(prev_tex, prev_sampler, uv + vec2f(0.0, -r));
      return (c0 + c1 + c2 + c3 + c4) * 0.2;
    `,
    explainer: {
      summary: 'Averages five samples in a small cross around each pixel. Not a true gaussian, but fast and good enough to soften the previous layer into something glass-like.',
      concept: 'Convolution — combining a pixel with its neighbours to filter the image.',
      tips: ['Stack two Blurs at slightly different radii to fake a wider kernel.', 'Tiny radius + Distort below = liquid-glass refraction.'],
    },
    variants: [
      { name: 'Off',    params: [0.000] },
      { name: 'Soft',   params: [0.005] },
      { name: 'Heavy',  params: [0.015] },
      { name: 'Dreamy', params: [0.030] },
    ],
  },

  mesh: {
    id: 'mesh',
    name: 'MESH',
    category: 'BASE',
    description: 'Two coloured blobs blended into a single Stripe-style hero gradient.',
    paramDefs: [
      { key: 'R', default: 0.95, min: 0, max: 1, step: 0.001, color: 'A' },
      { key: 'G', default: 0.62, min: 0, max: 1, step: 0.001, color: 'A' },
      { key: 'B', default: 0.85, min: 0, max: 1, step: 0.001, color: 'A' },
      { key: 'R', default: 0.55, min: 0, max: 1, step: 0.001, color: 'B' },
      { key: 'G', default: 0.78, min: 0, max: 1, step: 0.001, color: 'B' },
      { key: 'B', default: 0.98, min: 0, max: 1, step: 0.001, color: 'B' },
      { key: 'spread', default: 0.45, min: 0.1, max: 1.2, step: 0.001, hint: 'How wide each blob bleeds. Smaller = punchier, larger = smoother blend.' },
    ],
    sections: [
      { name: 'Color A', from: 0, to: 2 },
      { name: 'Color B', from: 3, to: 5 },
      { name: 'Shape',   from: 6, to: 6 },
    ],
    body: `
      let pos_a = vec2f(0.25, 0.30);
      let pos_b = vec2f(0.75, 0.70);
      let A = vec3f(P.p0, P.p1, P.p2);
      let B = vec3f(P.p3, P.p4, P.p5);
      let spread = max(0.10, P.p6);
      let d_a = length(uv - pos_a) / spread;
      let d_b = length(uv - pos_b) / spread;
      let w_a = 1.0 / (1.0 + d_a * d_a);
      let w_b = 1.0 / (1.0 + d_b * d_b);
      let total = w_a + w_b;
      let col = (A * w_a + B * w_b) / total;
      return vec4f(col, 1.0);
    `,
    explainer: {
      summary: 'Two coloured blobs at fixed positions, each weighted by 1/(1+d²) inverse-square distance. The result smoothly blends them across the canvas — the basis of every Stripe / Vercel / Linear hero gradient.',
      concept: 'Weighted blending — combining sources by how close each pixel is to them.',
      tips: ['Pair with Blur to feel like glass-mesh on a marketing site.', 'Use complementary or analogous colours for a "premium SaaS" feel; clashing colours read as art-school.'],
    },
    variants: [
      { name: 'Pastel pink + blue', params: [0.96, 0.78, 0.93, 0.70, 0.84, 0.98, 0.45] },
      { name: 'Default',             params: [0.95, 0.62, 0.85, 0.55, 0.78, 0.98, 0.45] },
      { name: 'Sunset',              params: [0.98, 0.55, 0.35, 0.30, 0.18, 0.65, 0.55] },
      { name: 'Aurora',              params: [0.30, 0.95, 0.75, 0.45, 0.35, 0.95, 0.50] },
    ],
  },

  voronoi: {
    id: 'voronoi',
    name: 'VORONOI',
    category: 'PATTERN',
    description: 'Cellular noise — each pixel coloured by distance to the nearest random cell point.',
    paramDefs: [
      { key: 'scale',  default: 6.0,  min: 1, max: 32, step: 0.5, hint: 'How many cells fit across the canvas. Higher = more, smaller cells.' },
      { key: 'jitter', default: 0.85, min: 0,  max: 1, step: 0.01, hint: 'How random the cell positions are. 0 = perfect grid, 1 = chaotic.' },
      { key: 'R', default: 0.04, min: 0, max: 1, step: 0.001, color: 'cell' },
      { key: 'G', default: 0.08, min: 0, max: 1, step: 0.001, color: 'cell' },
      { key: 'B', default: 0.10, min: 0, max: 1, step: 0.001, color: 'cell' },
      { key: 'R', default: 0.85, min: 0, max: 1, step: 0.001, color: 'edge' },
      { key: 'G', default: 0.92, min: 0, max: 1, step: 0.001, color: 'edge' },
      { key: 'B', default: 0.96, min: 0, max: 1, step: 0.001, color: 'edge' },
    ],
    sections: [
      { name: 'Pattern',    from: 0, to: 1 },
      { name: 'Cell colour', from: 2, to: 4 },
      { name: 'Edge colour', from: 5, to: 7 },
    ],
    body: `
      let scale = max(1.0, P.p0);
      let jitter = clamp(P.p1, 0.0, 1.0);
      let cellA = vec3f(P.p2, P.p3, P.p4);
      let cellB = vec3f(P.p5, P.p6, P.p7);
      let scaled = uv * scale;
      let cell = floor(scaled);
      let f = fract(scaled);
      var min_dist = 8.0;
      for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
          let neighbor = vec2f(f32(x), f32(y));
          let cell_id = cell + neighbor;
          let h1 = fract(sin(dot(cell_id, vec2f(127.1, 311.7))) * 43758.5453);
          let h2 = fract(sin(dot(cell_id, vec2f(269.5, 183.3))) * 43758.5453);
          let offset = vec2f(h1, h2) * jitter + (1.0 - jitter) * 0.5;
          let p = neighbor + offset;
          let d = length(f - p);
          min_dist = min(min_dist, d);
        }
      }
      let t = smoothstep(0.0, 0.5, min_dist);
      return vec4f(mix(cellA, cellB, t), 1.0);
    `,
    explainer: {
      summary: 'Generates a pseudo-random grid of cell points, then colours each pixel by its distance to the nearest one. Used everywhere natural surfaces appear — leather, foam, dragon scales, cracked clay.',
      concept: 'Worley / cellular noise — distance to nearest of N points.',
      tips: ['Higher scale + low jitter → tight regular cells (foam).', 'High jitter + high scale → organic chaos (stone, leather).', 'Combine with Threshold below for hard cell boundaries.'],
    },
    variants: [
      { name: 'Leather',   params: [8,  0.80, 0.10, 0.06, 0.04, 0.55, 0.42, 0.30] },
      { name: 'Foam',      params: [14, 0.40, 0.95, 0.94, 0.92, 0.55, 0.62, 0.72] },
      { name: 'Stone',     params: [10, 0.95, 0.20, 0.20, 0.22, 0.78, 0.78, 0.80] },
      { name: 'Cells',     params: [6,  1.00, 0.04, 0.08, 0.10, 0.85, 0.92, 0.96] },
    ],
  },

  image: {
    id: 'image',
    name: 'IMAGE',
    category: 'BASE',
    description: 'Samples a user-uploaded image. Drop a file onto the canvas to load.',
    paramDefs: [
      { key: 'mix',        default: 1.00, min: 0, max: 1, step: 0.001, hint: 'Blend with the layer beneath. 1 = full image, 0 = pass through what is below.' },
      { key: 'brightness', default: 1.00, min: 0, max: 2, step: 0.01,  hint: 'Multiply RGB. 1 = unchanged.' },
      { key: 'contrast',   default: 1.00, min: 0, max: 2, step: 0.01,  hint: 'Push values away from 0.5. 1 = unchanged.' },
    ],
    body: `
      var img = textureSample(image_tex, prev_sampler, uv);
      img = vec4f((img.rgb - 0.5) * P.p2 + 0.5, img.a);
      img = vec4f(img.rgb * P.p1, img.a);
      return mix(prev_color, img, P.p0);
    `,
    explainer: {
      summary: 'Samples each pixel from the uploaded image and writes it to the canvas. Becomes the base of the stack — every modifier layer above it (CRT, Pixelate, Threshold, Hue, Distort, Blur…) will then transform the image.',
      concept: 'Texture sampling — reading a colour from an image at a coordinate.',
      tips: ['Drop a PNG or JPG onto the canvas to load.', 'Try Image → Hue → Pixelate → Threshold → CRT for a "photo as terminal output" effect.', 'Mix < 1.0 blends the image with whatever layer is below.'],
    },
    variants: [
      { name: 'Full image',     params: [1.0, 1.00, 1.00] },
      { name: 'Half ghost',     params: [0.5, 1.00, 1.00] },
      { name: 'Punchy',         params: [1.0, 1.05, 1.35] },
      { name: 'Faded',          params: [1.0, 0.90, 0.75] },
    ],
  },

  shape: {
    id: 'shape',
    name: 'SHAPE',
    category: 'BASE',
    description: 'Raymarched 3D primitive (sphere / box / torus) with Lambert lighting.',
    paramDefs: [
      { key: 'kind',  default: 0,    min: 0, max: 2, step: 1,    hint: '0 = sphere, 1 = box, 2 = torus.' },
      { key: 'size',  default: 0.80, min: 0.1, max: 4.0, step: 0.01, hint: 'Primitive radius / half-extent. Can be > 1 for a planet-scale sphere.' },
      { key: 'spin',  default: 0.30, min: 0, max: 3.0, step: 0.01,   hint: 'Rotation speed around the vertical axis. 0 freezes.' },
      { key: 'azimuth',    default: 0.65, min: 0, max: 1, step: 0.001, hint: 'Light direction around the horizon (0..1 = full turn).' },
      { key: 'elevation',  default: 0.70, min: 0, max: 1, step: 0.001, hint: 'Light height. 0.5 = on horizon, 1 = directly above.' },
      { key: 'R', default: 0.96, min: 0, max: 1, step: 0.001, color: 'tint' },
      { key: 'G', default: 0.86, min: 0, max: 1, step: 0.001, color: 'tint' },
      { key: 'B', default: 0.74, min: 0, max: 1, step: 0.001, color: 'tint' },
      { key: 'offset X', default: 0.0, min: -3, max: 3, step: 0.01, hint: 'Shift the shape horizontally in world space.' },
      { key: 'offset Y', default: 0.0, min: -3, max: 3, step: 0.01, hint: 'Shift the shape vertically. Positive = up (sun above horizon).' },
    ],
    sections: [
      { name: 'Shape',    from: 0, to: 2 },
      { name: 'Light',    from: 3, to: 4 },
      { name: 'Colour',   from: 5, to: 7 },
      { name: 'Position', from: 8, to: 9 },
    ],
    helpers: `
fn sd_sphere(p: vec3f, r: f32) -> f32 { return length(p) - r; }
fn sd_box(p: vec3f, b: vec3f) -> f32 {
  let d = abs(p) - b;
  return length(max(d, vec3f(0.0))) + min(max(d.x, max(d.y, d.z)), 0.0);
}
fn sd_torus(p: vec3f, t: vec2f) -> f32 {
  let q = vec2f(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}
fn rot_y(p: vec3f, a: f32) -> vec3f {
  let c = cos(a); let s = sin(a);
  return vec3f(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
}
fn scene_sdf(p_in: vec3f, kind: f32, size: f32, ang: f32, off: vec3f) -> f32 {
  let p = rot_y(p_in - off, ang);
  if (kind < 0.5) { return sd_sphere(p, size); }
  if (kind < 1.5) { return sd_box(p, vec3f(size * 0.85)); }
  return sd_torus(p, vec2f(size, size * 0.35));
}
fn scene_normal(p: vec3f, kind: f32, size: f32, ang: f32, off: vec3f) -> vec3f {
  let e = 0.002;
  let dx = scene_sdf(p + vec3f(e, 0.0, 0.0), kind, size, ang, off)
         - scene_sdf(p - vec3f(e, 0.0, 0.0), kind, size, ang, off);
  let dy = scene_sdf(p + vec3f(0.0, e, 0.0), kind, size, ang, off)
         - scene_sdf(p - vec3f(0.0, e, 0.0), kind, size, ang, off);
  let dz = scene_sdf(p + vec3f(0.0, 0.0, e), kind, size, ang, off)
         - scene_sdf(p - vec3f(0.0, 0.0, e), kind, size, ang, off);
  return normalize(vec3f(dx, dy, dz));
}
`,
    body: `
      let aspect = U.resolution.x / max(1.0, U.resolution.y);
      let sp = vec2f((uv.x * 2.0 - 1.0) * aspect, (uv.y * 2.0 - 1.0));
      let ray_origin = vec3f(0.0, 0.0, -3.2);
      let ray_dir = normalize(vec3f(sp.x, sp.y, 1.6));

      let kind = P.p0;
      let size = max(0.05, P.p1);
      let ang  = U.time * P.p2;
      let off  = vec3f(P.p8, P.p9, 0.0);

      var t = 0.0;
      var hit = false;
      for (var i = 0; i < 96; i = i + 1) {
        let pos = ray_origin + ray_dir * t;
        let d = scene_sdf(pos, kind, size, ang, off);
        if (d < 0.001) { hit = true; break; }
        if (t > 12.0) { break; }
        t = t + d;
      }
      if (!hit) { return prev_color; }

      let hp = ray_origin + ray_dir * t;
      let n  = scene_normal(hp, kind, size, ang, off);

      let az = P.p3 * 6.2831853;
      let el = (P.p4 - 0.5) * 3.1415926;
      let light_dir = normalize(vec3f(cos(az) * cos(el), sin(el), sin(az) * cos(el)));

      let lambert = max(0.0, dot(n, light_dir));
      let ambient = 0.18;
      let rim = pow(1.0 - max(0.0, dot(n, -ray_dir)), 3.0) * 0.25;
      let intensity = ambient + (1.0 - ambient) * lambert + rim;

      let col = vec3f(P.p5, P.p6, P.p7) * intensity;
      return vec4f(col, 1.0);
    `,
    explainer: {
      summary: 'Raymarches a 3D primitive into the canvas using a signed distance field. For every pixel: trace a ray from the camera, step along it until you hit a surface, compute a normal, shade with a directional light. Real 3D, all in a single fragment shader.',
      concept: 'Signed distance fields — describing 3D geometry by how close every point is to a surface.',
      tips: ['Stack Pixelate or CRT above this for ridiculous "3D in a shader" demos.', 'Set spin = 0 for a static pose. Higher = faster rotation.', 'Light azimuth + elevation move the directional light around the sphere — try azimuth 0.25 + elevation 0.8 for top-front light.'],
    },
    variants: [
      { name: 'Sphere',     params: [0, 0.80, 0.30, 0.65, 0.70, 0.96, 0.86, 0.74, 0, 0] },
      { name: 'Cube',       params: [1, 0.65, 0.40, 0.40, 0.65, 0.55, 0.70, 0.96, 0, 0] },
      { name: 'Torus',      params: [2, 0.75, 0.80, 0.70, 0.55, 0.96, 0.42, 0.55, 0, 0] },
      { name: 'Big sphere', params: [0, 1.30, 0.10, 0.25, 0.65, 0.96, 0.40, 0.40, 0, 0] },
      { name: 'Sun on horizon', params: [0, 3.00, 0.02, 0.50, 0.92, 1.0, 0.45, 0.18, 0, 2.5] },
    ],
  },

  bloom: {
    id: 'bloom',
    name: 'BLOOM',
    category: 'OPTICS',
    description: 'Extracts bright pixels, softens them across the neighbourhood, adds them back to glow.',
    paramDefs: [
      { key: 'threshold',  default: 0.65, min: 0, max: 1.5, step: 0.001, hint: 'Luminance above which a pixel starts contributing to bloom. Lower = more pixels glow.' },
      { key: 'intensity',  default: 1.20, min: 0, max: 4,   step: 0.01,  hint: 'How strongly the bloom adds back into the image.' },
      { key: 'radius',     default: 0.030, min: 0.002, max: 0.10, step: 0.001, hint: 'Bloom spread as a fraction of the canvas. Wider = softer / dreamier.' },
      { key: 'softness',   default: 0.15, min: 0, max: 0.5, step: 0.001, hint: 'How softly the bright/dim cutoff falls off around threshold.' },
      { key: 'R', default: 1.0, min: 0, max: 2, step: 0.001, color: 'tint' },
      { key: 'G', default: 1.0, min: 0, max: 2, step: 0.001, color: 'tint' },
      { key: 'B', default: 1.0, min: 0, max: 2, step: 0.001, color: 'tint' },
      { key: 'saturation', default: 1.0, min: 0, max: 2, step: 0.01, hint: 'Saturation of the bloom only. 0 = white glow, 1 = unchanged, 2 = punchy.' },
    ],
    sections: [
      { name: 'Bright pass', from: 0, to: 1 },
      { name: 'Spread',      from: 2, to: 3 },
      { name: 'Colour',      from: 4, to: 7 },
    ],
    helpers: `
fn b_luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.299, 0.587, 0.114));
}
fn b_bright_pass(c: vec3f, threshold: f32, soft: f32) -> vec3f {
  let l = b_luma(c);
  let factor = smoothstep(threshold - soft, threshold + soft, l);
  return c * factor;
}
`,
    body: `
      let threshold = P.p0;
      let intensity = max(0.0, P.p1);
      let radius = max(0.001, P.p2);
      let soft = max(0.0, P.p3);
      let tint = vec3f(P.p4, P.p5, P.p6);
      let sat = P.p7;

      // Aspect-corrected so the bloom disc stays circular in screen space.
      let aspect = U.resolution.y / max(1.0, U.resolution.x);
      let r_dir = vec2f(aspect, 1.0);

      let original = textureSample(prev_tex, prev_sampler, uv).rgb;

      var accum = vec3f(0.0);
      var w_sum = 0.0;
      let phi = 2.3999632;
      for (var i = 0; i < 18; i = i + 1) {
        let t = (f32(i) + 0.5) / 18.0;
        let r = sqrt(t);
        let theta = f32(i) * phi;
        let offset = vec2f(cos(theta), sin(theta)) * r * radius * r_dir;
        let suv = clamp(uv + offset, vec2f(0.0), vec2f(1.0));
        let s = textureSample(prev_tex, prev_sampler, suv).rgb;
        let bright = b_bright_pass(s, threshold, soft);
        let w = 1.0 - r * 0.65;
        accum = accum + bright * w;
        w_sum = w_sum + w;
      }
      let bloom_raw = accum / max(0.0001, w_sum);
      let bloom_luma = b_luma(bloom_raw);
      let bloom_sat = mix(vec3f(bloom_luma), bloom_raw, sat);
      let bloom = bloom_sat * tint * intensity;

      return vec4f(original + bloom, 1.0);
    `,
    explainer: {
      summary: 'Extracts pixels above a luminance threshold, smooths them across a disc-shaped neighbourhood, and adds the result back to the original. The "halo around bright things" effect — the single most-used post-processing pass in modern games and films.',
      concept: 'Selective convolution — filter only the parts of the image that pass a brightness test.',
      tips: ['Drop threshold below the brightest highlights to catch them; raise it to be selective.', 'For a sword/light/star to glow, push intensity 1.5-2.5 with radius 0.025-0.04.', 'Slightly warm tint (R 1.1, G 1.0, B 0.85) sells cinematic sun-bloom. Cool (R 0.85, G 0.95, B 1.1) gives moonlight.'],
    },
    variants: [
      { name: 'Subtle',     params: [0.80, 0.50, 0.020, 0.10, 1.00, 1.00, 1.00, 1.00, 0, 0, 0, 0] },
      { name: 'Default',    params: [0.65, 1.20, 0.030, 0.15, 1.00, 1.00, 1.00, 1.00, 0, 0, 0, 0] },
      { name: 'Hot',        params: [0.40, 2.20, 0.045, 0.20, 1.10, 1.00, 0.80, 1.10, 0, 0, 0, 0] },
      { name: 'Dreamy',     params: [0.50, 1.50, 0.060, 0.25, 0.95, 1.00, 1.10, 0.85, 0, 0, 0, 0] },
    ],
  },

  flare: {
    id: 'flare',
    name: 'FLARE',
    category: 'OPTICS',
    description: 'Anamorphic / star-flare streaks from bright pixels, with prismatic dispersion.',
    paramDefs: [
      { key: 'threshold',  default: 0.62, min: 0,     max: 1.5,   step: 0.001, hint: 'Luminance above which a pixel emits a streak. Lower = more pixels sparkle.' },
      { key: 'intensity',  default: 1.50, min: 0,     max: 4,     step: 0.01,  hint: 'How brightly each streak adds to the image.' },
      { key: 'length',     default: 0.20, min: 0.01,  max: 0.40,  step: 0.001, hint: 'Streak length as a fraction of the canvas.' },
      { key: 'softness',   default: 0.15, min: 0,     max: 0.5,   step: 0.001, hint: 'How softly the bright cutoff falls off around threshold.' },
      { key: 'arms',       default: 2,    min: 1,     max: 8,     step: 1,     hint: '1 = single anamorphic streak, 2 = + cross, 4 = 8-point camera star. Higher = more directions, slower.' },
      { key: 'angle',      default: 0,    min: 0,     max: 6.2832, step: 0.001, hint: 'Rotate the streak axes (radians).' },
      { key: 'chromatic',  default: 0.35, min: 0,     max: 1,     step: 0.001, hint: 'Prismatic dispersion — pushes R and B to different lengths along each streak.' },
      { key: 'R', default: 1.10, min: 0, max: 2, step: 0.001, color: 'tint' },
      { key: 'G', default: 1.05, min: 0, max: 2, step: 0.001, color: 'tint' },
      { key: 'B', default: 0.90, min: 0, max: 2, step: 0.001, color: 'tint' },
    ],
    sections: [
      { name: 'Bright pass', from: 0, to: 1 },
      { name: 'Shape',       from: 2, to: 5 },
      { name: 'Colour',      from: 6, to: 9 },
    ],
    helpers: `
fn fl_luma(c: vec3f) -> f32 {
  return dot(c, vec3f(0.299, 0.587, 0.114));
}
fn fl_bright_amt(c: vec3f, t: f32, s: f32) -> f32 {
  return smoothstep(t - s, t + s, fl_luma(c));
}
`,
    body: `
      let threshold = P.p0;
      let intensity = max(0.0, P.p1);
      let len = max(0.001, P.p2);
      let soft = max(0.0001, P.p3);
      let arms_f = max(1.0, P.p4);
      let arm_count = i32(min(arms_f, 8.0));
      let base_angle = P.p5;
      let chrom = clamp(P.p6, 0.0, 1.0);
      let tint = vec3f(P.p7, P.p8, P.p9);

      let aspect = U.resolution.y / max(1.0, U.resolution.x);
      let original = textureSample(prev_tex, prev_sampler, uv).rgb;
      let PI: f32 = 3.14159265;

      var accum = vec3f(0.0);
      var w_sum: f32 = 0.0;

      for (var a: i32 = 0; a < 8; a = a + 1) {
        if (a >= arm_count) { break; }
        let theta = base_angle + PI * f32(a) / f32(arm_count);
        let dir = vec2f(cos(theta) * aspect, sin(theta));

        for (var i: i32 = 1; i <= 10; i = i + 1) {
          let t = f32(i) / 10.0;
          let weight = 1.0 - t;

          let r_off = dir * t * len * (1.0 + chrom * 0.30);
          let g_off = dir * t * len;
          let b_off = dir * t * len * (1.0 - chrom * 0.30);

          let rp = textureSample(prev_tex, prev_sampler, clamp(uv + r_off, vec2f(0.0), vec2f(1.0))).rgb;
          let gp = textureSample(prev_tex, prev_sampler, clamp(uv + g_off, vec2f(0.0), vec2f(1.0))).rgb;
          let bp = textureSample(prev_tex, prev_sampler, clamp(uv + b_off, vec2f(0.0), vec2f(1.0))).rgb;
          let rn = textureSample(prev_tex, prev_sampler, clamp(uv - r_off, vec2f(0.0), vec2f(1.0))).rgb;
          let gn = textureSample(prev_tex, prev_sampler, clamp(uv - g_off, vec2f(0.0), vec2f(1.0))).rgb;
          let bn = textureSample(prev_tex, prev_sampler, clamp(uv - b_off, vec2f(0.0), vec2f(1.0))).rgb;

          let pos = vec3f(
            fl_bright_amt(rp, threshold, soft) * rp.r,
            fl_bright_amt(gp, threshold, soft) * gp.g,
            fl_bright_amt(bp, threshold, soft) * bp.b
          );
          let neg = vec3f(
            fl_bright_amt(rn, threshold, soft) * rn.r,
            fl_bright_amt(gn, threshold, soft) * gn.g,
            fl_bright_amt(bn, threshold, soft) * bn.b
          );

          accum = accum + (pos + neg) * weight;
          w_sum = w_sum + weight * 2.0;
        }
      }

      let streak = (accum / max(0.0001, w_sum)) * tint * intensity;
      return vec4f(original + streak, 1.0);
    `,
    explainer: {
      summary: 'Extracts bright pixels and stretches them along N straight axes — the anamorphic streak / lens-flare star you see when a camera lens points at a hot light. With prismatic chromatic dispersion, each streak fans red on one side and blue on the other.',
      concept: 'Directional convolution — like Bloom, but along axes instead of a disc. Per-channel sampling at different distances creates the rainbow split.',
      tips: ['Arms = 1 for a single horizontal anamorphic streak (J.J. Abrams Star Trek).', 'Arms = 2 for a + cross; arms = 4 for an 8-point camera-iris star.', 'Chromatic > 0.3 pushes R and B apart along each streak for rainbow dispersion.', 'Place AFTER Bloom — Bloom gives the soft halo, Flare gives sharp spikes on top.'],
    },
    variants: [
      { name: 'Anamorphic',   params: [0.65, 1.50, 0.25, 0.15, 1, 0,      0.20, 1.10, 1.00, 0.85, 0, 0] },
      { name: 'Cross',        params: [0.65, 1.40, 0.18, 0.12, 2, 0,      0.30, 1.10, 1.00, 0.90, 0, 0] },
      { name: '8-Point Star', params: [0.65, 1.30, 0.18, 0.12, 4, 0,      0.30, 1.10, 1.00, 0.90, 0, 0] },
      { name: 'Prism',        params: [0.55, 1.70, 0.22, 0.18, 2, 0.7854, 0.85, 1.20, 1.00, 0.80, 0, 0] },
    ],
  },

  noise: {
    id: 'noise',
    name: 'NOISE',
    category: 'PATTERN',
    description: 'Fractional Brownian Motion — stacked octaves of value noise for clouds, terrain, fog.',
    paramDefs: [
      { key: 'scale',     default: 4.0, min: 0.5, max: 24, step: 0.1, hint: 'How many cells of noise span the canvas. Higher = finer pattern.' },
      { key: 'octaves',   default: 4,   min: 1, max: 6, step: 1,      hint: 'How many noise layers to stack. More = more detail (and slower).' },
      { key: 'contrast',  default: 1.0, min: 0.2, max: 3, step: 0.01, hint: 'Sharpen or soften the noise around 0.5.' },
      { key: 'v mask',    default: 0.0, min: -1, max: 1, step: 0.01,  hint: 'Vertical bias. +1 concentrates at top (sky/clouds), -1 at bottom (terrain).' },
      { key: 'mix',       default: 1.0, min: 0, max: 1, step: 0.001,  hint: 'Blend with the layer beneath. 1 = full noise, 0 = pass through.' },
      { key: 'R', default: 0.20, min: 0, max: 1, step: 0.001, color: 'tint' },
      { key: 'G', default: 0.18, min: 0, max: 1, step: 0.001, color: 'tint' },
      { key: 'B', default: 0.12, min: 0, max: 1, step: 0.001, color: 'tint' },
    ],
    sections: [
      { name: 'Pattern', from: 0, to: 3 },
      { name: 'Mix',     from: 4, to: 4 },
      { name: 'Colour',  from: 5, to: 7 },
    ],
    helpers: `
fn n_hash21(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}
fn n_value(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = n_hash21(i + vec2f(0.0, 0.0));
  let b = n_hash21(i + vec2f(1.0, 0.0));
  let c = n_hash21(i + vec2f(0.0, 1.0));
  let d = n_hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn n_fbm(p_in: vec2f, octaves: i32) -> f32 {
  var v = 0.0;
  var amp = 0.5;
  var freq = 1.0;
  var p = p_in;
  for (var i = 0; i < octaves; i = i + 1) {
    v = v + amp * n_value(p * freq);
    freq = freq * 2.03;
    amp = amp * 0.5;
  }
  return v;
}
`,
    body: `
      let scale = max(0.5, P.p0);
      let oct = i32(clamp(P.p1, 1.0, 6.0));
      let contrast = max(0.1, P.p2);
      let v_bias = P.p3;
      let mix_amt = clamp(P.p4, 0.0, 1.0);
      let tint = vec3f(P.p5, P.p6, P.p7);

      let n_raw = n_fbm(uv * scale, oct);
      let n = clamp((n_raw - 0.5) * contrast + 0.5, 0.0, 1.0);

      var mask = 1.0;
      if (v_bias > 0.0) {
        mask = mix(1.0, smoothstep(0.0, 1.0, uv.y), v_bias);
      } else if (v_bias < 0.0) {
        mask = mix(1.0, smoothstep(0.0, 1.0, 1.0 - uv.y), -v_bias);
      }
      let val = n * mask;
      let noise_col = tint * val;
      return vec4f(mix(prev_color.rgb, noise_col, mix_amt), prev_color.a);
    `,
    explainer: {
      summary: 'Stacked octaves of smooth value noise (Fractional Brownian Motion). Each octave is the same noise pattern at double frequency and half amplitude — natural-looking turbulence at every scale.',
      concept: 'FBM — summing self-similar noise at multiple frequencies to fake natural complexity.',
      tips: ['Pair with Threshold below for crisp mountain silhouettes (set v mask = -0.7).', 'Set v mask = +0.5 for sky/cloud bands at top.', 'More octaves = more detail, but slower. 4 is usually enough.'],
    },
    variants: [
      { name: 'Plain',   params: [4,  4, 1.0, 0.0,  1.0, 0.70, 0.70, 0.70, 0, 0, 0, 0] },
      { name: 'Cloud',   params: [3,  5, 1.2, 0.5,  1.0, 0.95, 0.95, 0.95, 0, 0, 0, 0] },
      { name: 'Terrain', params: [6,  5, 1.6, -0.75, 1.0, 0.20, 0.14, 0.10, 0, 0, 0, 0] },
      { name: 'Static',  params: [16, 1, 1.0, 0.0,  1.0, 0.60, 0.60, 0.60, 0, 0, 0, 0] },
    ],
  },

  ascii: {
    id: 'ascii',
    name: 'ASCII',
    category: 'PATTERN',
    description: 'Resamples the image into real monospace characters from a luminance ramp. Optionally face-aware via MediaPipe FaceMesh — eyes, mouth, nose, and skin each get their own glyph family.',
    paramDefs: [
      { key: 'cell',     default: 10,    min: 4,    max: 48,  step: 1,    hint: 'Width of each character cell in screen pixels. Smaller = more legible, larger = chunkier glyphs.' },
      { key: 'aspect',   default: 1.6,   min: 0.8,  max: 2.4, step: 0.01, hint: 'Cell height as a multiple of width. Monospace glyphs are typically 1.5–1.8.' },
      { key: 'R',        default: 0.0,   min: 0,    max: 1,   step: 0.001, color: 'tint' },
      { key: 'G',        default: 1.0,   min: 0,    max: 1,   step: 0.001, color: 'tint' },
      { key: 'B',        default: 0.612, min: 0,    max: 1,   step: 0.001, color: 'tint' },
      { key: 'monochrome', default: 1.0, min: 0,    max: 1,   step: 0.001, hint: '0 = keep the source colour per cell. 1 = paint every glyph with the tint colour.' },
      { key: 'invert',   default: 0.0,   min: 0,    max: 1,   step: 0.001, hint: '0 = darks are blanks, lights are dense glyphs. 1 = reversed.' },
      { key: 'mix',      default: 1.0,   min: 0,    max: 1,   step: 0.001, hint: 'Blend the ASCII rendering over the source image.' },
      { key: 'face mode', default: 0.0,  min: 0,    max: 1,   step: 1,     hint: 'Off = single luminance ramp. On = pick glyph family per face region (needs webcam + FaceMesh).' },
      { key: 'face accent', default: 1.0, min: 0,   max: 1,   step: 0.001, hint: 'Brightness boost for facial features (eyes, mouth, eyebrows) when face mode is on. 0 = uniform, 1 = features pop.' },
      { key: 'depth mode', default: 0.0, min: 0,    max: 1,   step: 1,     hint: 'Boost foreground cells using Depth-Anything-V2 estimate. Needs webcam.' },
      { key: 'depth gain', default: 0.6, min: 0,    max: 1.5, step: 0.001, hint: 'How strongly closer cells get denser glyphs. Depth values come from a neural-net monocular depth model.' },
      { key: 'audio drive', default: 0.0, min: 0,   max: 1,   step: 0.001, hint: 'Bass shakes the cell size; the louder you talk, the chunkier the type.' },
    ],
    sections: [
      { name: 'Grid',  from: 0, to: 1 },
      { name: 'Tint',  from: 2, to: 5 },
      { name: 'Mix',   from: 6, to: 7 },
      { name: 'Face',  from: 8, to: 9 },
      { name: 'Depth', from: 10, to: 11 },
      { name: 'Audio', from: 12, to: 12 },
    ],
    body: `
      let audio_drive = clamp(P.p12, 0.0, 1.0);
      let audio_kick = 1.0 + audio_drive * U.audio_bass * 0.5;
      let cell_w = max(2.0, P.p0 * audio_kick);
      let cell_h = cell_w * max(0.4, P.p1);
      let tint = vec3f(P.p2, P.p3, P.p4);
      let monochrome = clamp(P.p5, 0.0, 1.0);
      let invert = clamp(P.p6, 0.0, 1.0);
      let mix_amt = clamp(P.p7, 0.0, 1.0);
      let face_mode = step(0.5, P.p8);
      let face_accent = clamp(P.p9, 0.0, 1.0);
      let depth_mode = step(0.5, P.p10);
      let depth_gain = clamp(P.p11, 0.0, 2.0);

      let px = uv * U.resolution;
      let cell_xy = floor(px / vec2f(cell_w, cell_h));
      let cell_origin = cell_xy * vec2f(cell_w, cell_h);
      let cell_center = cell_origin + vec2f(cell_w, cell_h) * 0.5;
      let sample_uv = clamp(cell_center / U.resolution, vec2f(0.0), vec2f(1.0));
      let src = textureSample(prev_tex, prev_sampler, sample_uv);
      var luma = dot(src.rgb, vec3f(0.2126, 0.7152, 0.0722));
      luma = mix(luma, 1.0 - luma, invert);

      // Region lookup — when face mode is off, row stays 0 (default luminance ramp).
      let region_val = textureSample(region_tex, prev_sampler, sample_uv).r;
      let region_id = clamp(round(region_val * 7.0), 0.0, 7.0);
      let row_idx = region_id * face_mode;
      // Brighten facial features so they read against skin.
      let is_feature = step(1.5, region_id);   // anything beyond skin
      luma = mix(luma, min(1.0, luma + 0.25), is_feature * face_accent * face_mode);
      // Depth: closer pixels (higher depth value) get denser glyphs.
      let depth_val = textureSample(depth_tex, prev_sampler, sample_uv).r;
      luma = mix(luma, min(1.0, luma + depth_val * depth_gain * 0.6), depth_mode);
      luma = clamp(luma, 0.0, 0.999);

      let atlas_dims = vec2f(textureDimensions(ascii_tex));
      let glyph_count = 16.0;
      let glyph_rows = 8.0;
      let glyph_w = atlas_dims.x / glyph_count;
      let glyph_h = atlas_dims.y / glyph_rows;
      let idx = floor(luma * glyph_count);

      let within = (px - cell_origin) / vec2f(cell_w, cell_h);
      let gx = clamp(within.x * glyph_w, 0.0, glyph_w - 1.0);
      let gy = clamp(within.y * glyph_h, 0.0, glyph_h - 1.0);
      let atlas_px = vec2u(
        u32(idx * glyph_w + gx),
        u32(row_idx * glyph_h + gy),
      );
      let glyph_mask = textureLoad(ascii_tex, atlas_px, 0).r;

      let cell_color = mix(src.rgb, tint, monochrome);
      let ink = cell_color * glyph_mask;
      let result = mix(prev_color.rgb, ink, mix_amt);
      return vec4f(result, prev_color.a);
    `,
    explainer: {
      summary: 'Divides the canvas into a grid of monospace cells. For each cell, samples the incoming brightness, picks a character from a luminance ramp (blank → dense), and stamps it down. Turn on face mode and the cells inside detected eyes, mouth, nose, and brows each draw from their own glyph family.',
      concept: 'Luminance-to-glyph mapping via a 2D atlas (16 levels × 8 families). Face mode samples a per-frame region map produced by MediaPipe FaceMesh — the same architecture serious CV pipelines use for landmark-aware effects.',
      tips: ['Pair with Threshold or Pixelate above to flatten the input first — fewer characters, cleaner read.', 'Drop monochrome to see the source colour shine through every glyph.', 'Bigger cells = more readable as text. Smaller cells = mosaic feel.', 'Face mode only works when a Webcam layer is in the stack — that feeds the landmark detector.'],
    },
    variants: [
      { name: 'Terminal',  params: [10, 1.7, 0.0,   1.0,   0.612, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 0.6, 0.0] },
      { name: 'Face',      params: [10, 1.7, 0.0,   1.0,   0.612, 1.0, 0.0, 1.0, 1.0, 1.0, 0.0, 0.6, 0.0] },
      { name: 'Neural',    params: [10, 1.7, 0.0,   1.0,   0.612, 1.0, 0.0, 1.0, 1.0, 1.0, 1.0, 0.7, 0.6] },
      { name: 'Newsprint', params: [8,  1.6, 0.96,  0.92,  0.86,  1.0, 1.0, 1.0, 0.0, 1.0, 0.0, 0.6, 0.0] },
      { name: 'Amber',     params: [12, 1.7, 1.0,   0.694, 0.196, 1.0, 0.0, 1.0, 0.0, 1.0, 0.0, 0.6, 0.0] },
      { name: 'Source',    params: [10, 1.6, 0.0,   1.0,   0.612, 0.0, 0.0, 1.0, 0.0, 1.0, 0.0, 0.6, 0.0] },
    ],
  },
  depth: {
    id: 'depth',
    name: 'DEPTH',
    category: 'OPTICS',
    description: 'Monocular depth from Depth-Anything-V2 (ONNX/WebGPU). Foregrounds the close, fades the far.',
    paramDefs: [
      { key: 'strength',  default: 0.85, min: 0,   max: 2,   step: 0.001, hint: 'How strongly the depth map shapes the image. 0 = passthrough, 1 = full depth-as-mask, 2 = punchy halo.' },
      { key: 'near boost', default: 0.6, min: 0,   max: 1.5, step: 0.001, hint: 'Brighten foreground (close = high depth value).' },
      { key: 'far fade',  default: 0.45, min: 0,   max: 1,   step: 0.001, hint: 'Darken background. Adds depth-of-field-ish separation.' },
      { key: 'mode',      default: 1.0,  min: 0,   max: 2,   step: 1,     hint: '0 = visualise raw depth, 1 = composite (boost/fade), 2 = chromatic depth (R for far, B for near).' },
      { key: 'mix',       default: 1.0,  min: 0,   max: 1,   step: 0.001, hint: 'Blend with the source.' },
    ],
    sections: [
      { name: 'Shape', from: 0, to: 2 },
      { name: 'Mode',  from: 3, to: 3 },
      { name: 'Mix',   from: 4, to: 4 },
    ],
    body: `
      let strength = clamp(P.p0, 0.0, 4.0);
      let near_boost = clamp(P.p1, 0.0, 2.0);
      let far_fade = clamp(P.p2, 0.0, 1.0);
      let mode = round(clamp(P.p3, 0.0, 2.0));
      let mix_amt = clamp(P.p4, 0.0, 1.0);

      let d_dims = vec2f(textureDimensions(depth_tex));
      if (d_dims.x < 2.0) {
        return prev_color;
      }
      let depth = textureSample(depth_tex, prev_sampler, uv).r;
      var col = prev_color.rgb;
      if (mode < 0.5) {
        // Raw visualisation — show the depth map directly.
        col = vec3f(depth);
      } else if (mode < 1.5) {
        // Composite: lift near, drop far.
        let lift = (depth - 0.5) * strength;
        col = col * (1.0 - far_fade * (1.0 - depth));
        col = col + vec3f(lift * near_boost);
      } else {
        // Chromatic split — far cools (blue), near warms (red).
        let warm = vec3f(1.0, 0.65, 0.4);
        let cool = vec3f(0.3, 0.55, 1.0);
        let tint = mix(cool, warm, depth);
        col = mix(col, col * tint * (0.6 + depth * 0.6), strength);
      }
      col = clamp(col, vec3f(0.0), vec3f(2.0));
      return vec4f(mix(prev_color.rgb, col, mix_amt), prev_color.a);
    `,
    explainer: {
      summary: 'Estimates a depth map from the previous layer using Depth-Anything-V2 (the 2024 SOTA monocular depth model), then uses it to shape the image — boost the foreground, fade the background, or split the palette warm/cool across depth.',
      concept: 'Neural-net inference (ONNX runtime, WebGPU backend) feeding a texture binding the shader samples like any other map. The same plumbing the FaceMesh layer uses for landmarks, but for full per-pixel depth.',
      tips: ['Needs a Webcam layer in the stack to feed the model. First load downloads ~80MB and caches in IndexedDB.', 'Pair with ASCII (Neural variant) so closer pixels get denser characters.', 'Mode 2 (chromatic) is the cinematic option — gives instant teal-and-orange.'],
    },
    variants: [
      { name: 'Composite',  params: [0.85, 0.6, 0.45, 1.0, 1.0] },
      { name: 'Raw',        params: [1.0,  0.0, 0.0,  0.0, 1.0] },
      { name: 'Teal/Orange', params: [1.2,  0.0, 0.0,  2.0, 1.0] },
      { name: 'Subtle',     params: [0.5,  0.3, 0.2,  1.0, 1.0] },
    ],
  },
  particles: {
    id: 'particles',
    name: 'PARTICLES',
    category: 'OPTICS',
    description: 'GPU compute-shader particles, attracted to the body silhouette, energized by audio bass. 4096 instanced glowing dots — real WebGPU compute, rarely used in browser art tools.',
    paramDefs: [
      { key: 'R',         default: 1.0,   min: 0, max: 1,    step: 0.001, color: 'tint' },
      { key: 'G',         default: 0.78,  min: 0, max: 1,    step: 0.001, color: 'tint' },
      { key: 'B',         default: 0.35,  min: 0, max: 1,    step: 0.001, color: 'tint' },
      { key: 'size',      default: 0.006, min: 0.001, max: 0.04, step: 0.0001, hint: 'Particle dot radius in UV units (0..1).' },
      { key: 'audio',     default: 1.0,   min: 0, max: 2,    step: 0.01,  hint: 'How much audio bass injects energy into particle velocities.' },
      { key: 'attract',   default: 0.6,   min: 0, max: 2,    step: 0.01,  hint: 'Pull toward the body-silhouette EDGE (SelfieSegmenter gradient). 0 = free drift, 2 = stuck to outline.' },
      { key: 'intensity', default: 1.4,   min: 0, max: 4,    step: 0.01,  hint: 'Brightness of the additive particle layer over what is below.' },
      { key: 'mix',       default: 1.0,   min: 0, max: 1,    step: 0.001, hint: 'Blend the particle field over the previous layer. Additive composite — 1 = full glow on top.' },
    ],
    sections: [
      { name: 'Tint', from: 0, to: 2 },
      { name: 'Field', from: 3, to: 5 },
      { name: 'Composite', from: 6, to: 7 },
    ],
    body: `
      let intensity = clamp(P.p6, 0.0, 6.0);
      let mix_amt = clamp(P.p7, 0.0, 1.0);
      let particles = textureSample(particles_tex, prev_sampler, uv).rgb;
      let composited = prev_color.rgb + particles * intensity;
      return vec4f(mix(prev_color.rgb, composited, mix_amt), prev_color.a);
    `,
    explainer: {
      summary: 'A real WebGPU compute shader runs every frame, updating 4096 particle positions in a storage buffer. Particles are attracted to the gradient of the body silhouette mask (so they flock to your outline), and audio bass injects energy. An instanced render pass draws each particle as an additive Gaussian dot into a 512² texture, which this layer samples.',
      concept: 'Compute shaders for art — almost nobody uses WebGPU compute artistically in browser. The pattern: storage buffer of particle state → @compute pass each frame → instanced @vertex pass writes to a texture → fragment layer composites. Genuinely 2026.',
      tips: ['Needs a Webcam layer for the body silhouette to attract to. Without it, particles drift freely.', 'Crank attract to 1.5+ for tight outline-glow; drop to 0 for free-drifting fireflies.', 'Pair with Power-On or CRT below for cinematic atmosphere.'],
    },
    variants: [
      { name: 'Warm halo', params: [1.0, 0.78, 0.35, 0.006, 1.0, 0.8,  1.4, 1.0] },
      { name: 'Cool mist', params: [0.45, 0.78, 1.0, 0.005, 0.6, 0.6, 1.2, 1.0] },
      { name: 'Fireflies', params: [1.0, 0.92, 0.55, 0.004, 1.2, 0.0, 1.0, 1.0] },
      { name: 'Outline',   params: [1.0, 1.0,  1.0, 0.004, 0.4, 1.6, 1.6, 1.0] },
    ],
  },
  aura: {
    id: 'aura',
    name: 'AURA',
    category: 'PATTERN',
    description: 'The flagship. Webcam + depth + face landmarks + audio + ASCII atlas, composited in one pass. You as ASCII against whatever is below; depth separates you from the world; edges glow with your voice.',
    paramDefs: [
      { key: 'cell',     default: 10,   min: 4,    max: 32,  step: 1,    hint: 'Width of each ASCII cell in pixels. Smaller = finer, larger = chunkier.' },
      { key: 'separation', default: 0.45, min: 0,  max: 1,   step: 0.001, hint: 'Depth cutoff between "you" (foreground) and the world (background). Lower = more of you, higher = tighter silhouette.' },
      { key: 'edge soft',  default: 0.10, min: 0.005, max: 0.4, step: 0.001, hint: 'How soft the boundary between you and the background is. 0 = sharp cutout, larger = fading halo.' },
      { key: 'edge glow',  default: 0.85, min: 0,  max: 3,   step: 0.01,  hint: 'Brightness of the chromatic edge glow at the silhouette boundary. Pulses with mic highs.' },
      { key: 'R',       default: 1.0,  min: 0,    max: 1,   step: 0.001, color: 'tint' },
      { key: 'G',       default: 0.85, min: 0,    max: 1,   step: 0.001, color: 'tint' },
      { key: 'B',       default: 0.55, min: 0,    max: 1,   step: 0.001, color: 'tint' },
      { key: 'face accent', default: 1.0, min: 0, max: 1.5, step: 0.001, hint: 'Brightness boost for eyes / mouth / brows so they read against skin.' },
      { key: 'audio',   default: 0.7,  min: 0,    max: 2,   step: 0.01,  hint: 'How much the mic drives face brightness (bass) and edge glow (highs). 0 = silent.' },
      { key: 'mix',     default: 1.0,  min: 0,    max: 1,   step: 0.001, hint: 'Blend with the underlying layer.' },
      { key: 'use depth', default: 1, min: 0,    max: 1,   step: 1,     hint: 'ON: silhouette uses Depth-Anything-V2 (full body, slow). OFF: silhouette uses FaceMesh face oval (face-only, fast).' },
    ],
    sections: [
      { name: 'Grid',     from: 0, to: 0 },
      { name: 'Silhouette', from: 1, to: 3 },
      { name: 'Tint',     from: 4, to: 7 },
      { name: 'Drive',    from: 8, to: 9 },
      { name: 'Mask',     from: 10, to: 10 },
    ],
    body: `
      let cell_w = max(2.0, P.p0);
      let cell_h = cell_w * 1.7;
      let face_threshold = clamp(P.p1, 0.0, 1.0);
      let edge_soft = clamp(P.p2, 0.005, 0.5);
      let edge_glow = clamp(P.p3, 0.0, 4.0);
      let tint = vec3f(P.p4, P.p5, P.p6);
      let face_accent = clamp(P.p7, 0.0, 2.0);
      let audio_drive = clamp(P.p8, 0.0, 3.0);
      let mix_amt = clamp(P.p9, 0.0, 1.0);
      let use_depth = step(0.5, P.p10);

      let px = uv * U.resolution;
      let cell_xy = floor(px / vec2f(cell_w, cell_h));
      let cell_origin = cell_xy * vec2f(cell_w, cell_h);
      let cell_center = cell_origin + vec2f(cell_w, cell_h) * 0.5;
      let sample_uv = clamp(cell_center / U.resolution, vec2f(0.0), vec2f(1.0));

      // Background = whatever layer is below (typically the Style/diffusion frame).
      let bg = prev_color.rgb;

      // Webcam sample (mirrored for selfie alignment).
      let cam_uv = vec2f(1.0 - sample_uv.x, sample_uv.y);
      let cam = textureSample(webcam_tex, prev_sampler, cam_uv).rgb;
      var luma = dot(cam, vec3f(0.2126, 0.7152, 0.0722));

      // Face region — selects glyph row + boosts feature brightness.
      let region_val = textureSample(region_tex, prev_sampler, sample_uv).r;
      let region_id = clamp(round(region_val * 7.0), 0.0, 7.0);
      let is_feature = step(1.5, region_id);
      luma = mix(luma, min(1.0, luma + 0.3), is_feature * face_accent);

      // Audio bass kicks face brightness.
      luma = luma + U.audio_bass * audio_drive * 0.18;
      luma = clamp(luma, 0.0, 0.999);

      // Sample the glyph atlas — region picks the row.
      let atlas_dims = vec2f(textureDimensions(ascii_tex));
      let glyph_count = 16.0;
      let glyph_rows = 8.0;
      let glyph_w = atlas_dims.x / glyph_count;
      let glyph_h = atlas_dims.y / glyph_rows;
      let idx = floor(luma * glyph_count);
      let within = (px - cell_origin) / vec2f(cell_w, cell_h);
      let gx = clamp(within.x * glyph_w, 0.0, glyph_w - 1.0);
      let gy = clamp(within.y * glyph_h, 0.0, glyph_h - 1.0);
      let atlas_px = vec2u(
        u32(idx * glyph_w + gx),
        u32(region_id * glyph_h + gy),
      );
      let glyph_mask = textureLoad(ascii_tex, atlas_px, 0).r;
      let fg = tint * glyph_mask;

      // Silhouette mask. With depth: smooth foreground/background via Depth-Anything-V2.
      // Without depth: full body mask from MediaPipe SelfieSegmenter (~5MB, GPU delegate, fast),
      // falling back to FaceMesh face oval if the segmenter hasn't returned yet.
      let depth_val = textureSample(depth_tex, prev_sampler, sample_uv).r;
      let depth_blend = smoothstep(face_threshold - edge_soft, face_threshold + edge_soft, depth_val);
      let body_val = textureSample(body_tex, prev_sampler, sample_uv).r;
      let region_blend = smoothstep(0.0, 0.12, region_val);
      let body_blend = max(smoothstep(0.4, 0.6, body_val), region_blend);
      let blend = mix(body_blend, depth_blend, use_depth);

      // Chromatic edge glow at the boundary (peaks where blend = 0.5).
      let edge = blend * (1.0 - blend) * 4.0;
      let chroma_warm = tint;
      let chroma_cool = vec3f(0.35, 0.7, 1.0);
      let chroma = mix(chroma_cool, chroma_warm, U.audio_bass);
      let glow = chroma * edge * edge_glow * (0.55 + U.audio_high * 1.6 * audio_drive);

      // Graceful fallback when no webcam: pass through prev_color.
      let cam_dims = vec2f(textureDimensions(webcam_tex));
      let has_cam = step(2.0, cam_dims.x);

      var composed = mix(bg, fg, blend * has_cam);
      composed = composed + glow * has_cam;

      return vec4f(mix(prev_color.rgb, composed, mix_amt), prev_color.a);
    `,
    explainer: {
      summary: 'One layer, four AI pipelines. Webcam pixel goes in; the layer asks Depth-Anything-V2 "how close is this pixel to the camera?", asks FaceMesh "is this an eye, a mouth, skin?", asks the audio analyser "what is the listener hearing right now?", and composites all of it as ASCII against whatever layer is below (typically Style — a diffusion-generated scene). The chromatic edge between you and the background pulses with your voice.',
      concept: 'A multimodal composite layer — read four side-channel textures + audio uniforms in a single fragment, decide foreground vs background via depth, glyph family via face landmarks, glyph density via luminance + audio, edge color via audio. The architectural payoff of having every ML pipeline available as a free-floating texture binding.',
      tips: ['Needs Webcam + Style layers earlier in the stack (the Aura preset bundles them).', 'Drop "separation" to make more of your body part of the ASCII; raise it to tighten to a head-and-shoulders silhouette.', 'Crank "edge glow" + "audio" for stadium energy. Drop both for a subdued portrait.', 'The tint colour drives both the ASCII characters AND warms the edge glow when bass hits.'],
    },
    variants: [
      { name: 'Warm depth', params: [10, 0.45, 0.10, 0.85, 1.0,  0.85, 0.55, 1.0, 0.7, 1.0, 1] },
      { name: 'Warm face',  params: [10, 0.45, 0.10, 0.85, 1.0,  0.85, 0.55, 1.0, 0.7, 1.0, 0] },
      { name: 'Cool',       params: [10, 0.50, 0.10, 1.10, 0.45, 0.78, 1.0,  1.0, 0.9, 1.0, 1] },
      { name: 'Bold',       params: [12, 0.40, 0.06, 1.30, 1.0,  0.4,  0.2,  1.2, 1.2, 1.0, 0] },
      { name: 'Subtle',     params: [8,  0.55, 0.18, 0.45, 0.9,  0.9,  0.85, 0.7, 0.3, 1.0, 0] },
    ],
  },
  style: {
    id: 'style',
    name: 'STYLE',
    category: 'BASE',
    description: 'Diffusion-generated scene from SDXL-Turbo. Regenerated every N seconds with a prompt preset. Runs in WebGPU; first load downloads ~1–2GB.',
    paramDefs: [
      { key: 'preset',    default: 0,    min: 0,   max: 7,   step: 1,     hint: '0 Cyberpunk · 1 Anime · 2 Oil · 3 Sketch · 4 Pixel · 5 Noir · 6 Forest · 7 Liquid.' },
      { key: 'interval',  default: 10,   min: 3,   max: 60,  step: 1,     hint: 'Snapshot mode: seconds between fresh generations. Ignored in stream mode.' },
      { key: 'seed',      default: 1,    min: 0,   max: 9999, step: 1,    hint: 'Random seed. Bump to get a different composition for the same prompt.' },
      { key: 'intensity', default: 0.85, min: 0,   max: 1.5, step: 0.001, hint: 'Brightness of the generated scene.' },
      { key: 'saturation', default: 1.0, min: 0,   max: 2,   step: 0.01,  hint: 'Punch the colour. 0 = grayscale, 2 = oversaturated.' },
      { key: 'mix',       default: 1.0,  min: 0,   max: 1,   step: 0.001, hint: 'Blend over the previous layer.' },
      { key: 'stream',    default: 0,    min: 0,   max: 1,   step: 1,     hint: 'OFF = snapshot every N seconds (text-to-image). ON = continuous img2img on your webcam (needs Webcam layer).' },
      { key: 'denoise',   default: 0.55, min: 0.1, max: 0.95, step: 0.01, hint: 'Stream mode strength. Low (0.2–0.4) preserves the webcam, high (0.7–0.9) hallucinates harder.' },
    ],
    sections: [
      { name: 'Prompt',  from: 0, to: 2 },
      { name: 'Look',    from: 3, to: 4 },
      { name: 'Mix',     from: 5, to: 5 },
      { name: 'Stream',  from: 6, to: 7 },
    ],
    body: `
      let intensity = clamp(P.p3, 0.0, 2.0);
      let saturation = clamp(P.p4, 0.0, 3.0);
      let mix_amt = clamp(P.p5, 0.0, 1.0);

      // Aspect-fit the square style texture into the canvas.
      let aspect = U.resolution.x / max(1.0, U.resolution.y);
      var su: vec2f;
      if (aspect >= 1.0) {
        let crop = (1.0 - 1.0 / aspect) * 0.5;
        su = vec2f(uv.x, crop + uv.y * (1.0 - 2.0 * crop));
      } else {
        let crop = (1.0 - aspect) * 0.5;
        su = vec2f(crop + uv.x * (1.0 - 2.0 * crop), uv.y);
      }
      var col = textureSample(style_tex, prev_sampler, su).rgb;
      col = col * intensity;
      let gray = dot(col, vec3f(0.299, 0.587, 0.114));
      col = mix(vec3f(gray), col, saturation);
      col = clamp(col, vec3f(0.0), vec3f(2.0));
      return vec4f(mix(prev_color.rgb, col, mix_amt), 1.0);
    `,
    explainer: {
      summary: 'Snapshot diffusion. The layer talks to SDXL-Turbo running in your browser via WebGPU (transformers.js). Every interval seconds it regenerates a 512×512 scene from a prompt preset and uploads it to the GPU. Other layers compose over the result.',
      concept: 'In-browser text-to-image diffusion. Honest about the limits — browser diffusion is ~2–5s per frame even on modern GPUs; this layer treats the model as a periodic snapshot generator, not a per-frame stylizer.',
      tips: ['First time you add this layer, expect a ~1–2GB model download (cached after). Watch the toast for "Diffusion ready".', 'Bump the seed to roll a new composition without changing the prompt.', 'Use as the base of a stack — composite Webcam → ASCII on top to get "your face as ASCII over an AI-imagined world."', 'Lower the interval to 4–6s if you have a beefy GPU. Otherwise leave at 10s.'],
    },
    variants: [
      { name: 'Cyberpunk',  params: [0, 10, 1, 0.95, 1.15, 1.0, 0, 0.55] },
      { name: 'Anime',      params: [1, 12, 1, 0.95, 1.0,  1.0, 0, 0.55] },
      { name: 'Oil',        params: [2, 14, 1, 0.85, 0.95, 1.0, 0, 0.55] },
      { name: 'Sketch',     params: [3, 14, 1, 0.95, 0.0,  1.0, 0, 0.55] },
      { name: 'Stream Anime',  params: [1, 10, 1, 0.95, 1.0,  1.0, 1, 0.5] },
      { name: 'Stream Oil',    params: [2, 10, 1, 0.9,  0.95, 1.0, 1, 0.55] },
      { name: 'Stream Cyber',  params: [0, 10, 1, 0.95, 1.15, 1.0, 1, 0.45] },
      { name: 'Stream Sketch', params: [3, 10, 1, 0.95, 0.0,  1.0, 1, 0.6] },
    ],
  },
  audio_pulse: {
    id: 'audio_pulse',
    name: 'AUDIO PULSE',
    category: 'OPTICS',
    description: 'Brightens the image with mic input. Bass kicks the centre, highs sparkle the edges.',
    paramDefs: [
      { key: 'gain',     default: 0.8, min: 0,   max: 3,   step: 0.01,  hint: 'Master volume → brightness multiplier.' },
      { key: 'bass',     default: 1.0, min: 0,   max: 2,   step: 0.01,  hint: 'How much bass (sub & low-mid bands) lifts a central glow.' },
      { key: 'high',     default: 1.0, min: 0,   max: 2,   step: 0.01,  hint: 'How much treble adds a fizzing edge highlight.' },
      { key: 'tint R',   default: 1.0, min: 0,   max: 1,   step: 0.001, color: 'pulse' },
      { key: 'tint G',   default: 1.0, min: 0,   max: 1,   step: 0.001, color: 'pulse' },
      { key: 'tint B',   default: 1.0, min: 0,   max: 1,   step: 0.001, color: 'pulse' },
      { key: 'mix',      default: 1.0, min: 0,   max: 1,   step: 0.001, hint: 'Blend with the source.' },
    ],
    sections: [
      { name: 'Drive', from: 0, to: 2 },
      { name: 'Tint',  from: 3, to: 5 },
      { name: 'Mix',   from: 6, to: 6 },
    ],
    body: `
      let gain = clamp(P.p0, 0.0, 4.0);
      let bass_amt = clamp(P.p1, 0.0, 4.0);
      let high_amt = clamp(P.p2, 0.0, 4.0);
      let tint = vec3f(P.p3, P.p4, P.p5);
      let mix_amt = clamp(P.p6, 0.0, 1.0);

      let centred = uv - 0.5;
      let r = length(centred);
      let bass_glow = exp(-r * r * 14.0) * U.audio_bass * bass_amt;
      let edge = smoothstep(0.35, 0.75, r);
      let high_sparkle = edge * U.audio_high * high_amt;
      let energy = (bass_glow + high_sparkle) * gain;
      let pulsed = prev_color.rgb + tint * energy;
      return vec4f(mix(prev_color.rgb, pulsed, mix_amt), prev_color.a);
    `,
    explainer: {
      summary: 'Sub-and-low-mid frequency energy lifts a central glow; treble fizzes around the perimeter. Reads as "the visual is breathing with you." Tap the mic icon (or any layer that calls enableAudio) to grant the browser permission.',
      concept: 'Web Audio AnalyserNode → 128 FFT bins → bass/mid/high uniforms. The shader is downstream of the analysis.',
      tips: ['Place at the end of the stack so the pulse rides over everything else.', 'Drop gain and crank bass for ambient breathing; reverse for sharp transients.', 'Combine with Power-on so the snap-to-on coincides with a beat.'],
    },
    variants: [
      { name: 'Breathing', params: [0.6, 1.2, 0.4, 1.0, 1.0, 1.0, 1.0] },
      { name: 'Hot',       params: [1.2, 1.5, 1.5, 1.0, 0.65, 0.3, 1.0] },
      { name: 'Cold',      params: [0.8, 0.6, 1.5, 0.45, 0.7, 1.0, 1.0] },
    ],
  },
  webcam: {
    id: 'webcam',
    name: 'WEBCAM',
    category: 'BASE',
    description: 'Live camera feed as the base layer. Permission requested when the layer is added. Mirrored horizontally for a natural selfie view.',
    paramDefs: [
      { key: 'mix',      default: 1.0, min: 0, max: 1,   step: 0.001, hint: 'Blend the camera feed over what was already there.' },
      { key: 'mirror',   default: 1.0, min: 0, max: 1,   step: 1,     hint: 'Flip horizontally so the image moves like a mirror.' },
      { key: 'contrast', default: 1.0, min: 0, max: 2,   step: 0.01,  hint: 'Punch the camera contrast before downstream layers see it.' },
      { key: 'gamma',    default: 1.0, min: 0.3, max: 2.5, step: 0.01, hint: 'Lift shadows (>1) or crush midtones (<1).' },
    ],
    body: `
      let dims = vec2f(textureDimensions(webcam_tex));
      if (dims.x < 2.0) {
        // No camera attached — soft placeholder so the stack stays alive.
        let p = uv - 0.5;
        let r = length(p);
        let pulse = 0.04 + 0.025 * sin(U.time * 1.4);
        let glow = exp(-r * r * 12.0) * pulse;
        return vec4f(mix(prev_color.rgb, vec3f(glow), clamp(P.p0, 0.0, 1.0)), 1.0);
      }
      let mirror = step(0.5, P.p1);
      let sample_x = mix(uv.x, 1.0 - uv.x, mirror);
      var col = textureSample(webcam_tex, prev_sampler, vec2f(sample_x, uv.y)).rgb;
      // Contrast around mid-gray, then gamma.
      let contrast = max(0.0, P.p2);
      col = (col - 0.5) * contrast + 0.5;
      let gamma = max(0.05, P.p3);
      col = pow(clamp(col, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / gamma));
      let mix_amt = clamp(P.p0, 0.0, 1.0);
      return vec4f(mix(prev_color.rgb, col, mix_amt), 1.0);
    `,
    explainer: {
      summary: 'Pipes a live webcam stream into the layer stack as a real-time texture. Once added, the renderer asks the browser for camera permission and feeds every frame into the rest of the pipeline.',
      concept: 'External image sources — getUserMedia + copyExternalImageToTexture every frame, sampled in WGSL like any other texture.',
      tips: ['Pair with ASCII (face mode on) for landmark-driven character art. The same camera frame also feeds MediaPipe FaceMesh.', 'Stack a Bloom or CRT above for a phosphor-monitor selfie.', 'Disable the layer (eye icon) to release the camera light.'],
    },
    variants: [
      { name: 'Full',     params: [1.0, 1.0, 1.0, 1.0] },
      { name: 'Punchy',   params: [1.0, 1.0, 1.3, 0.9] },
      { name: 'No mirror', params: [1.0, 0.0, 1.0, 1.0] },
    ],
  },
  video: {
    id: 'video',
    name: 'VIDEO',
    category: 'BASE',
    description: 'External video source — drop a file, paste a URL, or share a browser tab. Feeds the same texture and ML pipelines as the Webcam layer, so face mode / body silhouette / depth / diffusion all work.',
    paramDefs: [
      { key: 'mix',      default: 1.0, min: 0, max: 1,    step: 0.001, hint: 'Blend the video over what was already there.' },
      { key: 'mirror',   default: 0.0, min: 0, max: 1,    step: 1,     hint: 'Flip horizontally. Default off (video files are not mirrored like a selfie).' },
      { key: 'contrast', default: 1.0, min: 0, max: 2,    step: 0.01,  hint: 'Punch the input contrast before downstream layers see it.' },
      { key: 'gamma',    default: 1.0, min: 0.3, max: 2.5, step: 0.01, hint: 'Lift shadows (>1) or crush midtones (<1).' },
    ],
    body: `
      let dims = vec2f(textureDimensions(webcam_tex));
      if (dims.x < 2.0) {
        // No source yet — subtle diagonal stripe placeholder.
        let stripe = fract((uv.x + uv.y) * 8.0);
        let val = 0.04 + 0.02 * smoothstep(0.4, 0.6, stripe);
        return vec4f(mix(prev_color.rgb, vec3f(val), clamp(P.p0, 0.0, 1.0)), 1.0);
      }
      let mirror = step(0.5, P.p1);
      let sample_x = mix(uv.x, 1.0 - uv.x, mirror);
      var col = textureSample(webcam_tex, prev_sampler, vec2f(sample_x, uv.y)).rgb;
      let contrast = max(0.0, P.p2);
      col = (col - 0.5) * contrast + 0.5;
      let gamma = max(0.05, P.p3);
      col = pow(clamp(col, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / gamma));
      let mix_amt = clamp(P.p0, 0.0, 1.0);
      return vec4f(mix(prev_color.rgb, col, mix_amt), 1.0);
    `,
    explainer: {
      summary: 'Plays a video (dropped file, remote URL, or shared browser tab) into the layer stack as a texture. Behaves identically to the Webcam layer downstream — the same texture binding, the same FaceMesh + SelfieSegmenter passes, the same depth / diffusion pipelines.',
      concept: 'Any HTMLVideoElement is a valid source for copyExternalImageToTexture. The renderer picks the mode (file / URL / screen-capture) and the layer body samples the resulting texture.',
      tips: ['Drop an MP4 / WebM onto the canvas to load a local file.', 'For YouTube: share a browser tab via the "Screen capture" command — the pixels feed the shader in real time.', 'A remote URL only works if the host sends CORS headers. Most public CDNs do not.'],
    },
    variants: [
      { name: 'Full',      params: [1.0, 0.0, 1.0, 1.0] },
      { name: 'Mirror',    params: [1.0, 1.0, 1.0, 1.0] },
      { name: 'Punchy',    params: [1.0, 0.0, 1.3, 0.9] },
    ],
  },
  power_on: {
    id: 'power_on',
    name: 'POWER ON',
    category: 'OPTICS',
    description: 'CRT animation. Black snaps to a hot line, expands outward into the full image, holds, collapses back. Loops.',
    paramDefs: [
      { key: 'period',     default: 6.0, min: 1.5,  max: 16,  step: 0.1,   hint: 'Seconds for one full power-on/hold/off loop. Tune for a clean Twitter loop.' },
      { key: 'transition', default: 0.6, min: 0.1,  max: 2.5, step: 0.01,  hint: 'How long the reveal (and collapse) takes. Shorter = snappier, longer = lazy.' },
      { key: 'line glow',  default: 1.2, min: 0,    max: 3,   step: 0.01,  hint: 'Brightness of the hot horizontal beam that travels with the reveal edge.' },
      { key: 'edge soft',  default: 0.02, min: 0.002, max: 0.1, step: 0.001, hint: 'Softness of the reveal edge. 0 = razor-sharp line, larger = bloomy glow.' },
      { key: 'mix',        default: 1.0, min: 0,    max: 1,   step: 0.001, hint: 'Blend the power-on effect with the underlying layer.' },
    ],
    sections: [
      { name: 'Timing', from: 0, to: 1 },
      { name: 'Beam',   from: 2, to: 3 },
      { name: 'Mix',    from: 4, to: 4 },
    ],
    body: `
      let period = max(0.5, P.p0);
      let trans = clamp(P.p1, 0.05, period * 0.45);
      let glow_amt = max(0.0, P.p2);
      let edge_soft = clamp(P.p3, 0.001, 0.5);
      let mix_amt = clamp(P.p4, 0.0, 1.0);

      let t = U.time - period * floor(U.time / period);
      let hold = period - trans * 2.0;

      var phase: f32 = 0.0;
      if (t < trans) {
        phase = t / trans;
      } else if (t < trans + hold) {
        phase = 1.0;
      } else {
        phase = 1.0 - (t - trans - hold) / trans;
      }
      phase = clamp(phase, 0.0, 1.0);

      // smooth ease-out for a snappier reveal
      let extent = phase * phase * (3.0 - 2.0 * phase);

      let dist_from_center = abs(uv.y - 0.5) * 2.0;
      let reveal = 1.0 - smoothstep(extent - edge_soft, extent + edge_soft * 0.4, dist_from_center);

      // hot scanning beam at the leading edge, brightest mid-transition
      let line_dist = abs(dist_from_center - extent);
      let beam_intensity = phase * (1.0 - phase) * 4.0;
      let beam = exp(-line_dist * 200.0) * glow_amt * beam_intensity;

      let revealed = prev_color.rgb * reveal + vec3f(beam);
      let result = mix(prev_color.rgb, revealed, mix_amt);
      return vec4f(result, prev_color.a);
    `,
    explainer: {
      summary: 'Time-driven mask that mimics a CRT powering on: starts at a single horizontal hot line in the middle, blooms outward to reveal the full image, holds, then collapses back. Loops forever.',
      concept: 'Animated reveal via a time-driven distance threshold — `smoothstep(extent, ...)` against vertical distance from centre, where `extent` is a function of phase within the loop.',
      tips: ['Place at the very end of the stack so it animates whatever everything else has produced.', 'Short transition (0.3–0.6s) + medium period (4–8s) = perfect Twitter loop.', 'Crank line glow up for a more theatrical reveal.'],
    },
    variants: [
      { name: 'Snap',    params: [5.0, 0.4, 1.6, 0.015, 1.0] },
      { name: 'Steady',  params: [8.0, 0.8, 1.0, 0.025, 1.0] },
      { name: 'Slow',    params: [12.0, 1.2, 0.8, 0.04, 1.0] },
      { name: 'Once',    params: [60.0, 0.6, 1.4, 0.02, 1.0] },
    ],
  },
  bricks: {
    id: 'bricks',
    name: 'BRICKS',
    category: 'PATTERN',
    description: 'Samples the image into rectangular cells arranged in a brick pattern. Crank scale to zoom; the image becomes a wall.',
    paramDefs: [
      { key: 'scale',   default: 14,   min: 1,    max: 128, step: 1,     hint: 'Brick height in screen pixels. Larger = bigger, chunkier bricks. Acts like a zoom dial.' },
      { key: 'aspect',  default: 2.2,  min: 0.3,  max: 6,   step: 0.01,  hint: 'Width-to-height ratio of each brick. 1 = square tile, 2-3 = real brick.' },
      { key: 'stagger', default: 0.5,  min: 0,    max: 1,   step: 0.001, hint: 'How far alternate rows offset. 0 = grid, 0.5 = classic brick, 0.25 = quarter offset.' },
      { key: 'grout',   default: 0.06, min: 0,    max: 0.5, step: 0.001, hint: 'Mortar-line thickness as a fraction of cell width. 0 = no lines.' },
      { key: 'R', default: 0.05, min: 0, max: 1, step: 0.001, color: 'mortar' },
      { key: 'G', default: 0.05, min: 0, max: 1, step: 0.001, color: 'mortar' },
      { key: 'B', default: 0.06, min: 0, max: 1, step: 0.001, color: 'mortar' },
      { key: 'mix',     default: 1.0,  min: 0,    max: 1,   step: 0.001, hint: 'Blend with the source. 1 = full bricks, 0 = pass through.' },
    ],
    sections: [
      { name: 'Cell',   from: 0, to: 2 },
      { name: 'Mortar', from: 3, to: 6 },
      { name: 'Mix',    from: 7, to: 7 },
    ],
    body: `
      let scale = max(1.0, P.p0);
      let aspect_ratio = max(0.1, P.p1);
      let stagger = clamp(P.p2, 0.0, 1.0);
      let grout = clamp(P.p3, 0.0, 0.5);
      let mortar_color = vec3f(P.p4, P.p5, P.p6);
      let mix_amt = clamp(P.p7, 0.0, 1.0);

      let cw = scale * aspect_ratio;
      let ch = scale;

      let px = uv * U.resolution;
      let row = floor(px.y / ch);
      // even/odd parity — 0 for even rows, 1 for odd
      let parity = abs(row - 2.0 * floor(row * 0.5));
      let row_offset_px = parity * cw * stagger;

      let shifted_x = px.x + row_offset_px;
      let cell_x = floor(shifted_x / cw);

      // Centre of this brick cell in image pixels (unshift to map back)
      let cell_center_px = vec2f((cell_x + 0.5) * cw - row_offset_px, (row + 0.5) * ch);
      let cell_uv = clamp(cell_center_px / U.resolution, vec2f(0.0), vec2f(1.0));
      let cell_color = textureSample(prev_tex, prev_sampler, cell_uv).rgb;

      // Distance to nearest cell edge — for drawing the mortar lines.
      let lx = fract(shifted_x / cw);
      let ly = fract(px.y / ch);
      let edge_x = min(lx, 1.0 - lx);
      let edge_y = min(ly, 1.0 - ly);
      let edge = min(edge_x, edge_y);
      let mortar_mask = 1.0 - smoothstep(grout * 0.5, grout, edge);

      let bricked = mix(cell_color, mortar_color, mortar_mask);
      let result = mix(prev_color.rgb, bricked, mix_amt);
      return vec4f(result, prev_color.a);
    `,
    explainer: {
      summary: 'Discretises the image into rectangular cells laid out in a brick pattern — alternating rows are offset by a fraction of their width. Optional mortar lines fill the gaps between cells. Crank scale up and the image becomes a tiled wall; down and it returns to normal.',
      concept: 'Spatial discretisation with row offsetting — like Pixelate, but the cells are rectangular and every other row is shifted to break the grid.',
      tips: ['Set stagger = 0 for a square tile grid. 0.5 = classic running-bond brick. 0.25 = quarter-bond.', 'Drop grout to 0 for sharp edges with no mortar — just colour cells.', 'Pair with Bloom above for stained-glass cells that glow.', 'Pair with Threshold below to flatten the image into a limited palette first — extreme mosaic.'],
    },
    variants: [
      { name: 'Classic',       params: [14, 2.2, 0.5,  0.06, 0.05, 0.05, 0.06, 1.0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { name: 'Stained glass', params: [22, 1.6, 0.5,  0.10, 0.02, 0.03, 0.06, 1.0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { name: 'Mosaic tile',   params: [8,  1.0, 0.0,  0.05, 0.12, 0.12, 0.14, 1.0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { name: 'Subway',        params: [10, 2.5, 0.5,  0.04, 0.94, 0.94, 0.92, 1.0, 0, 0, 0, 0, 0, 0, 0, 0] },
      { name: 'No mortar',     params: [16, 2.0, 0.5,  0.00, 0.00, 0.00, 0.00, 1.0, 0, 0, 0, 0, 0, 0, 0, 0] },
    ],
  },
};

export function buildShader(def: LayerDef): string {
  return `struct Uniforms {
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
@group(0) @binding(0) var<uniform> U: Uniforms;
@group(0) @binding(1) var prev_tex: texture_2d<f32>;
@group(0) @binding(2) var prev_sampler: sampler;
struct Params {
  p0: f32, p1: f32, p2: f32, p3: f32,
  p4: f32, p5: f32, p6: f32, p7: f32,
  p8: f32, p9: f32, p10: f32, p11: f32,
  p12: f32, p13: f32, p14: f32, p15: f32,
};
@group(0) @binding(3) var<uniform> P: Params;
@group(0) @binding(4) var image_tex: texture_2d<f32>;
@group(0) @binding(5) var ascii_tex: texture_2d<f32>;
@group(0) @binding(6) var webcam_tex: texture_2d<f32>;
@group(0) @binding(7) var region_tex: texture_2d<f32>;
@group(0) @binding(8) var depth_tex: texture_2d<f32>;
@group(0) @binding(9) var style_tex: texture_2d<f32>;
@group(0) @binding(10) var body_tex: texture_2d<f32>;
@group(0) @binding(11) var particles_tex: texture_2d<f32>;

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4f {
  let x = f32(i32((vid << 1u) & 2u)) * 2.0 - 1.0;
  let y = f32(i32(vid & 2u)) * 2.0 - 1.0;
  return vec4f(x, y, 0.0, 1.0);
}

${def.helpers ?? ''}

fn layer(uv: vec2f, prev_color: vec4f) -> vec4f {
${def.body.trim().split('\n').map(l => '  ' + l).join('\n')}
}

@fragment
fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / U.resolution;
  let prev_color = textureSample(prev_tex, prev_sampler, uv);
  return layer(uv, prev_color);
}
`;
}

export const DEFAULT_STACK: LayerInstance[] = [
  instantiate('radial'),
  instantiate('crt'),
  instantiate('dither'),
];
