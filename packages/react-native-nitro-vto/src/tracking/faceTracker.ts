// MediaPipe face mesh pipeline (BlazeFace short-range detector + Face Mesh V2
// 478-landmark model), platform agnostic. Mirrors the decode / ROI logic of
// vision-camera-pd's C++ pipeline (cpp/face/*.cpp).
//
// Platforms provide:
//  - an ImageSampler that crops a rotated square ROI out of the current frame
//    into an NHWC float tensor (canvas on web, Skia on React Native),
//  - FaceModels that run the two networks (transformers.js on WebGPU).

export interface Roi {
  cx: number; // image px
  cy: number;
  size: number; // side, image px
  rotation: number; // radians
}

// A crop that already lives in a GPU buffer (NHWC float32) on the ML device.
export interface GpuTensorInput {
  gpuBuffer: GPUBuffer;
}
export type SampledInput = Float32Array | GpuTensorInput;

export interface ImageSampler {
  width: number;
  height: number;
  // Crop `roi` into an outSize x outSize RGB tensor (NHWC, float32), pixel
  // values mapped linearly from [0, 255] to [lo, hi]. Out-of-image is black.
  sample(roi: Roi, outSize: number, lo: number, hi: number): Promise<SampledInput> | SampledInput;
}

export interface FaceModels {
  detect(input: SampledInput): Promise<{ regressors: Float32Array; scores: Float32Array }>;
  landmarks(input: SampledInput): Promise<{ landmarks: Float32Array; presence: number }>;
}

export interface FaceResult {
  // 478 x (x, y, z) in image px; z is relative depth scaled like x/y
  // (smaller = closer to the camera).
  points: Float32Array;
  presence: number;
  roi: Roi;
  detected: boolean; // true when this frame needed the detector
}

const DET_INPUT = 128;
const LMK_INPUT = 256;
const ROI_SCALE = 1.5;
const MIN_SCORE = 0.5;
const NMS_IOU = 0.3;
const PRESENCE_ACQUIRE = 0.5;
const PRESENCE_MAINTAIN = 0.5;

const sigmoid = (x: number) => 1 / (1 + Math.exp(-Math.max(-100, Math.min(100, x))));
const normalizeRadians = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

function makeAnchors() {
  const strides = [8, 16, 16, 16];
  const anchors: number[] = [];
  let layer = 0;
  while (layer < strides.length) {
    let last = layer;
    let perCell = 0;
    while (last < strides.length && strides[last] === strides[layer]) {
      perCell += 2;
      last++;
    }
    const grid = DET_INPUT / strides[layer];
    for (let y = 0; y < grid; y++)
      for (let x = 0; x < grid; x++)
        for (let a = 0; a < perCell; a++) anchors.push((x + 0.5) / grid, (y + 0.5) / grid);
    layer = last;
  }
  return new Float32Array(anchors);
}

const ANCHORS = makeAnchors();

interface Det {
  score: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  kp: number[]; // right eye x,y, left eye x,y
}

function iou(a: Det, b: Det) {
  const ix = Math.max(0, Math.min(a.cx + a.w / 2, b.cx + b.w / 2) - Math.max(a.cx - a.w / 2, b.cx - b.w / 2));
  const iy = Math.max(0, Math.min(a.cy + a.h / 2, b.cy + b.h / 2) - Math.max(a.cy - a.h / 2, b.cy - b.h / 2));
  const inter = ix * iy;
  const uni = a.w * a.h + b.w * b.h - inter;
  return uni > 1e-12 ? inter / uni : 0;
}

// Decodes detector output into a landmark ROI in image px. The detector input
// is the whole frame letterboxed (ROI centered on the image, side = max(W, H)).
export function decodeDetection(
  regressors: Float32Array,
  scores: Float32Array,
  width: number,
  height: number
): Roi | null {
  const cands: Det[] = [];
  const n = ANCHORS.length / 2;
  for (let i = 0; i < n; i++) {
    const score = sigmoid(scores[i]);
    if (score < MIN_SCORE) continue;
    const r = i * 16;
    const ax = ANCHORS[i * 2];
    const ay = ANCHORS[i * 2 + 1];
    cands.push({
      score,
      cx: regressors[r] / DET_INPUT + ax,
      cy: regressors[r + 1] / DET_INPUT + ay,
      w: regressors[r + 2] / DET_INPUT,
      h: regressors[r + 3] / DET_INPUT,
      kp: [
        regressors[r + 4] / DET_INPUT + ax,
        regressors[r + 5] / DET_INPUT + ay,
        regressors[r + 6] / DET_INPUT + ax,
        regressors[r + 7] / DET_INPUT + ay,
      ],
    });
  }
  if (cands.length === 0) return null;
  cands.sort((a, b) => b.score - a.score);
  const top = cands[0];
  const blend = { cx: 0, cy: 0, w: 0, h: 0, kp: [0, 0, 0, 0] };
  let wSum = 0;
  for (const c of cands) {
    if (iou(top, c) < NMS_IOU) continue;
    blend.cx += c.cx * c.score;
    blend.cy += c.cy * c.score;
    blend.w += c.w * c.score;
    blend.h += c.h * c.score;
    for (let k = 0; k < 4; k++) blend.kp[k] += c.kp[k] * c.score;
    wSum += c.score;
  }
  // Letterbox: normalized detector coords -> image px.
  const side = Math.max(width, height);
  const toX = (nx: number) => (nx - 0.5) * side + width / 2;
  const toY = (ny: number) => (ny - 0.5) * side + height / 2;
  const rex = toX(blend.kp[0] / wSum);
  const rey = toY(blend.kp[1] / wSum);
  const lex = toX(blend.kp[2] / wSum);
  const ley = toY(blend.kp[3] / wSum);
  return {
    cx: toX(blend.cx / wSum),
    cy: toY(blend.cy / wSum),
    size: Math.max(blend.w, blend.h) / wSum * side * ROI_SCALE,
    rotation: normalizeRadians(-Math.atan2(-(ley - rey), lex - rex)),
  };
}

