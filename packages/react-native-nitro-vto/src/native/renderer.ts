// The mobile renderer, on a dedicated worklet runtime: a react-native-webgpu
// canvas, the three.js VtoScene, and the camera background. Tracking backends
// (ARKit / ARCore, MediaPipe) feed it one FrameInput per camera frame.
import type { NativeVideoFrame } from "react-native-webgpu";
import type * as THREE_NS from "three/webgpu";
import type { VtoScene } from "../renderer/VtoScene";
import type { FacePose, FaceTopology } from "../renderer/types";
import { installWorkletPolyfills } from "./workletPolyfills";

export interface RNWebGPUApi {
  createVideoFrameFromNativeBuffer: (pointer: bigint) => NativeVideoFrame;
  MakeWebGPUCanvasContext: (contextId: number, width: number, height: number) => GPUCanvasContext & { present(): void };
  createImageBitmap: (data: ArrayBuffer | ArrayBufferView, options?: object) => Promise<ImageBitmap>;
}

export interface RendererConfig {
  rnwebgpu: RNWebGPUApi;
  contextId: number;
  width: number; // canvas size (px)
  height: number;
  debug: boolean;
  forwardOffset: number;
}

// One camera frame for the renderer.
export interface FrameInput {
  // Camera image: a native buffer imported as an external texture, or a 2D
  // texture on the renderer's device (CPU-uploaded frames).
  video?: NativeVideoFrame;
  texture?: GPUTextureView;
  width: number; // buffer size
  height: number;
  // View UV -> image UV: either an affine map (a, b, c, d, tx, ty; crop +
  // orientation included), or an import rotation / mirroring with a centred
  // cover fit.
  imageTransform?: ArrayLike<number>;
  rotation: number; // degrees
  mirrored: boolean;
  // Column-major GL projection for the canvas aspect; may be mirrored (front
  // camera), in which case `pose` is in the matching unmirrored camera space.
  projectionGL: ArrayLike<number>;
  pose: FacePose | null;
}

// three renders at most this wide, then the frame is scaled onto the canvas:
// full-resolution transmission made the GPU the bottleneck on mid-range phones.
const RENDER_WIDTH = 720;

// Camera image -> RGB into the background texture. View UV -> image UV is
// either the platform's affine map (ARKit's inverse displayTransform: crop,
// rotation, mirroring) or a centred cover fit (scale.xy) of an image imported
// upright. The raw samples are converted with the buffer's yuvToRgbMatrix
// (identity when the platform already samples RGB).
const background = (external: boolean) => /* wgsl */ `
struct P { m0: vec4f, m1: vec4f, m2: vec4f, scale: vec4f, abcd: vec4f, t: vec4f };
@group(0) @binding(0) var tex: ${external ? "texture_external" : "texture_2d<f32>"};
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> p: P;
struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: V;
  o.pos = vec4f(xy, 0.0, 1.0);
  let view = vec2f(xy.x, -xy.y) * 0.5 + 0.5;
  if (p.t.z > 0.5) {
    o.uv = vec2f(p.abcd.x * view.x + p.abcd.z * view.y + p.t.x, p.abcd.y * view.x + p.abcd.w * view.y + p.t.y);
  } else {
    o.uv = (view - 0.5) * p.scale.xy + 0.5;
  }
  return o;
}
@fragment fn fs(v: V) -> @location(0) vec4f {
  let c = vec4f(${external ? "textureSampleBaseClampToEdge(tex, samp, v.uv)" : "textureSampleLevel(tex, samp, clamp(v.uv, vec2f(0.0), vec2f(1.0)), 0.0)"}.rgb, 1.0);
  return vec4f(clamp(vec3f(dot(p.m0, c), dot(p.m1, c), dot(p.m2, c)), vec3f(0.0), vec3f(1.0)), 1.0);
}`;
const IDENTITY_YUV = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

