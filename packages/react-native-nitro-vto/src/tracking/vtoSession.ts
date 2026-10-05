import { FaceTracker, type FaceModels, type FaceResult, type ImageSampler } from './faceTracker';
import { OneEuroFilter } from './oneEuro';
import type { FacePose } from '../renderer/types';
import { solveFacePose, type Camera } from './pose';

export interface VtoFrame {
  face: FaceResult | null;
  pose: FacePose | null;
  points: Float32Array | null; // filtered landmarks, image px
  timing: { sampleMs: number; inferMs: number; poseMs: number; totalMs: number };
}

// Per-frame orchestration of the landmark backends (web):
// track landmarks -> One Euro smoothing -> pose.
export class VtoSession {
  private tracker: FaceTracker;
  private filter = new OneEuroFilter(478 * 3, 1.2, 25, 1.0);
  smoothing = true;

  constructor(models: FaceModels, public camera: Camera) {
    this.tracker = new FaceTracker(models);
  }

  reset() {
    this.tracker.reset();
    this.filter.reset();
  }

  async step(sampler: ImageSampler, tMs: number): Promise<VtoFrame> {
    const t0 = performance.now();
    const face = await this.tracker.process(sampler);
    const t1 = performance.now();
    if (!face) {
      this.filter.reset();
      return { face, pose: null, points: null, timing: { ...this.tracker.timing, poseMs: 0, totalMs: t1 - t0 } };
    }
    const points = this.smoothing ? this.filter.filter(face.points, tMs, face.roi.size) : face.points;
    const pose = solveFacePose(points, this.camera);
    const t2 = performance.now();
    return { face, pose, points, timing: { ...this.tracker.timing, poseMs: t2 - t1, totalMs: t2 - t0 } };
  }
}
