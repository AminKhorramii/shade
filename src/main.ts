import './style.css';
import { Renderer, type CompileError } from './renderer';
import { LAYER_DEFS, LayerInstance, instantiate, nextUid } from './layers';
import { PRESETS, Preset, CATEGORY_ORDER, instantiatePreset } from './presets';
import { StackUI } from './stack-ui';
// import { StagesUI } from './stages-ui'; // dropped with tab UX
import { writeHash, readHash } from './share';
import { fail, tick, setMuted, isMuted } from './sound';
import { Palette } from './palette';
import { ICONS, iconForLayer } from './icons';
import { initTooltips } from './tooltip';
import { PixelInspector } from './inspector';
import { KeyboardHelp } from './help';
import { LearnView } from './learn-view';
// import { CodeView } from './code-view'; // dropped — code now in accordion per layer
import { Welcome } from './welcome';
import { makeDefaultImage, makeFootballImage } from './default-image';
import { toast } from './toast';
import { MaskOverlay } from './mask-overlay';

const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const stackHost = document.getElementById('stack-host') as HTMLElement;
const learnHost = document.getElementById('learn-host') as HTMLElement;
const presetRow = document.getElementById('preset-row') as HTMLElement;
const empty = document.getElementById('empty-state') as HTMLElement;
const emptyPresetsEl = document.getElementById('empty-presets') as HTMLElement;
const emptyBrowse = document.getElementById('empty-browse') as HTMLButtonElement;
const canvasLabel = document.getElementById('canvas-label') as HTMLElement;
const lblStatus = document.getElementById('lbl-status') as HTMLElement;
const lblRes = document.getElementById('lbl-res') as HTMLElement;
const lblFps = document.getElementById('lbl-fps') as HTMLElement;
const stackCount = document.getElementById('stack-count') as HTMLElement;
const stagesCount = document.getElementById('stages-count') as HTMLElement;
const kbdHint = document.getElementById('kbd-hint') as HTMLButtonElement;
const metaEl = document.getElementById('meta') as HTMLElement; void metaEl;
const lblPause = document.getElementById('lbl-pause') as HTMLButtonElement;
const canvasPane = canvas.parentElement as HTMLElement;

let stack: LayerInstance[] = readSaved() ?? instantiatePreset(PRESETS[0]);
let activePresetId: string | null = stackMatchesPreset();

const renderer = new Renderer();
const palette = new Palette();
const inspector = new PixelInspector();
const help = new KeyboardHelp();
const maskOverlay = new MaskOverlay(canvas, canvasPane, {
  onParamChange: (uid, idx, v) => {
    renderer.updateParam(uid, idx, v);
    const inst = stack.find((l) => l.uid === uid);
    if (inst) inst.params[idx] = v;
    activePresetId = null;
    renderPresetChips();
    learnView.syncValue(idx, v);
    scheduleSave();
  },
});
const learnView = new LearnView(learnHost, {
  onChange: (uid, idx, v) => {
    renderer.updateParam(uid, idx, v);
    const inst = stack.find((l) => l.uid === uid);
    if (inst) inst.params[idx] = v;
    activePresetId = null;
    renderPresetChips();
    if (inst) maskOverlay.update(inst);
    if (inst?.defId === 'style') syncStyleConfig();
    if (inst?.defId === 'aura' && idx === 10) syncDepthFromStack();
    if (inst?.defId === 'particles' && idx <= 5) syncParticleParams();
    scheduleSave();
  },
}, {
  onSwitchLayer: (uid) => {
    stackUI.setSelectedUid(uid);
  },
  onToggleLayer: (uid, enabled) => {
    const inst = stack.find((l) => l.uid === uid);
    if (!inst) return;
    inst.enabled = enabled;
    renderer.setEnabled(uid, enabled);
    stackUI.render(stack);
    activePresetId = null; renderPresetChips();
    if (inst.defId === 'webcam' || inst.defId === 'video') syncWebcamFromStack();
    if (inst.defId === 'audio_pulse') syncAudioFromStack();
    if (inst.defId === 'style') syncStyleFromStack();
    if (inst.defId === 'depth' || inst.defId === 'aura') syncDepthFromStack();
    if (inst.defId === 'particles') syncParticlesFromStack();
    learnView.setStack(stack);
    scheduleSave();
  },
});
const welcome = new Welcome();

