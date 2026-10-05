// Small dense-math helpers used by the pose solver. Matrices are row-major
// number[] unless stated otherwise.

// Jacobi eigen-decomposition of a symmetric n x n matrix (row-major).
// Returns eigenvalues and eigenvectors (eigenvectors as columns of `vectors`).
export function jacobiEigen(a: number[], n: number) {
  const A = a.slice();
  const V = new Array(n * n).fill(0);
  for (let i = 0; i < n; i++) V[i * n + i] = 1;
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) off += A[p * n + q] ** 2;
    if (off < 1e-18) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q];
        if (Math.abs(apq) < 1e-20) continue;
        const app = A[p * n + p];
        const aqq = A[q * n + q];
        const theta = (aqq - app) / (2 * apq);
        const t =
          Math.sign(theta || 1) /
          (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = A[k * n + p];
          const akq = A[k * n + q];
          A[k * n + p] = c * akp - s * akq;
          A[k * n + q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = A[p * n + k];
          const aqk = A[q * n + k];
          A[p * n + k] = c * apk - s * aqk;
          A[q * n + k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k * n + p];
          const vkq = V[k * n + q];
          V[k * n + p] = c * vkp - s * vkq;
          V[k * n + q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const values = [];
  for (let i = 0; i < n; i++) values.push(A[i * n + i]);
  return { values, vectors: V };
}

export interface Similarity {
  // Rotation, row-major 3x3.
  R: number[];
  s: number;
  t: [number, number, number];
}

// Weighted similarity transform (Horn's quaternion method) minimizing
// sum w_i |q_i - (s R m_i + t)|^2. `m` and `q` are packed xyz triplets.
export function solveSimilarity(
  m: ArrayLike<number>,
  q: ArrayLike<number>,
  indices: ArrayLike<number>,
  weights?: ArrayLike<number>
): Similarity {
  let wSum = 0;
  const mc = [0, 0, 0];
  const qc = [0, 0, 0];
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k];
    const w = weights ? weights[k] : 1;
    wSum += w;
    for (let d = 0; d < 3; d++) {
      mc[d] += w * m[i * 3 + d];
      qc[d] += w * q[i * 3 + d];
    }
  }
  for (let d = 0; d < 3; d++) {
    mc[d] /= wSum;
    qc[d] /= wSum;
  }
  // Cross-covariance S = sum w (m - mc)(q - qc)^T
  const S = new Array(9).fill(0);
  let mm = 0;
  let qq = 0;
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k];
    const w = weights ? weights[k] : 1;
    const a = [m[i * 3] - mc[0], m[i * 3 + 1] - mc[1], m[i * 3 + 2] - mc[2]];
    const b = [q[i * 3] - qc[0], q[i * 3 + 1] - qc[1], q[i * 3 + 2] - qc[2]];
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) S[r * 3 + c] += w * a[r] * b[c];
    mm += w * (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    qq += w * (b[0] * b[0] + b[1] * b[1] + b[2] * b[2]);
  }
  const [Sxx, Sxy, Sxz, Syx, Syy, Syz, Szx, Szy, Szz] = S;
  const N = [
    Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx,
    Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz,
    Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy,
    Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz,
  ];
  const { values, vectors } = jacobiEigen(N, 4);
  let best = 0;
  for (let i = 1; i < 4; i++) if (values[i] > values[best]) best = i;
  const w0 = vectors[0 * 4 + best];
  const x = vectors[1 * 4 + best];
  const y = vectors[2 * 4 + best];
  const z = vectors[3 * 4 + best];
  const R = quatToMat3(x, y, z, w0);
  const s = Math.sqrt(qq / mm);
  const Rm = mulMat3Vec(R, mc);
  const t: [number, number, number] = [
    qc[0] - s * Rm[0],
    qc[1] - s * Rm[1],
    qc[2] - s * Rm[2],
  ];
  return { R, s, t };
}

export function quatToMat3(x: number, y: number, z: number, w: number) {
  const n = Math.hypot(x, y, z, w) || 1;
  x /= n;
  y /= n;
  z /= n;
  w /= n;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}

export function mulMat3Vec(R: number[], v: ArrayLike<number>) {
  return [
    R[0] * v[0] + R[1] * v[1] + R[2] * v[2],
    R[3] * v[0] + R[4] * v[1] + R[5] * v[2],
    R[6] * v[0] + R[7] * v[1] + R[8] * v[2],
  ];
}

export function mulMat3TVec(R: number[], v: ArrayLike<number>) {
  return [
    R[0] * v[0] + R[3] * v[1] + R[6] * v[2],
    R[1] * v[0] + R[4] * v[1] + R[7] * v[2],
    R[2] * v[0] + R[5] * v[1] + R[8] * v[2],
  ];
}
