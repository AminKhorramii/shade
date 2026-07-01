import { FaceLandmarker, ImageSegmenter, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export const REGION_W = 256;
export const REGION_H = 256;
export const BODY_W = 256;
export const BODY_H = 256;

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const FACE_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
// Multiclass selfie segmenter — separate channels for hair/body-skin/face-skin/clothes/others.
// Better at extremities (hands, hair tips) than the binary selfie segmenter.
const SEG_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const LEFT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const RIGHT_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
const LEFT_IRIS = [468, 469, 470, 471, 472];
const RIGHT_IRIS = [473, 474, 475, 476, 477];
const LEFT_EYEBROW = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const RIGHT_EYEBROW = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const NOSE = [168, 6, 197, 195, 5, 4, 1, 19, 94, 2, 99, 240, 75, 60, 20, 218, 174, 196];
const LIPS_OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

// Region IDs map to grayscale values in the R channel: id/7.
// The ASCII layer reads region.r * 7 and rounds to pick a glyph row.
const REGION = {
  SKIN: 1,
  EYE: 2,
  EYEBROW: 3,
  NOSE: 4,
  MOUTH: 5,
  IRIS: 6,
} as const;

export interface MeshOutput {
  regions: ImageData | null;
  body: ImageData | null;
}

export class FaceMeshTracker {
  private landmarker: FaceLandmarker | null = null;
  private segmenter: ImageSegmenter | null = null;
  private regionCanvas: HTMLCanvasElement;
  private regionCtx: CanvasRenderingContext2D;
  private bodyData: ImageData;
  private bodyMirror: ImageData;
  // Face changes slowly — ~16fps is plenty. Body (hands!) moves fast — ~30fps.
  private lastFaceTime = 0;
  private lastBodyTime = 0;
  private static FACE_INTERVAL_MS = 60;
  private static BODY_INTERVAL_MS = 25; // ~40fps body detection — keeps up with fast hands
  ready = false;

  constructor() {
    this.regionCanvas = document.createElement('canvas');
    this.regionCanvas.width = REGION_W;
    this.regionCanvas.height = REGION_H;
    this.regionCtx = this.regionCanvas.getContext('2d', { willReadFrequently: true })!;
    this.bodyData = new ImageData(BODY_W, BODY_H);
    this.bodyMirror = new ImageData(BODY_W, BODY_H);
  }

  async init(): Promise<boolean> {
    if (this.ready) return true;
    try {
      const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
      this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });
      // Segmenter is best-effort — face still works without it.
      try {
        this.segmenter = await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: SEG_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      } catch (e) {
        console.warn('SelfieSegmenter init failed (face will still work)', e);
      }
      this.ready = true;
      return true;
    } catch (e) {
      console.warn('FaceMesh init failed', e);
      return false;
    }
  }

  process(video: HTMLVideoElement): MeshOutput | null {
    if (!this.ready) return null;
    if (video.readyState < 2) return null;
    const now = performance.now();

    let regions: ImageData | null = null;
    let body: ImageData | null = null;

    // ─── FaceMesh → region polygons (slow throttle, face barely moves) ───
    if (this.landmarker && now - this.lastFaceTime >= FaceMeshTracker.FACE_INTERVAL_MS) {
      this.lastFaceTime = now;
      try {
        const faceResult = this.landmarker.detectForVideo(video, now);
        this.regionCtx.fillStyle = '#000';
        this.regionCtx.fillRect(0, 0, REGION_W, REGION_H);
        if (faceResult.faceLandmarks.length) {
          const lm = faceResult.faceLandmarks[0];
          this.fillPolygon(lm, FACE_OVAL,      REGION.SKIN);
          this.fillPolygon(lm, LEFT_EYEBROW,   REGION.EYEBROW);
          this.fillPolygon(lm, RIGHT_EYEBROW,  REGION.EYEBROW);
          this.fillPolygon(lm, NOSE,           REGION.NOSE);
          this.fillPolygon(lm, LIPS_OUTER,     REGION.MOUTH);
          this.fillPolygon(lm, LEFT_EYE,       REGION.EYE);
          this.fillPolygon(lm, RIGHT_EYE,      REGION.EYE);
          this.fillPolygon(lm, LEFT_IRIS,      REGION.IRIS);
          this.fillPolygon(lm, RIGHT_IRIS,     REGION.IRIS);
        }
        regions = this.regionCtx.getImageData(0, 0, REGION_W, REGION_H);
      } catch {
        // Face detection hiccup — skip this cycle.
      }
    }

    // ─── SelfieSegmenter → body mask (fast throttle, hands need fresh frames) ───
    if (this.segmenter && now - this.lastBodyTime >= FaceMeshTracker.BODY_INTERVAL_MS) {
      this.lastBodyTime = now;
      try {
        const segResult = this.segmenter.segmentForVideo(video, now);
        const mask = segResult.categoryMask;
        if (mask) {
          const raw = mask.getAsUint8Array();
          const mw = mask.width;
          const mh = mask.height;
          // Multiclass categories: 0=background, 1=hair, 2=body-skin, 3=face-skin, 4=clothes, 5=others.
          // Anything > 0 is foreground (you). The category boundaries naturally give
          // crisper extremity edges than the binary segmenter.
          const out = this.bodyData.data;
          for (let y = 0; y < BODY_H; y++) {
            const srcY = Math.min(mh - 1, Math.floor((y * mh) / BODY_H));
            for (let x = 0; x < BODY_W; x++) {
              const srcX = Math.min(mw - 1, Math.floor((x * mw) / BODY_W));
              const v = raw[srcY * mw + srcX];
              const m = v > 0 ? 255 : 0;
              const idx = (y * BODY_W + x) * 4;
              out[idx] = m;
              out[idx + 1] = m;
              out[idx + 2] = m;
              out[idx + 3] = 255;
            }
          }
          mask.close();
          const mirrored = this.bodyMirror.data;
          for (let y = 0; y < BODY_H; y++) {
            for (let x = 0; x < BODY_W; x++) {
              const srcIdx = (y * BODY_W + (BODY_W - 1 - x)) * 4;
              const dstIdx = (y * BODY_W + x) * 4;
              mirrored[dstIdx]     = out[srcIdx];
              mirrored[dstIdx + 1] = out[srcIdx + 1];
              mirrored[dstIdx + 2] = out[srcIdx + 2];
              mirrored[dstIdx + 3] = 255;
            }
          }
          body = this.bodyMirror;
        }
      } catch {
        // Segmenter hiccup — skip.
      }
    }

    if (!regions && !body) return null;
    return { regions, body };
  }

  private fillPolygon(lm: NormalizedLandmark[], indices: number[], regionId: number) {
    const v = Math.round((regionId / 7) * 255);
    this.regionCtx.fillStyle = `rgb(${v},${v},${v})`;
    this.regionCtx.beginPath();
    indices.forEach((idx, i) => {
      const p = lm[idx];
      if (!p) return;
      const x = (1 - p.x) * REGION_W; // mirror X for selfie alignment
      const y = p.y * REGION_H;
      if (i === 0) this.regionCtx.moveTo(x, y);
      else this.regionCtx.lineTo(x, y);
    });
    this.regionCtx.closePath();
    this.regionCtx.fill();
  }

  dispose() {
    this.landmarker?.close();
    this.landmarker = null;
    this.segmenter?.close();
    this.segmenter = null;
    this.ready = false;
  }
}