const stackUI = new StackUI(stackHost, {
  onToggle: (uid, enabled) => {
    const inst = stack.find((l) => l.uid === uid);
    if (!inst) return;
    inst.enabled = enabled;
    renderer.setEnabled(uid, enabled);
    stackUI.render(stack);
    learnView.setStack(stack);
    activePresetId = null; renderPresetChips();
    if (inst.defId === 'webcam' || inst.defId === 'video') syncWebcamFromStack();
    if (inst.defId === 'audio_pulse') syncAudioFromStack();
    if (inst.defId === 'style') syncStyleFromStack();
    if (inst.defId === 'depth' || inst.defId === 'aura') syncDepthFromStack();
    if (inst.defId === 'particles') syncParticlesFromStack();
    scheduleSave();
  },
  onDelete: (uid) => {
    stack = stack.filter((l) => l.uid !== uid);
    activePresetId = null;
    applyStack();
  },
  onReset: (uid) => {
    const inst = stack.find((l) => l.uid === uid);
    if (!inst) return;
    const def = LAYER_DEFS[inst.defId];
    inst.params = new Array(8).fill(0);
    def.paramDefs.forEach((p, i) => (inst.params[i] = p.default));
    applyStack();
    flashMeta(`Reset · ${def.name}`);
  },
  onDuplicate: (uid) => {
    duplicateLayer(uid);
  },
  onReorderTo: (uid, beforeUid) => {
    const i = stack.findIndex((l) => l.uid === uid);
    if (i < 0) return;
    const [moving] = stack.splice(i, 1);
    if (beforeUid === null) stack.push(moving);
    else {
      const j = stack.findIndex((l) => l.uid === beforeUid);
      if (j < 0) stack.push(moving);
      else stack.splice(j, 0, moving);
    }
    activePresetId = null;
    applyStack();
  },
  onAdd: () => palette.open(''),
  onCountChange: (n) => { stackCount.textContent = String(n); },
  onPreview: (uid) => setPreview(uid),
  onSelect: (uid) => {
    learnView.setSelected(uid);
    syncMaskOverlay(uid);
  },
});

function syncMaskOverlay(uid: string | null) {
  if (!uid) { maskOverlay.hide(); return; }
  const inst = stack.find((l) => l.uid === uid);
  if (inst && inst.defId === 'liquid') maskOverlay.show(inst);
  else maskOverlay.hide();
}


function setPreview(uid: string | null) {
  renderer.setPreview(uid);
  if (uid) {
    const inst = stack.find((l) => l.uid === uid);
    canvasPane.classList.add('previewing');
    if (inst) {
      const idx = stack.findIndex((l) => l.uid === uid);
      lblStatus.textContent = `↳ ${LAYER_DEFS[inst.defId].name.toUpperCase()} · ${idx + 1}/${stack.length}`;
    }
  } else {
    canvasPane.classList.remove('previewing');
    lblStatus.textContent = renderer.isPaused() ? 'PAUSED' : 'LIVE';
  }
}

function stackMatchesPreset(): string | null {
  for (const p of PRESETS) {
    if (p.layers.length !== stack.length) continue;
    let ok = true;
    for (let i = 0; i < p.layers.length; i++) {
      if (p.layers[i].defId !== stack[i].defId) { ok = false; break; }
    }
    if (ok) return p.id;
  }
  return null;
}

function addLayer(defId: string) {
  stack.push(instantiate(defId));
  activePresetId = null;
  applyStack();
  flashMeta(`+ ${LAYER_DEFS[defId].name}`);
}

function duplicateLayer(uid: string) {
  const src = stack.find((l) => l.uid === uid);
  if (!src) return;
  const i = stack.findIndex((l) => l.uid === uid);
  const copy: LayerInstance = {
    uid: nextUid(),
    defId: src.defId,
    enabled: src.enabled,
    params: src.params.slice(),
  };
  stack.splice(i + 1, 0, copy);
  activePresetId = null;
  applyStack();
  stackUI.setSelectedUid(copy.uid);
  flashMeta(`Duplicated · ${LAYER_DEFS[src.defId].name}`);
}

let userImageLoaded = false;
let activeDefaultImage: 'portrait' | 'football' | null = 'portrait';

