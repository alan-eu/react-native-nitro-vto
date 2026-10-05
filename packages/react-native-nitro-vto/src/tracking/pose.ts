import type { FacePose } from '../renderer/types';
import { CANONICAL_VERTICES } from './canonicalFace';
import { mulMat3TVec, mulMat3Vec, solveSimilarity } from './math';

// Rigid-ish landmarks (forehead, nose, eye corners, cheekbones, temples) used
// for the pose fit; mouth, jaw and eyelids move with expressions.
const RIGID = [
  10, 151, 9, 8, 168, 6, 197, 195, 5, 4, 1, 19, 94, 2,
  33, 133, 263, 362, 130, 359, 243, 463,
  70, 63, 105, 66, 107, 336, 296, 334, 293, 300,
  234, 454, 127, 356, 93, 323, 116, 345, 50, 280, 123, 352, 117, 346,
  98, 327, 129, 358, 64, 294, 48, 278, 115, 344, 45, 275, 51, 281,
  21, 251, 54, 284, 103, 332, 67, 297, 109, 338,
];

// Nose bridge = midpoint of 351 / 122 (ARCore / MediaPipe indices, ADR 0004),
// X locked to the face symmetry plane (ADR 0016). Anchors the weak-perspective
// depth below; the renderer places the glasses from the same vertices.
const BRIDGE_A = 351;
const BRIDGE_B = 122;

export interface Camera {
  width: number; // image px
  height: number;
  focal: number; // px
}

export function focalFromFov(height: number, vfovDeg: number) {
  return height / 2 / Math.tan((vfovDeg * Math.PI) / 360);
}

const q = new Float32Array(478 * 3);

export function solveFacePose(points: Float32Array, cam: Camera): FacePose {
  const cx = cam.width / 2;
  const cy = cam.height / 2;
  // Image (x right, y down, z away) -> GL-like (x right, y up, z toward camera).
  for (let i = 0; i < 478; i++) {
    q[i * 3] = points[i * 3] - cx;
    q[i * 3 + 1] = -(points[i * 3 + 1] - cy);
    q[i * 3 + 2] = -points[i * 3 + 2];
  }
  const { R, s, t } = solveSimilarity(CANONICAL_VERTICES, q, RIGID);

  // Live points in face-local cm: p = R^T (q - t) / s
  const localPoints = new Float32Array(468 * 3);
  for (let i = 0; i < 468; i++) {
    const d = [q[i * 3] - t[0], q[i * 3 + 1] - t[1], q[i * 3 + 2] - t[2]];
    const p = mulMat3TVec(R, d);
    localPoints[i * 3] = (p[0] / s) * 0.01;
    localPoints[i * 3 + 1] = (p[1] / s) * 0.01;
    localPoints[i * 3 + 2] = (p[2] / s) * 0.01;
  }
  const bridge: [number, number, number] = [
    0,
    (localPoints[BRIDGE_A * 3 + 1] + localPoints[BRIDGE_B * 3 + 1]) / 2,
    (localPoints[BRIDGE_A * 3 + 2] + localPoints[BRIDGE_B * 3 + 2]) / 2,
  ];

  // Weak perspective: s px/cm holds at the face surface, so the bridge sits at
  // depth Z = f / s. Place the bridge exactly on its projected pixel, then
  // back out the face origin.
  const bCm = [0, bridge[1] * 100, bridge[2] * 100];
  const Rb = mulMat3Vec(R, bCm);
  const bq = [s * Rb[0] + t[0], s * Rb[1] + t[1]];
  const Z = cam.focal / s;
  const bridgeCam = [(bq[0] * Z) / cam.focal, (bq[1] * Z) / cam.focal, -Z];
  const origin = [bridgeCam[0] - Rb[0], bridgeCam[1] - Rb[1], bridgeCam[2] - Rb[2]];

  const m = new Float32Array(16);
  // column-major
  m[0] = R[0]; m[1] = R[3]; m[2] = R[6];
  m[4] = R[1]; m[5] = R[4]; m[6] = R[7];
  m[8] = R[2]; m[9] = R[5]; m[10] = R[8];
  m[12] = origin[0] * 0.01; m[13] = origin[1] * 0.01; m[14] = origin[2] * 0.01;
  m[15] = 1;
  return { matrix: m, vertices: localPoints };
}