// Camera-buffer import: Android AHardwareBuffers are opaque YCbCr; iOS
// CVPixelBuffers are IOSurfaces.
const IMPORT_FEATURES = [
  "rnwebgpu/native-texture",
  "dawn-multi-planar-formats",
  "opaque-ycbcr-android-for-external-texture",
  "shared-texture-memory-iosurface",
  "multi-planar-format-extended-usages",
];

interface Renderer {
  device: GPUDevice;
  scene: VtoScene;
  drawFrame(input: FrameInput): void;
  createImageBitmap: RNWebGPUApi["createImageBitmap"];
  modelGeneration: number;
}
let R: Renderer | null = null;

export async function startRenderer(cfg: RendererConfig) {
  installWorkletPolyfills();
  const g = globalThis as Record<string, unknown>;
  if (typeof g.requestAnimationFrame !== "function") {
    g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 16);
    g.cancelAnimationFrame = (id: number) => clearTimeout(id);
  }
  const THREE = require("three/webgpu") as typeof THREE_NS;
  const { VtoScene } = require("../renderer/VtoScene") as typeof import("../renderer/VtoScene");
  const { makeOffscreenContext } = require("./offscreenContext") as typeof import("./offscreenContext");
  const { Blitter } = require("./blit") as typeof import("./blit");
  const t0 = performance.now();

  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("no WebGPU adapter");
  const features = IMPORT_FEATURES.filter((f) => adapter.features.has(f)) as GPUFeatureName[];
  const device = await adapter.requestDevice({ requiredFeatures: features });
  const canvasContext = cfg.rnwebgpu.MakeWebGPUCanvasContext(cfg.contextId, cfg.width, cfg.height);
  const format = navigator.gpu.getPreferredCanvasFormat();
  canvasContext.configure({ device, format, alphaMode: "opaque" });

  const W = Math.min(cfg.width, RENDER_WIDTH);
  const H = Math.round((cfg.height * W) / cfg.width);
  const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
  const frameTexture = device.createTexture({ size: [W, H], format, usage });
  const frameView = frameTexture.createView();
  const renderTarget = device.createTexture({ size: [W, H], format, usage });
  const renderView = renderTarget.createView();
  const blitter = new Blitter(device, format);

  const makePipeline = (external: boolean) => {
    const module = device.createShaderModule({ code: background(external), label: "vto-camera" });
    return device.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format }] },
      primitive: { topology: "triangle-list" },
    });
  };
  const externalPipeline = makePipeline(true);
  let texturePipeline: GPURenderPipeline | null = null;
  const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const uniform = device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const params = new Float32Array(24);

  const context = makeOffscreenContext(device, W, H, format, () => renderTarget);
  const renderer = new THREE.WebGPURenderer({ antialias: true, canvas: context.canvas, context, device } as never);
  await renderer.init();
  const scene = new VtoScene(renderer, { width: W, height: H, focal: H, debugOccluder: cfg.debug });
  scene.forwardOffset = cfg.forwardOffset;
  scene.setBackground(new THREE.ExternalTexture(frameTexture), { srgbEncodedStorage: true });

  // A mirrored projection (front camera) would make three cull the
  // background quad, so the mirror moves from the projection to the face
  // transform (P * M and M * face): same image, glasses where the platform
  // draws them.
  const mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
  const proj = new THREE.Matrix4();
  const faceCam = new THREE.Matrix4();
  const mirroredPose: FacePose = { matrix: new Float32Array(16), vertices: new Float32Array(0) };
  let cameraSet = false;

  const drawBackground = (input: FrameInput) => {
    const affine = input.imageTransform;
    const useAffine = !!affine && affine.length === 6;
    const rotation = useAffine ? 0 : input.rotation;
    const mirrored = useAffine ? false : input.mirrored;
    let external: GPUExternalTexture | null = null;
    let pipeline = externalPipeline;
    if (input.video) {
      external = device.importExternalTexture({ source: input.video, rotation, mirrored } as unknown as GPUExternalTextureDescriptor);
      params.set((external as unknown as { yuvToRgbMatrix?: number[] }).yuvToRgbMatrix ?? IDENTITY_YUV, 0);
    } else if (input.texture) {
      // Uploaded frames are upright RGB; mirroring goes through the UV map.
      pipeline = texturePipeline ??= makePipeline(false);
      params.set(IDENTITY_YUV, 0);
    } else {
      throw new Error("FrameInput needs a video or a texture");
    }
    if (useAffine) {
      for (let i = 0; i < 4; i++) params[16 + i] = affine[i]!;
      params[20] = affine[4]!;
      params[21] = affine[5]!;
      params[22] = 1;
    } else {
      const sideways = rotation === 90 || rotation === 270;
      const ia = (sideways ? input.height : input.width) / (sideways ? input.width : input.height);
      const ca = W / H;
      params[12] = ca > ia ? 1 : ca / ia;
      params[13] = ca > ia ? ia / ca : 1;
      // 2D textures can't be mirrored at import: flip U instead.
      if (!external && mirrored) params[12] = -params[12];
      params[22] = 0;
    }
    device.queue.writeBuffer(uniform, 0, params);
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: external ?? input.texture! },
        { binding: 1, resource: sampler },
        { binding: 2, resource: { buffer: uniform } },
      ],
    });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: frameView, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    (external as (GPUExternalTexture & { destroy?: () => void }) | null)?.destroy?.();
  };

  const drawFrame = (input: FrameInput) => {
    drawBackground(input);
    proj.fromArray(input.projectionGL as number[]);
    const mirrored = proj.elements[0] < 0;
    if (mirrored) proj.multiply(mirror);
    if (!cameraSet) {
      cameraSet = true;
      // fov / aspect for the background quad fit (focal in px from P[5]).
      scene.setCamera(W, H, (proj.elements[5] * H) / 2);
    }
    scene.setProjectionGL(proj);
    let pose = input.pose;
    if (pose && mirrored) {
      faceCam.fromArray(pose.matrix).premultiply(mirror);
      mirroredPose.matrix.set(faceCam.elements);
      mirroredPose.vertices = pose.vertices;
      pose = mirroredPose;
    }
    scene.update(pose);
    scene.render();
    blitter.blit(renderView, W / H, canvasContext.getCurrentTexture());
    canvasContext.present();
  };

  // A method of the RNWebGPU host object: call it on that object.
  const rnwebgpu = cfg.rnwebgpu;
  R = {
    device,
    scene,
    drawFrame,
    createImageBitmap: (data, options) => rnwebgpu.createImageBitmap(data, options),
    modelGeneration: 0,
  };
  return { ms: performance.now() - t0, render: `${W}x${H}` };
}

export function getRenderer() {
  return R;
}

export function stopRenderer() {
  R = null;
}

export function setFaceTopology(topology: FaceTopology) {
  R?.scene.setFaceTopology(topology);
}

// Loads glasses (GLB URL); a newer call wins over a slower older one.
export async function loadGlasses(url: string) {
  const r = R;
  if (!r) throw new Error("renderer not started");
  const generation = ++r.modelGeneration;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GLB ${url}: HTTP ${res.status}`);
  const data = await res.arrayBuffer();
  if (generation !== r.modelGeneration) return { url, stale: true };
  const { imageBitmapTexturePlugin } = require("./gltfTextures") as typeof import("./gltfTextures");
  await r.scene.loadGlasses(data, (loader) => loader.register(imageBitmapTexturePlugin(r.createImageBitmap)));
  return { url, stale: false };
}

export function setDebug(debug: boolean) {
  R?.scene.setDebugOccluder(debug);
}

export function setGlassesVisible(visible: boolean) {
  R?.scene.setGlassesVisible(visible);
}

export function setForwardOffset(offset: number) {
  if (R) R.scene.forwardOffset = offset;
}
