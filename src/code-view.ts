import { LAYER_DEFS, LayerInstance } from './layers';
import { highlightWgsl } from './learn-view';

export class CodeView {
  root: HTMLElement;
  private stack: LayerInstance[] = [];

  constructor(parent: HTMLElement) {
    this.root = parent;
    this.render();
  }

  setStack(stack: LayerInstance[]) {
    this.stack = stack;
    this.render();
  }

  private render() {
    if (this.stack.length === 0) {
      this.root.innerHTML = `
        <div class="learn-empty">
          <p class="learn-empty-line">Add a layer to see the generated WGSL.</p>
        </div>`;
      return;
    }
    const code = this.generate();
    this.root.innerHTML = `
      <div class="code-view">
        <div class="code-header">
          <span>WGSL · ${this.stack.length} layer${this.stack.length === 1 ? '' : 's'}</span>
          <button class="code-copy" type="button" data-tip="Copy code">Copy</button>
        </div>
        <pre class="code-pre">${highlightWgsl(code)}</pre>
      </div>`;
    const copyBtn = this.root.querySelector<HTMLButtonElement>('.code-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(code);
          copyBtn.textContent = 'Copied';
          setTimeout(() => (copyBtn.textContent = 'Copy'), 1100);
        } catch {}
      });
    }
  }

  private generate(): string {
    const prelude = `// ── shared prelude ──
struct Uniforms {
  resolution: vec2f,
  mouse: vec2f,
  time: f32,
  delta: f32,
  frame: f32,
};
@group(0) @binding(0) var<uniform> U: Uniforms;
@group(0) @binding(1) var prev_tex: texture_2d<f32>;
@group(0) @binding(2) var prev_sampler: sampler;

struct Params {
  p0: f32, p1: f32, p2: f32, p3: f32,
  p4: f32, p5: f32, p6: f32, p7: f32,
};
@group(0) @binding(3) var<uniform> P: Params;
`;

    const layerBlocks = this.stack.map((inst, i) => {
      const def = LAYER_DEFS[inst.defId];
      if (!def) return '';
      const num = String(i + 1).padStart(2, '0');
      const body = def.body
        .trim()
        .split('\n')
        .map((l) => l.replace(/^\s{4,}/, '  '))
        .join('\n');
      const paramComments = def.paramDefs.map((p, j) => {
        const v = inst.params[j];
        const st = p.step ?? 0.01;
        const dec = st >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(st)));
        return `//   P.p${j} = ${v.toFixed(dec)}  (${p.key})`;
      }).join('\n');
      const helpers = def.helpers ? `\n${def.helpers.trim()}\n` : '';
      return `// ── ${num} · ${def.name} (${def.category}) ──
${paramComments}${helpers}
fn layer_${num}_${def.id}(uv: vec2f, prev_color: vec4f) -> vec4f {
${body}
}`;
    }).join('\n\n');

    const pipelineCalls = this.stack.map((inst, i) => {
      const def = LAYER_DEFS[inst.defId];
      if (!def) return '';
      const num = String(i + 1).padStart(2, '0');
      const call = `layer_${num}_${def.id}(uv, c)`;
      return inst.enabled
        ? `  c = ${call};`
        : `  // c = ${call};  // disabled`;
    }).join('\n');

    const pipeline = `// ── pipeline composition ──
fn pipeline(uv: vec2f) -> vec4f {
  var c = vec4f(0.027, 0.024, 0.039, 1.0);  // coal base
${pipelineCalls}
  return c;
}

@fragment
fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / U.resolution;
  return pipeline(uv);
}`;

    return prelude + '\n' + layerBlocks + '\n\n' + pipeline;
  }
}