async function loadPreset(preset: Preset) {
  stack = instantiatePreset(preset);
  activePresetId = preset.id;
  applyStack();
  flashMeta(`Loaded · ${preset.name}`);

  // Auto-swap default image when the preset implies one — unless the user has loaded their own.
  if (userImageLoaded) return;
  const wantsFootball = preset.id === 'photo-terminal';
  const desired: 'portrait' | 'football' = wantsFootball ? 'football' : 'portrait';
  if (desired === activeDefaultImage) return;
  try {
    const img = desired === 'football' ? await makeFootballImage() : await makeDefaultImage();
    await renderer.setImage(img);
    activeDefaultImage = desired;
  } catch (e) {
    console.warn('default image swap failed', e);
  }
}

async function applyStack() {
  renderer.clearStages();
  stackUI.render(stack);
  learnView.setStack(stack);
  stagesCount.textContent = String(stack.length);
  renderPresetChips();
  renderTopbarDots();
  empty.classList.toggle('show', stack.length === 0);
  maskOverlay.hide();
  await renderer.setStack(stack);
  syncWebcamFromStack();
  syncDepthFromStack();
  syncAudioFromStack();
  syncStyleFromStack();
  syncParticlesFromStack();
  scheduleSave();
}

function syncWebcamFromStack() {
  const wantsWebcam = stack.some((l) => l.defId === 'webcam' && l.enabled);
  const wantsVideo  = stack.some((l) => l.defId === 'video'  && l.enabled);
  if (wantsWebcam && renderer.getVideoMode() !== 'webcam') {
    renderer.enableWebcam();
  } else if (!wantsWebcam && !wantsVideo && renderer.isVideoActive()) {
    renderer.disableVideoSource();
  }
  // If the user added a `video` layer with no source active yet, don't auto-prompt —
  // let the layer's fallback pattern show and the user pick from the palette / drop a file.
}

function syncAudioFromStack() {
  const wants = stack.some((l) => l.defId === 'audio_pulse' && l.enabled);
  if (wants && !renderer.isAudioEnabled()) {
    renderer.enableAudio();
  } else if (!wants && renderer.isAudioEnabled()) {
    renderer.disableAudio();
  }
}

function syncDepthFromStack() {
  const wantsDepthLayer = stack.some((l) => l.defId === 'depth' && l.enabled);
  const wantsAuraDepth = stack.some((l) => l.defId === 'aura' && l.enabled && (l.params[10] ?? 1) > 0.5);
  const wants = wantsDepthLayer || wantsAuraDepth;
  if (wants && !renderer.isDepthEnabled()) {
    renderer.enableDepth();
  } else if (!wants && renderer.isDepthEnabled()) {
    renderer.disableDepth();
  }
}

function syncParticlesFromStack() {
  const layer = stack.find((l) => l.defId === 'particles' && l.enabled);
  if (layer && !renderer.isParticlesEnabled()) {
    renderer.enableParticles().then(() => {
      syncParticleParams();
      refreshGpuSig();
    });
  } else if (!layer && renderer.isParticlesEnabled()) {
    renderer.disableParticles();
    refreshGpuSig();
  } else if (layer) {
    syncParticleParams();
    refreshGpuSig();
  }
}

function syncParticleParams() {
  const layer = stack.find((l) => l.defId === 'particles' && l.enabled);
  if (!layer) return;
  const [r, g, b, size, audio, attract] = layer.params;
  renderer.setParticleParams(r, g, b, size, audio, attract);
}

function syncStyleFromStack() {
  const wants = stack.some((l) => l.defId === 'style' && l.enabled);
  if (wants && !renderer.isDiffusionEnabled()) {
    renderer.enableDiffusion();
    syncStyleConfig();
  } else if (!wants && renderer.isDiffusionEnabled()) {
    renderer.disableDiffusion();
  } else if (wants) {
    syncStyleConfig();
  }
}

function syncStyleConfig() {
  const layer = stack.find((l) => l.defId === 'style' && l.enabled);
  if (!layer) return;
  const [promptIdx, intervalSec, seed, , , , streamFlag, strength] = layer.params;
  renderer.setStyleConfig(promptIdx, intervalSec, seed, streamFlag > 0.5, strength);
}

