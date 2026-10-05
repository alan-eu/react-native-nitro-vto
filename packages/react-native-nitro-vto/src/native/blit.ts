// Scales a rendered frame onto the canvas (full-screen triangle, cover fit).
const BLIT = /* wgsl */ `
struct P { scale: vec4f };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> p: P;
struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: V;
  o.pos = vec4f(xy, 0.0, 1.0);
  o.uv = vec2f(xy.x, -xy.y) * p.scale.xy * 0.5 + 0.5;
  return o;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(src, samp, v.uv, 0.0).rgb, 1.0);
}`;

export class Blitter {
  private pipeline: GPURenderPipeline;
  private sampler: GPUSampler;
  private uniform: GPUBuffer;
  private bindGroups = new Map<GPUTextureView, GPUBindGroup>();

  constructor(private device: GPUDevice, format: GPUTextureFormat) {
    const module = device.createShaderModule({ code: BLIT, label: "vto-blit" });
    this.pipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format }] },
      primitive: { topology: "triangle-list" },
    });
    this.sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    this.uniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  // `srcAspect` / target aspect pick the cover-fit crop (1, 1 = same aspect).
  blit(src: GPUTextureView, srcAspect: number, target: GPUTexture) {
    const ta = target.width / target.height;
    const scale = new Float32Array([ta > srcAspect ? 1 : ta / srcAspect, ta > srcAspect ? srcAspect / ta : 1, 0, 0]);
    this.device.queue.writeBuffer(this.uniform, 0, scale);
    let bindGroup = this.bindGroups.get(src);
    if (!bindGroup) {
      bindGroup = this.device.createBindGroup({
        layout: this.pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: src },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: { buffer: this.uniform } },
        ],
      });
      this.bindGroups.set(src, bindGroup);
    }
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }
}