export function roiFromLandmarks(points: Float32Array): Roi {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < 478; i++) {
    const x = points[i * 3];
    const y = points[i * 3 + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  // Eye line (outer corners 33 / 263) sets the crop rotation.
  const rx = points[33 * 3];
  const ry = points[33 * 3 + 1];
  const lx = points[263 * 3];
  const ly = points[263 * 3 + 1];
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    size: Math.max(maxX - minX, maxY - minY) * ROI_SCALE,
    rotation: normalizeRadians(-Math.atan2(-(ly - ry), lx - rx)),
  };
}

// Raw landmark tensor (crop px) -> image px through the ROI.
export function projectLandmarks(raw: Float32Array, roi: Roi, out = new Float32Array(478 * 3)) {
  const c = Math.cos(roi.rotation);
  const s = Math.sin(roi.rotation);
  for (let i = 0; i < 478; i++) {
    const u = raw[i * 3] / LMK_INPUT - 0.5;
    const v = raw[i * 3 + 1] / LMK_INPUT - 0.5;
    out[i * 3] = roi.cx + (u * c - v * s) * roi.size;
    out[i * 3 + 1] = roi.cy + (u * s + v * c) * roi.size;
    out[i * 3 + 2] = (raw[i * 3 + 2] / LMK_INPUT) * roi.size;
  }
  return out;
}

export interface FaceTiming {
  sampleMs: number;
  inferMs: number;
}

export class FaceTracker {
  private lastRoi: Roi | null = null;
  timing: FaceTiming = { sampleMs: 0, inferMs: 0 };

  constructor(private models: FaceModels) {}

  reset() {
    this.lastRoi = null;
  }

  private async runLandmarks(sampler: ImageSampler, roi: Roi) {
    const t0 = performance.now();
    const input = await sampler.sample(roi, LMK_INPUT, 0, 1);
    const t1 = performance.now();
    const { landmarks, presence } = await this.models.landmarks(input);
    const t2 = performance.now();
    this.timing.sampleMs += t1 - t0;
    this.timing.inferMs += t2 - t1;
    return { points: projectLandmarks(landmarks, roi), presence: sigmoid(presence) };
  }

  async process(sampler: ImageSampler): Promise<FaceResult | null> {
    this.timing = { sampleMs: 0, inferMs: 0 };
    // 1. Track from the previous frame's landmarks.
    if (this.lastRoi && this.lastRoi.size >= 8) {
      const roi = this.lastRoi;
      const res = await this.runLandmarks(sampler, roi);
      if (res.presence >= PRESENCE_MAINTAIN) {
        this.lastRoi = roiFromLandmarks(res.points);
        return { ...res, roi, detected: false };
      }
      this.lastRoi = null;
    }
    // 2. (Re)acquire with the detector on the letterboxed frame.
    const { width, height } = sampler;
    const t0 = performance.now();
    const detIn = await sampler.sample(
      { cx: width / 2, cy: height / 2, size: Math.max(width, height), rotation: 0 },
      DET_INPUT,
      -1,
      1
    );
    const t1 = performance.now();
    const { regressors, scores } = await this.models.detect(detIn);
    this.timing.sampleMs += t1 - t0;
    this.timing.inferMs += performance.now() - t1;
    const roi = decodeDetection(regressors, scores, width, height);
    if (!roi || roi.size < 8) return null;
    // One refinement pass: the detector ROI is coarse, re-crop from landmarks.
    let res = await this.runLandmarks(sampler, roi);
    if (res.presence < PRESENCE_ACQUIRE) return null;
    const refined = roiFromLandmarks(res.points);
    const res2 = await this.runLandmarks(sampler, refined);
    if (res2.presence >= PRESENCE_MAINTAIN) res = res2;
    this.lastRoi = roiFromLandmarks(res.points);
    return { ...res, roi: refined, detected: true };
  }
}