function renderPresetChips() {
  const sorted = [...PRESETS].sort((a, b) =>
    CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category),
  );
  presetRow.innerHTML = sorted.map((p) => {
    const strip = p.swatches.slice(0, 5).map((s) => `<span style="background:${s}"></span>`).join('');
    const active = p.id === activePresetId ? ' active' : '';
    return `<button class="preset-chip${active}" data-id="${p.id}" data-tip="${escapeAttr(p.tagline)}">
      <div class="preset-chip-strip">${strip}</div>
      <div class="preset-chip-name">${p.name}</div>
    </button>`;
  }).join('');
  presetRow.querySelectorAll<HTMLButtonElement>('.preset-chip').forEach((btn) => {
    btn.onclick = () => {
      const p = PRESETS.find((x) => x.id === btn.dataset.id);
      if (!p) return;
      btn.classList.add('pulsing');
      setTimeout(() => btn.classList.remove('pulsing'), 380);
      loadPreset(p);
    };
  });
  // smooth-scroll active chip into view
  const activeBtn = presetRow.querySelector<HTMLElement>('.preset-chip.active');
  if (activeBtn) {
    activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
}

function escapeAttr(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function renderEmptyPresetCTAs() {
  const featuredIds = ['hero', 'glass', 'velvet'];
  const picks = featuredIds
    .map((id) => PRESETS.find((p) => p.id === id))
    .filter((p): p is Preset => !!p);
  emptyPresetsEl.innerHTML = picks.map((p) => {
    const strip = p.swatches.slice(0, 5).map((s) => `<span style="background:${s}"></span>`).join('');
    return `<button class="empty-preset" data-id="${p.id}">
      <div class="empty-preset-strip">${strip}</div>
      <div class="empty-preset-name">${p.name}</div>
      <div class="empty-preset-tagline">${escapeAttr(p.tagline)}</div>
      ${p.useFor ? `<div class="empty-preset-use">${escapeAttr(p.useFor.split(' · ')[0])}</div>` : ''}
    </button>`;
  }).join('');
  emptyPresetsEl.querySelectorAll<HTMLButtonElement>('.empty-preset').forEach((btn) => {
    btn.onclick = () => {
      const p = PRESETS.find((x) => x.id === btn.dataset.id);
      if (p) loadPreset(p);
    };
  });
}

function renderTopbarDots() {
  // dots moved with the topbar Presets button removal; keep as no-op for compatibility
}

function readSaved(): LayerInstance[] | null {
  const s = readHash();
  if (!s) return null;
  try {
    const arr = JSON.parse(s) as Array<{ d: string; e?: boolean; p: number[] }>;
    return arr.map((o) => ({
      uid: nextUid(),
      defId: o.d,
      enabled: o.e !== false,
      params: o.p.slice(0, 16).concat(Array(Math.max(0, 16 - o.p.length)).fill(0)),
    }));
  } catch { return null; }
}

let saveTimer: number | null = null;
function scheduleSave() {
  if (saveTimer != null) clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const json = JSON.stringify(stack.map((l) => ({ d: l.defId, e: l.enabled, p: l.params })));
    writeHash(json);
  }, 240);
}

function save() {
  if (saveTimer != null) { clearTimeout(saveTimer); saveTimer = null; }
  const json = JSON.stringify(stack.map((l) => ({ d: l.defId, e: l.enabled, p: l.params })));
  writeHash(json);
  tick();
  const kb = (location.href.length / 1024).toFixed(2);
  flashMeta(`Saved · ${kb} KB`);
}

function togglePause() {
  const p = !renderer.isPaused();
  renderer.setPaused(p);
  canvasPane.classList.toggle('paused', p);
  lblPause.innerHTML = p
    ? `<svg viewBox="0 0 16 16" fill="currentColor" stroke="none"><path d="M5 4 L12 8 L5 12 Z"/></svg>`
    : `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="4" x2="6" y2="12"/><line x1="10" y1="4" x2="10" y2="12"/></svg>`;
  if (!canvasPane.classList.contains('previewing')) {
    lblStatus.textContent = p ? 'PAUSED' : 'LIVE';
  }
  syncNavIcons();
  flashMeta(p ? 'Paused' : 'Resumed');
}

function flashMeta(s: string) {
  toast(s);
}

async function copyLink() {
  save();
  try { await navigator.clipboard.writeText(location.href); } catch {}
  flashMeta('Link copied');
}

function clearStack() {
  stack = [];
  activePresetId = null;
  applyStack();
}

