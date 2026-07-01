# Shade

A browser-native WGSL shader editor with a layered authoring model. Pure WebGPU, no backend, no API keys.

Drop an image (or grant your webcam), stack effects, export PNG. Optional ML pipelines run client-side: MediaPipe FaceMesh + SelfieSegmenter for face/body silhouette, Depth-Anything-V2 for monocular depth, SDXL-Turbo for diffusion, Web Audio FFT for audio reactivity, plus a real WebGPU compute-shader particle system. All composable through one shader layer.

## Run

```bash
pnpm install
pnpm dev
```

Then open the printed URL. Requires a WebGPU-capable browser (Chrome 113+, Edge, Safari 18+).

## Build

```bash
pnpm build
```

Output goes to `dist/`. Static, deploy anywhere.

## Featured presets

- **Mosaic** — drop an image, get a fine pixel mosaic with warm bloom. Hero-ready.
- **Cartoon** — flat-shaded cartoon treatment for photos. Posterize + soft blur + bloom.
- **Aura Lite** — webcam → face + body silhouette → ASCII over plasma + GPU-compute particles. 60fps, no diffusion.
- **Aura** — Aura Lite + SDXL-Turbo painted background, refreshed every ~10s.
- **Stream Terminal** — continuous img2img diffusion on your webcam, ~2-5fps.
- **Swarm** — pure compute-shader particle outline of your body silhouette, audio-reactive.
- **Terminal / Face / Neural / Hyperreal Terminal** — escalating ML-stacked ASCII variants.

## Stack

WebGPU + WGSL · TypeScript · Vite · MediaPipe Tasks Vision · transformers.js (ONNX runtime) · Web Audio API

## License

MIT
