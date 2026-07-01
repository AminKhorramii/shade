/**
 * Procedural 512×512 portrait used as the default image source.
 * Loaded on init so the Image layer / Photo presets render something out of the box.
 */

/** Stylized football player on grass — used by Photo Terminal preset. */
export async function makeFootballImage(): Promise<ImageBitmap> {
  const W = 512, H = 512;
  const oc = new OffscreenCanvas(W, H);
  const ctx = oc.getContext('2d')!;

  // ── Grass ─────────────────────────────────────────────
  const grass = ctx.createLinearGradient(0, 0, 0, H);
  grass.addColorStop(0, '#5a9648');
  grass.addColorStop(1, '#2e5424');
  ctx.fillStyle = grass;
  ctx.fillRect(0, 0, W, H);

  // Mowing stripes (subtle)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let i = 0; i < 5; i++) {
    if (i % 2 === 0) ctx.fillRect(0, H * 0.55 + i * 34, W, 16);
  }
  // White field line
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(0, H * 0.62, W, 3);

  // ── Palette ───────────────────────────────────────────
  const skin = '#d4a47a';
  const red = '#cc1f22';
  const redDark = '#7a1416';
  const white = '#f4f0e8';
  const dark = '#1a1a1a';
  const hair = '#241a0e';

  // ── Shadows (drawn first, under the figure) ─────────
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.beginPath();
  ctx.ellipse(W * 0.43, H * 0.93, 72, 9, 0, 0, Math.PI * 2);  // player shadow
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath();
  ctx.ellipse(W * 0.66, H * 0.92, 30, 5, 0, 0, Math.PI * 2);  // ball shadow
  ctx.fill();

  // ── Standing leg (back, planted) ──────────────────────
  // Thigh
  ctx.fillStyle = white;
  ctx.beginPath();
  ctx.ellipse(W * 0.39, H * 0.69, 11, 16, 0.04, 0, Math.PI * 2);
  ctx.fill();
  // Sock
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.ellipse(W * 0.39, H * 0.81, 10, 14, 0.04, 0, Math.PI * 2);
  ctx.fill();
  // Sock trim band
  ctx.fillStyle = white;
  ctx.fillRect(W * 0.36, H * 0.76, 26, 3);
  // Boot
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(W * 0.40, H * 0.90, 20, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // ── Forward leg (front stride) ────────────────────────
  ctx.fillStyle = white;
  ctx.beginPath();
  ctx.ellipse(W * 0.47, H * 0.69, 11, 16, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.ellipse(W * 0.49, H * 0.81, 10, 14, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = white;
  ctx.fillRect(W * 0.455, H * 0.76, 26, 3);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(W * 0.51, H * 0.90, 20, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // ── Shorts ────────────────────────────────────────────
  ctx.fillStyle = white;
  ctx.beginPath();
  ctx.moveTo(W * 0.345, H * 0.555);
  ctx.lineTo(W * 0.495, H * 0.555);
  ctx.lineTo(W * 0.50, H * 0.665);
  ctx.lineTo(W * 0.43, H * 0.65);    // crotch dip
  ctx.lineTo(W * 0.34, H * 0.665);
  ctx.closePath();
  ctx.fill();
  // Shorts shadow on right (subtle dimension)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  ctx.beginPath();
  ctx.moveTo(W * 0.50, H * 0.665);
  ctx.lineTo(W * 0.495, H * 0.555);
  ctx.lineTo(W * 0.47, H * 0.555);
  ctx.lineTo(W * 0.475, H * 0.665);
  ctx.closePath();
  ctx.fill();

  // ── Jersey ────────────────────────────────────────────
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(W * 0.355, H * 0.385);                                            // left shoulder
  ctx.quadraticCurveTo(W * 0.42, H * 0.365, W * 0.485, H * 0.385);             // shoulder curve
  ctx.lineTo(W * 0.50, H * 0.56);                                              // down right
  ctx.quadraticCurveTo(W * 0.42, H * 0.585, W * 0.34, H * 0.56);               // hem
  ctx.closePath();
  ctx.fill();
  // Jersey shadow on right side (depth)
  ctx.fillStyle = redDark;
  ctx.beginPath();
  ctx.moveTo(W * 0.50, H * 0.56);
  ctx.lineTo(W * 0.485, H * 0.385);
  ctx.lineTo(W * 0.465, H * 0.38);
  ctx.lineTo(W * 0.477, H * 0.56);
  ctx.closePath();
  ctx.fill();
  // White trim around neck
  ctx.fillStyle = white;
  ctx.beginPath();
  ctx.ellipse(W * 0.42, H * 0.378, 18, 5, 0, 0, Math.PI);
  ctx.fill();

  // Jersey number "9"
  ctx.fillStyle = white;
  ctx.font = 'bold 46px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('9', W * 0.42, H * 0.49);

  // ── Sleeves (short) ──────────────────────────────────
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.ellipse(W * 0.337, H * 0.405, 12, 24, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(W * 0.502, H * 0.405, 12, 24, 0.18, 0, Math.PI * 2);
  ctx.fill();
  // Sleeve cuff trim
  ctx.fillStyle = white;
  ctx.beginPath();
  ctx.ellipse(W * 0.328, H * 0.435, 10, 3, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(W * 0.512, H * 0.435, 10, 3, 0.18, 0, Math.PI * 2);
  ctx.fill();

  // ── Arms (skin, hanging at sides) ─────────────────────
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(W * 0.318, H * 0.52, 8, 22, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(W * 0.522, H * 0.52, 8, 22, 0.05, 0, Math.PI * 2);
  ctx.fill();
  // Hands
  ctx.beginPath();
  ctx.arc(W * 0.316, H * 0.555, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(W * 0.524, H * 0.555, 9, 0, Math.PI * 2);
  ctx.fill();

  // ── Head + hair + face ───────────────────────────────
  // Neck
  ctx.fillStyle = skin;
  ctx.fillRect(W * 0.405, H * 0.355, 28, 30);
  // Head
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(W * 0.42, H * 0.29, 27, 0, Math.PI * 2);
  ctx.fill();
  // Hair (top crown)
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.ellipse(W * 0.42, H * 0.263, 30, 19, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // Hair side wisps
  ctx.beginPath();
  ctx.ellipse(W * 0.40, H * 0.285, 6, 14, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows
  ctx.strokeStyle = hair;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W * 0.41, H * 0.282);
  ctx.lineTo(W * 0.426, H * 0.280);
  ctx.moveTo(W * 0.435, H * 0.280);
  ctx.lineTo(W * 0.45, H * 0.283);
  ctx.stroke();

  // Eyes
  ctx.fillStyle = '#0e0a0a';
  ctx.beginPath();
  ctx.ellipse(W * 0.416, H * 0.295, 2.5, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(W * 0.443, H * 0.295, 2.5, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Nose hint
  ctx.strokeStyle = 'rgba(120, 70, 60, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W * 0.432, H * 0.305);
  ctx.lineTo(W * 0.434, H * 0.325);
  ctx.stroke();

  // Mouth (slight smile)
  ctx.strokeStyle = '#5a2828';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W * 0.418, H * 0.340);
  ctx.quadraticCurveTo(W * 0.430, H * 0.348, W * 0.444, H * 0.340);
  ctx.stroke();

  // ── Football (positioned ahead of forward foot) ──────
  const bx = W * 0.66;
  const by = H * 0.86;
  const br = 30;
  // Base white
  ctx.fillStyle = '#f8f8f4';
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fill();
  // Subtle highlight (3D feel)
  const ballHi = ctx.createRadialGradient(bx - 8, by - 8, 2, bx, by, br);
  ballHi.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
  ballHi.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = ballHi;
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fill();
  // Pentagon pattern — center
  ctx.fillStyle = '#1a1a1a';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const x = bx + Math.cos(a) * 9;
    const y = by + Math.sin(a) * 9;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  // Three surrounding patches
  ctx.beginPath();
  ctx.arc(bx - 19, by - 6, 5, 0, Math.PI * 2);
  ctx.arc(bx + 19, by - 6, 5, 0, Math.PI * 2);
  ctx.arc(bx, by + 20, 6, 0, Math.PI * 2);
  ctx.fill();
  // Ball outline
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.stroke();

  return oc.transferToImageBitmap();
}

/**
 * Default editor image — a Patagonia sunset shot served from public/default.jpg.
 * Falls back to the procedural portrait if the asset can't be fetched (offline,
 * deploy without the file, etc).
 */
export async function makeDefaultImage(): Promise<ImageBitmap> {
  try {
    const res = await fetch('/default.jpg', { cache: 'force-cache' });
    if (res.ok) {
      const blob = await res.blob();
      return await createImageBitmap(blob);
    }
  } catch {
    // Fall through to the procedural fallback below.
  }
  return await makeProceduralPortrait();
}

async function makeProceduralPortrait(): Promise<ImageBitmap> {
  const W = 512, H = 512;
  const oc = new OffscreenCanvas(W, H);
  const ctx = oc.getContext('2d')!;

  // Background — warm peach to deep navy radial
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 60, W * 0.5, H * 0.5, W * 0.7);
  bg.addColorStop(0, '#f5b078');
  bg.addColorStop(0.55, '#c47a8a');
  bg.addColorStop(1, '#2a3068');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Shoulders / neck silhouette (dark navy mass at bottom)
  ctx.fillStyle = '#1a1d3a';
  ctx.beginPath();
  ctx.ellipse(W * 0.5, H * 1.05, W * 0.55, H * 0.40, 0, 0, Math.PI * 2);
  ctx.fill();

  // Neck shadow extending up
  ctx.fillStyle = '#3a2d3a';
  ctx.beginPath();
  ctx.ellipse(W * 0.5, H * 0.74, W * 0.13, H * 0.10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Face shape
  const faceCx = W * 0.5;
  const faceCy = H * 0.52;
  ctx.fillStyle = '#efc6a4';
  ctx.beginPath();
  ctx.ellipse(faceCx, faceCy, W * 0.21, H * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Face shading on right side (subtle dimensionality)
  const sg = ctx.createLinearGradient(faceCx - W * 0.2, faceCy, faceCx + W * 0.2, faceCy);
  sg.addColorStop(0, 'rgba(255, 220, 180, 0.0)');
  sg.addColorStop(1, 'rgba(120, 60, 60, 0.25)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.ellipse(faceCx, faceCy, W * 0.21, H * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair — dark mass on top, extending around
  ctx.fillStyle = '#241a2a';
  ctx.beginPath();
  ctx.ellipse(faceCx, faceCy - H * 0.18, W * 0.25, H * 0.18, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // hair sides
  ctx.beginPath();
  ctx.ellipse(faceCx - W * 0.22, faceCy - H * 0.05, W * 0.06, H * 0.16, 0, 0, Math.PI * 2);
  ctx.ellipse(faceCx + W * 0.22, faceCy - H * 0.05, W * 0.06, H * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cheek blush
  const cheek = ctx.createRadialGradient(faceCx - W * 0.10, faceCy + H * 0.05, 2, faceCx - W * 0.10, faceCy + H * 0.05, W * 0.07);
  cheek.addColorStop(0, 'rgba(230, 120, 120, 0.30)');
  cheek.addColorStop(1, 'rgba(230, 120, 120, 0.0)');
  ctx.fillStyle = cheek;
  ctx.fillRect(0, 0, W, H);
  const cheek2 = ctx.createRadialGradient(faceCx + W * 0.10, faceCy + H * 0.05, 2, faceCx + W * 0.10, faceCy + H * 0.05, W * 0.07);
  cheek2.addColorStop(0, 'rgba(230, 120, 120, 0.30)');
  cheek2.addColorStop(1, 'rgba(230, 120, 120, 0.0)');
  ctx.fillStyle = cheek2;
  ctx.fillRect(0, 0, W, H);

  // Eyes
  ctx.fillStyle = '#1a1010';
  ctx.beginPath();
  ctx.ellipse(faceCx - W * 0.075, faceCy - H * 0.015, W * 0.018, H * 0.028, 0, 0, Math.PI * 2);
  ctx.ellipse(faceCx + W * 0.075, faceCy - H * 0.015, W * 0.018, H * 0.028, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eye highlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(faceCx - W * 0.071, faceCy - H * 0.022, 3, 0, Math.PI * 2);
  ctx.arc(faceCx + W * 0.079, faceCy - H * 0.022, 3, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows
  ctx.strokeStyle = '#241a2a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(faceCx - W * 0.110, faceCy - H * 0.078);
  ctx.quadraticCurveTo(faceCx - W * 0.075, faceCy - H * 0.092, faceCx - W * 0.040, faceCy - H * 0.080);
  ctx.moveTo(faceCx + W * 0.110, faceCy - H * 0.078);
  ctx.quadraticCurveTo(faceCx + W * 0.075, faceCy - H * 0.092, faceCx + W * 0.040, faceCy - H * 0.080);
  ctx.stroke();

  // Nose suggestion (single subtle shadow line)
  ctx.strokeStyle = 'rgba(120, 60, 60, 0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(faceCx + 4, faceCy + 8);
  ctx.quadraticCurveTo(faceCx + 14, faceCy + 40, faceCx + 6, faceCy + 60);
  ctx.stroke();

  // Mouth
  ctx.strokeStyle = '#7a3030';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(faceCx - W * 0.06, faceCy + H * 0.16);
  ctx.quadraticCurveTo(faceCx, faceCy + H * 0.18, faceCx + W * 0.06, faceCy + H * 0.16);
  ctx.stroke();

  return oc.transferToImageBitmap();
}
