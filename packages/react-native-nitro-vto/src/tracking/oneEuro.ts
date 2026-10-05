// One Euro filter (Casiez et al.) over a fixed-size vector.
export class OneEuroFilter {
  private x: Float32Array | null = null;
  private dx: Float32Array;
  private lastT = 0;

  constructor(
    private size: number,
    public minCutoff = 1.0,
    public beta = 0.0,
    public dCutoff = 1.0
  ) {
    this.dx = new Float32Array(size);
  }

  reset() {
    this.x = null;
  }

  // `scale` normalizes the derivative (e.g. face size in px) so beta is
  // resolution independent.
  filter(value: ArrayLike<number>, tMs: number, scale = 1, out?: Float32Array) {
    const res = out ?? new Float32Array(this.size);
    if (!this.x) {
      this.x = Float32Array.from(value as ArrayLike<number>);
      this.dx.fill(0);
      this.lastT = tMs;
      res.set(this.x);
      return res;
    }
    const dt = Math.max(1e-3, (tMs - this.lastT) / 1000);
    this.lastT = tMs;
    const alpha = (cutoff: number) => {
      const tau = 1 / (2 * Math.PI * cutoff);
      return 1 / (1 + tau / dt);
    };
    const ad = alpha(this.dCutoff);
    for (let i = 0; i < this.size; i++) {
      const v = value[i];
      const d = (v - this.x[i]) / dt;
      this.dx[i] += ad * (d - this.dx[i]);
      const cutoff = this.minCutoff + this.beta * Math.abs(this.dx[i] / scale);
      const a = alpha(cutoff);
      this.x[i] += a * (v - this.x[i]);
      res[i] = this.x[i];
    }
    return res;
  }
}