async function exportPNG() {
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
  canvas.toBlob((blob) => {
    if (!blob) { toast('Export failed', { tone: 'danger' }); return; }
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fname = `shade-${ts}.png`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported · ${fname}`, { tone: 'accent' });
  }, 'image/png');
}

function toggleMute() {
  const m = !isMuted();
  setMuted(m);
  syncNavIcons();
  flashMeta(m ? 'Silenced' : 'Audible');
}

/* ─── Palette: featured first, then grouped by category ─── */
const featured = PRESETS.filter((p) => p.featured);
const rest = PRESETS.filter((p) => !p.featured).sort((a, b) =>
  CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category),
);
const ordered = [
  ...featured.map((p) => ({ p, group: 'FEATURED' })),
  ...rest.map((p) => ({ p, group: 'PRESET · ' + p.category })),
];
for (const { p, group } of ordered) {
  const stripIcon = `<span style="display:grid;grid-auto-flow:column;grid-auto-columns:1fr;width:100%;height:100%;gap:1px">${p.swatches.slice(0, 5).map((s) => `<span style="background:${s}"></span>`).join('')}</span>`;
  palette.register({
    id: 'preset-' + p.id,
    group,
    label: p.name,
    icon: stripIcon,
    hint: '↩',
    preview: {
      swatches: p.swatches,
      description: p.tagline,
      useFor: p.useFor,
      tags: p.tags,
      meta: `${p.layers.length} layers · ${p.layers.map((l) => LAYER_DEFS[l.defId]?.name ?? '?').join(' → ')}`,
      actionHint: 'Apply preset',
    },
    run: () => loadPreset(p),
  });
}

const byCategory: Record<string, string[]> = {};
for (const id of Object.keys(LAYER_DEFS)) {
  const cat = LAYER_DEFS[id].category;
  (byCategory[cat] ??= []).push(id);
}
const LAYER_CATEGORY_ORDER = ['BASE', 'COLOR', 'PATTERN', 'OPTICS', 'GRAIN'];
for (const cat of LAYER_CATEGORY_ORDER) {
  const ids = byCategory[cat] || [];
  for (const id of ids) {
    const def = LAYER_DEFS[id];
    palette.register({
      id: 'add-' + id,
      group: 'ADD LAYER · ' + cat,
      label: `Add ${def.name}`,
      icon: iconForLayer(id),
      preview: {
        description: def.description,
        meta: `${def.paramDefs.length} parameters · ${def.category}`,
        actionHint: 'Press ↩ to append',
      },
      run: () => addLayer(id),
    });
  }
}
palette.register({ id: 'save',  group: 'FILE', label: 'Save to URL',     hint: '⌘S', icon: ICONS.preset, run: save });
palette.register({ id: 'link',  group: 'FILE', label: 'Copy Share Link', hint: '⌘L', icon: ICONS.duplicate, run: copyLink });
palette.register({ id: 'reset', group: 'FILE', label: 'Reset to Default Stack', icon: ICONS.reset, run: () => loadPreset(PRESETS[0]) });
palette.register({ id: 'clear', group: 'FILE', label: 'Clear Stack', icon: ICONS.trash, run: clearStack });
palette.register({ id: 'export', group: 'FILE', label: 'Export Canvas as PNG', hint: '⌘E', icon: ICONS.duplicate, run: exportPNG });
palette.register({
  id: 'video-url',
  group: 'FILE',
  label: 'Video · Load from URL',
  icon: ICONS.video,
  run: async () => {
    const url = window.prompt('MP4 / WebM URL (host must send CORS headers):');
    if (!url) return;
    const ok = await renderer.enableVideoUrl(url.trim());
    if (ok) flashMeta('Video loaded');
    else flashMeta('URL load failed · likely CORS');
  },
});
palette.register({
  id: 'video-screen',
  group: 'FILE',
  label: 'Video · Capture a browser tab',
  icon: ICONS.video,
  run: async () => {
    const ok = await renderer.enableScreenCapture();
    if (ok) flashMeta('Screen capture · pick the YouTube / video tab');
  },
});
palette.register({ id: 'mute', group: 'SETTINGS', label: 'Toggle Audible / Silenced', run: toggleMute });
palette.register({ id: 'pause', group: 'SETTINGS', label: 'Toggle Pause Time', hint: 'P', run: togglePause });
palette.register({ id: 'help', group: 'SETTINGS', label: 'Show Keyboard Shortcuts', hint: '⌘/', run: () => help.open() });

renderer.on('errors', (errors: CompileError[]) => {
  const n = errors.length;
  if (n === 0) {
    canvasLabel.classList.remove('err');
    lblStatus.textContent = canvasPane.classList.contains('previewing') ? lblStatus.textContent : (renderer.isPaused() ? 'PAUSED' : 'LIVE');
  } else {
    canvasLabel.classList.add('err');
    lblStatus.textContent = `${n} ERR`;
    console.warn('layer compile errors', errors);
  }
});

renderer.on('status', (s) => {
  if (s === 'live') empty.classList.remove('show');
});

renderer.on('fps', (f) => {
  lblFps.textContent = `${f.toFixed(0)} FPS`;
  lblRes.textContent = `${canvas.width} × ${canvas.height}`;
});

// Inspector signal strip: per-pipeline live status dots at the bottom of the panel.
function setSig(key: string, state: 'off' | 'on' | 'loading') {
  const el = document.querySelector(`.sig[data-key="${key}"]`);
  if (!el) return;
  el.classList.toggle('on', state === 'on');
  el.classList.toggle('loading', state === 'loading');
}

renderer.on('webcam', (s) => {
  if (s === 'enabled') toast('Camera live · FaceMesh loading…', { tone: 'accent' });
  else if (s === 'denied') toast('Camera permission denied', { tone: 'danger' });
  else if (s === 'unsupported') toast('Webcam not supported in this browser', { tone: 'danger' });
  setSig('cam',  s === 'enabled' ? 'on' : 'off');
  setSig('face', s === 'enabled' ? 'on' : 'off');
});

renderer.on('video', (s) => {
  if (s === 'file')   toast('Video file loaded', { tone: 'accent' });
  else if (s === 'url')    toast('Video URL loaded', { tone: 'accent' });
  else if (s === 'screen') toast('Screen capture live — FaceMesh loading', { tone: 'accent' });
  else if (s === 'denied') toast('Screen share denied', { tone: 'danger' });
  else if (s === 'cors')   toast('Video URL blocked by CORS', { tone: 'danger' });
  else if (s === 'failed') toast('Video failed to load', { tone: 'danger' });
  else if (s === 'unsupported') toast('Screen capture not supported', { tone: 'danger' });
  const live = s === 'file' || s === 'url' || s === 'screen';
  setSig('cam',  live ? 'on' : 'off');
  setSig('face', live ? 'on' : 'off');
});

renderer.on('depth', (s) => {
  if (s === 'ready') toast('Depth-Anything-V2 ready · WebGPU', { tone: 'accent' });
  else if (s === 'failed') toast('Depth model failed to load', { tone: 'danger' });
  if (s === 'ready') setSig('depth', 'on');
  else if (s === 'loading') setSig('depth', 'loading');
  else setSig('depth', 'off');
});

renderer.on('audio', (s) => {
  if (s === 'enabled') toast('Mic live · audio reactive', { tone: 'accent' });
  else if (s === 'denied') toast('Mic permission denied', { tone: 'danger' });
  setSig('mic', s === 'enabled' ? 'on' : 'off');
});

renderer.on('diffusion', (s) => {
  if (s === 'loading') toast('SDXL-Turbo loading · first run downloads ~1.5GB', { tone: 'accent' });
  else if (s === 'ready') toast('Diffusion ready · generating first frame', { tone: 'accent' });
  else if (s === 'generating') toast('Diffusion generating…', { tone: 'accent' });
  else if (s === 'rendered') toast('Diffusion frame rendered', { tone: 'accent' });
  else if (s === 'failed') toast('Diffusion failed · check console', { tone: 'danger' });
  if (s === 'ready' || s === 'rendered') setSig('diff', 'on');
  else if (s === 'loading' || s === 'generating') setSig('diff', 'loading');
  else setSig('diff', 'off');
});

// GPU compute (particle system) lights when the particles layer is enabled.
function refreshGpuSig() { setSig('gpu', renderer.isParticlesEnabled() ? 'on' : 'off'); }

kbdHint.addEventListener('click', () => palette.open(''));
emptyBrowse.addEventListener('click', () => palette.open(''));
lblPause.addEventListener('click', () => togglePause());

// ─── Drag-drop image onto canvas ─── //
async function loadImageFile(file: File) {
  if (!file.type.startsWith('image/')) return;
  try {
    const bitmap = await createImageBitmap(file);
    await renderer.setImage(bitmap);
    userImageLoaded = true;
    activeDefaultImage = null;
    flashMeta(`Image loaded · ${file.name}`);
    canvasPane.classList.add('has-image');
  } catch (err) {
    console.error('image load failed', err);
    flashMeta('Image load failed');
  }
}
canvasPane.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  canvasPane.classList.add('drag-over');
});
canvasPane.addEventListener('dragleave', (e) => {
  if (!canvasPane.contains(e.relatedTarget as Node)) {
    canvasPane.classList.remove('drag-over');
  }
});
canvasPane.addEventListener('drop', async (e) => {
  e.preventDefault();
  canvasPane.classList.remove('drag-over');
  const file = e.dataTransfer?.files[0];
  if (!file) return;
  if (file.type.startsWith('video/')) {
    const ok = await renderer.enableVideoFile(file);
    if (ok) flashMeta(`Video loaded · ${file.name}`);
    else flashMeta('Video load failed');
  } else if (file.type.startsWith('image/')) {
    await loadImageFile(file);
  }
});

// ─── Pixel inspector — hover canvas for live colour ─── //
let lastInspect = 0;
canvas.addEventListener('pointerenter', () => inspector.show());
canvas.addEventListener('pointerleave', () => inspector.hide());
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0) return;
  const px = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
  const py = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
  inspector.setPosition(e.clientX, e.clientY);
  const now = performance.now();
  if (now - lastInspect < 90) return;
  lastInspect = now;
  renderer.requestPixelRead(px, py, (rgb) => inspector.update(px, py, rgb));
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  const target = e.target as HTMLElement;
  const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
  if (e.key === 'Escape' && help.isOpen()) { e.preventDefault(); help.close(); return; }
  if ((e.metaKey || e.ctrlKey) && k === 'k') { e.preventDefault(); palette.toggle(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key === '/') { e.preventDefault(); help.toggle(); return; }
  if (inField) return;
  if ((e.metaKey || e.ctrlKey) && k === 's') { e.preventDefault(); save(); }
  if ((e.metaKey || e.ctrlKey) && e.shiftKey && k === 'q') { e.preventDefault(); toggleMute(); }
  if ((e.metaKey || e.ctrlKey) && k === 'l') { e.preventDefault(); copyLink(); }
  if ((e.metaKey || e.ctrlKey) && k === 'e') { e.preventDefault(); exportPNG(); }
  if ((e.metaKey || e.ctrlKey) && k === 'd' && !e.shiftKey) {
    e.preventDefault();
    const sel = stackUI.getSelectedUid();
    if (sel) duplicateLayer(sel);
  }
  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && k === 'p') { e.preventDefault(); togglePause(); }
  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && k === 'f') { e.preventDefault(); toggleFocus(); }
  // Layer step navigation
  if (!e.metaKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    if (stack.length === 0) return;
    e.preventDefault();
    const cur = stackUI.getSelectedUid();
    const curIdx = cur ? stack.findIndex((l) => l.uid === cur) : -1;
    let nextIdx = curIdx === -1
      ? 0
      : (e.key === 'ArrowDown' ? curIdx + 1 : curIdx - 1);
    nextIdx = (nextIdx + stack.length) % stack.length;
    stackUI.setSelectedUid(stack[nextIdx].uid);
  }
  if (e.key === 'Escape' && focusMode) { e.preventDefault(); toggleFocus(); }
  if ((e.metaKey || e.ctrlKey) && k === '.') { e.preventDefault(); toggleFocus(); }
  if ((e.metaKey || e.ctrlKey) && k === 'i') { e.preventDefault(); setInspectorCollapsed(!mainGrid.classList.contains('inspector-collapsed')); }
});

initTooltips();
kbdHint.dataset.tip = 'Open command palette';
lblPause.dataset.tip = 'Pause time · P';

// ─── Nav rail ───
const navBtn = (id: string, icon: string, onClick: () => void) => {
  const btn = document.getElementById(id) as HTMLButtonElement;
  btn.innerHTML = icon;
  btn.addEventListener('click', onClick);
  return btn;
};
const navPauseBtn = navBtn('nav-pause', ICONS.nav_pause, () => togglePause());
const navAudioBtn = navBtn('nav-audio', ICONS.nav_audio_on, () => toggleMute());
navBtn('nav-help', ICONS.nav_help, () => help.open());
navBtn('nav-focus', ICONS.nav_focus, () => toggleFocus());

// ─── Inspector resize + collapse ───
const mainGrid = document.getElementById('main-grid') as HTMLElement;
const inspectorResize = document.getElementById('inspector-resize') as HTMLElement;
const inspectorCollapse = document.getElementById('inspector-collapse') as HTMLButtonElement;
const INSPECTOR_KEY = 'shade:inspector';

(function restoreInspectorState() {
  try {
    const raw = localStorage.getItem(INSPECTOR_KEY);
    if (!raw) return;
    const s = JSON.parse(raw) as { w?: number; collapsed?: boolean };
    if (typeof s.w === 'number') {
      mainGrid.style.setProperty('--inspector-w', s.w + 'px');
    }
    if (s.collapsed) mainGrid.classList.add('inspector-collapsed');
  } catch {}
})();

function persistInspector() {
  try {
    const w = parseInt(mainGrid.style.getPropertyValue('--inspector-w') || '340', 10);
    localStorage.setItem(INSPECTOR_KEY, JSON.stringify({
      w,
      collapsed: mainGrid.classList.contains('inspector-collapsed'),
    }));
  } catch {}
}

function setInspectorCollapsed(v: boolean) {
  mainGrid.classList.toggle('inspector-collapsed', v);
  persistInspector();
}

inspectorCollapse.addEventListener('click', () => setInspectorCollapsed(!mainGrid.classList.contains('inspector-collapsed')));

// Keyboard shortcut: I toggles inspector.
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  if (e.key === 'i' || e.key === 'I') {
    e.preventDefault();
    setInspectorCollapsed(!mainGrid.classList.contains('inspector-collapsed'));
  }
});

let resizing = false;
inspectorResize.addEventListener('pointerdown', (e) => {
  if (mainGrid.classList.contains('inspector-collapsed')) return;
  resizing = true;
  inspectorResize.setPointerCapture(e.pointerId);
  document.body.style.cursor = 'ew-resize';
  e.preventDefault();
});
inspectorResize.addEventListener('pointermove', (e) => {
  if (!resizing) return;
  const rect = mainGrid.getBoundingClientRect();
  const w = Math.max(260, Math.min(560, rect.right - e.clientX));
  mainGrid.style.setProperty('--inspector-w', w + 'px');
});
const endResize = (e: PointerEvent) => {
  if (!resizing) return;
  resizing = false;
  try { inspectorResize.releasePointerCapture(e.pointerId); } catch {}
  document.body.style.cursor = '';
  persistInspector();
};
inspectorResize.addEventListener('pointerup', endResize);
inspectorResize.addEventListener('pointercancel', endResize);

// ─── Focus mode ───
const exitFocusBtn = document.getElementById('exit-focus') as HTMLButtonElement;
let focusMode = false;
function toggleFocus() {
  focusMode = !focusMode;
  document.body.classList.toggle('focus', focusMode);
  flashMeta(focusMode ? 'Focus mode · F to exit' : 'Focus off');
}
exitFocusBtn.addEventListener('click', toggleFocus);

function syncNavIcons() {
  navPauseBtn.innerHTML = renderer.isPaused() ? ICONS.nav_play : ICONS.nav_pause;
  navPauseBtn.dataset.tip = renderer.isPaused() ? 'Resume time · P' : 'Pause time · P';
  navAudioBtn.innerHTML = isMuted() ? ICONS.nav_audio_off : ICONS.nav_audio_on;
  navAudioBtn.dataset.tip = isMuted() ? 'Unmute · ⌘⇧Q' : 'Mute · ⌘⇧Q';
}

(async () => {
  try {
    await renderer.init(canvas);
    renderEmptyPresetCTAs();
    renderTopbarDots();
    if (stack.length === 0) empty.classList.add('show');
    await applyStack();
  } catch (e: any) {
    canvasLabel.classList.add('err');
    lblStatus.textContent = 'NO GPU';
    empty.classList.add('show');
    fail();
    void e;
  }
  // first-run welcome
  if (welcome.shouldShow()) {
    setTimeout(() => welcome.open(), 2400);
  }
})();
