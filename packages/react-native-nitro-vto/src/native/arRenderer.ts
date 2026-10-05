// Native AR backends (ARKit / ARCore), on a dedicated worklet runtime: the
// platform owns the camera and tracks the face; each frame's camera image (a
// native GPU buffer: CVPixelBuffer / AHardwareBuffer) is imported as an
// external texture and converted to RGB into the texture three.js samples as
// the background; the glasses and occluder follow the platform's face pose and
// mesh. Rendered to a react-native-webgpu canvas.
import type { BoxedHybridObject } from "react-native-nitro-modules";
import type { NativeVideoFrame } from "react-native-webgpu";
import { scheduleOnRN } from "react-native-worklets";
import type * as THREE_NS from "three/webgpu";
import type { ArFaceFrame, ArFaceSession } from "../specs/ArFaceSession.nitro";
import type { VtoScene } from "../renderer/VtoScene";
import { installWorkletPolyfills } from "./workletPolyfills";

export interface RNWebGPUApi {
  createVideoFrameFromNativeBuffer: (pointer: bigint) => NativeVideoFrame;
  MakeWebGPUCanvasContext: (contextId: number, width: number, height: number) => GPUCanvasContext & { present(): void };
  createImageBitmap: (data: ArrayBuffer | ArrayBufferView, options?: object) => Promise<ImageBitmap>;
}

export type ArRendererEvent = "faceTracked" | "faceLost" | "stats" | "error";

export interface ArRendererConfig {
  session: BoxedHybridObject<ArFaceSession>;
  rnwebgpu: RNWebGPUApi;
  contextId: number;
  width: number; // canvas size (px)
  height: number;
  debug: boolean;
  forwardOffset: number;
  onEvent: (event: ArRendererEvent, detail: string) => void; // JS thread
}

// three renders at most this wide, then the frame is scaled onto the canvas:
// full-resolution transmission made the GPU the bottleneck on mid-range phones.
const RENDER_WIDTH = 720;

// Camera image -> RGB into the background texture. View UV -> image UV is
// either the platform's affine map (ARKit's inverse displayTransform: crop,
// rotation, mirroring) or a centred cover fit (scale.xy) of an image imported
// upright. The raw samples are converted with the buffer's yuvToRgbMatrix
// (identity when the platform already samples RGB).
const BACKGROUND = /* wgsl */ `
struct P { m0: vec4f, m1: vec4f, m2: vec4f, scale: vec4f, abcd: vec4f, t: vec4f };
@group(0) @binding(0) var tex: texture_external;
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
  let c = vec4f(textureSampleBaseClampToEdge(tex, samp, v.uv).rgb, 1.0);
  return vec4f(clamp(vec3f(dot(p.m0, c), dot(p.m1, c), dot(p.m2, c)), vec3f(0.0), vec3f(1.0)), 1.0);
}`;
const IDENTITY_YUV = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

interface State {
  THREE: typeof THREE_NS;
  scene: VtoScene;
  cfg: ArRendererConfig;
  createImageBitmap: RNWebGPUApi["createImageBitmap"];
  running: boolean;
  modelGeneration: number;
}
let S: State | null = null;

// Camera-buffer import: Android AHardwareBuffers are opaque YCbCr; iOS
// CVPixelBuffers are biplanar NV12 IOSurfaces.
const IMPORT_FEATURES = [
  "rnwebgpu/native-texture",
  "dawn-multi-planar-formats",
  "opaque-ycbcr-android-for-external-texture",
  "shared-texture-memory-iosurface",
  "multi-planar-format-extended-usages",
];

export async function startArRenderer(cfg: ArRendererConfig) {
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

  const module = device.createShaderModule({ code: BACKGROUND, label: "vto-camera" });
  const pipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: "vs" },
    fragment: { module, entryPoint: "fs", targets: [{ format }] },
    primitive: { topology: "triangle-list" },
  });
  const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const uniform = device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const params = new Float32Array(24);

  const context = makeOffscreenContext(device, W, H, format, () => renderTarget);
  const renderer = new THREE.WebGPURenderer({ antialias: true, canvas: context.canvas, context, device } as never);
  await renderer.init();
  const scene = new VtoScene(renderer, { width: W, height: H, focal: H, debugOccluder: cfg.debug });
  scene.forwardOffset = cfg.forwardOffset;
  scene.setBackground(new THREE.ExternalTexture(frameTexture), { srgbEncodedStorage: true });

  const session = cfg.session.unbox();
  // A method of the RNWebGPU host object: call it on that object.
  const rnwebgpu = cfg.rnwebgpu;
  const createImageBitmap: RNWebGPUApi["createImageBitmap"] = (data, options) => rnwebgpu.createImageBitmap(data, options);
  const state: State = { THREE, scene, cfg, createImageBitmap, running: true, modelGeneration: 0 };
  S = state;

  // The front-camera projection may be mirrored (ARCore's is). three would
  // cull the background quad under a mirrored projection, so the mirror moves
  // to the face transform (P * M and M * view * face): the glasses land where
  // the platform draws them and the background keeps its own mirroring.
  const mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
  const view = new THREE.Matrix4();
  const faceWorld = new THREE.Matrix4();
  const faceCam = new THREE.Matrix4();
  const proj = new THREE.Matrix4();
  const matrix = new Float32Array(16);
  let cameraSet = false;
  let topologySet = false;
  let tracked = false;
  let frames = 0;
  let statsT = performance.now();

  const poseOf = (f: ArFaceFrame, mirrored: boolean) => {
    if (!f.hasFace) return null;
    if (!topologySet) {
      const triangles = new Uint16Array(session.getFaceTriangles());
      if (!triangles.length) return null;
      const vertexCount = new Float32Array(f.getFaceVertices()).length / 3;
      const [a = 0, b = 0] = session.bridgeVertices;
      scene.setFaceTopology({ vertexCount, triangles, bridgeVertices: [a, b] });
      topologySet = true;
    }
    view.fromArray(f.viewMatrix);
    faceWorld.fromArray(f.facePose);
    faceCam.multiplyMatrices(view, faceWorld);
    if (mirrored) faceCam.premultiply(mirror);
    matrix.set(faceCam.elements);
    return { matrix, vertices: new Float32Array(f.getFaceVertices()) };
  };

  const tick = () => {
    if (!state.running) return;
    const f = session.acquireLatestFrame();
    if (f) {
      let video: NativeVideoFrame | null = null;
      try {
        video = cfg.rnwebgpu.createVideoFrameFromNativeBuffer(f.bufferPointer);
        const affine = f.imageTransform;
        const useAffine = affine.length === 6;
        const rotation = useAffine ? 0 : f.imageRotation;
        const importMirrored = useAffine ? false : f.imageMirrored;
        const external = device.importExternalTexture({ source: video, rotation, mirrored: importMirrored } as unknown as GPUExternalTextureDescriptor);
        params.set((external as unknown as { yuvToRgbMatrix?: number[] }).yuvToRgbMatrix ?? IDENTITY_YUV, 0);
        if (useAffine) {
          params.set(affine.slice(0, 4), 16);
          params[20] = affine[4]!;
          params[21] = affine[5]!;
          params[22] = 1;
        } else {
          const sideways = rotation === 90 || rotation === 270;
          const ia = (sideways ? f.height : f.width) / (sideways ? f.width : f.height);
          const ca = W / H;
          params[12] = ca > ia ? 1 : ca / ia;
          params[13] = ca > ia ? ia / ca : 1;
          params[22] = 0;
        }
        device.queue.writeBuffer(uniform, 0, params);
        const bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: external },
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
        (external as GPUExternalTexture & { destroy?: () => void }).destroy?.();

        proj.fromArray(f.projectionMatrix);
        const mirrored = proj.elements[0] < 0;
        if (mirrored) proj.multiply(mirror);
        if (!cameraSet) {
          cameraSet = true;
          // fov / aspect for the background quad fit (focal in px from P[5]).
          scene.setCamera(W, H, (proj.elements[5] * H) / 2);
        }
        scene.setProjectionGL(proj);
        const pose = poseOf(f, mirrored);
        scene.update(pose);
        if (!!pose !== tracked) {
          tracked = !!pose;
          scheduleOnRN(cfg.onEvent, tracked ? "faceTracked" : "faceLost", "");
        }
        scene.render();
        blitter.blit(renderView, W / H, canvasContext.getCurrentTexture());
        canvasContext.present();
        frames++;
        const now = performance.now();
        if (now - statsT > 2000) {
          scheduleOnRN(cfg.onEvent, "stats", `${((frames * 1000) / (now - statsT)).toFixed(1)} fps drawn · tracker ${session.status}`);
          frames = 0;
          statsT = now;
        }
      } catch (e) {
        state.running = false;
        scheduleOnRN(cfg.onEvent, "error", e instanceof Error ? e.message : String(e));
      } finally {
        video?.release();
        f.release();
      }
    }
    setTimeout(tick, 4);
  };
  tick();
  return { ms: performance.now() - t0, render: `${W}x${H}` };
}

export function stopArRenderer() {
  if (S) S.running = false;
  S = null;
}

// Loads glasses (GLB URL); a newer call wins over a slower older one.
export async function loadArGlasses(url: string) {
  const s = S;
  if (!s) throw new Error("renderer not started");
  const generation = ++s.modelGeneration;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GLB ${url}: HTTP ${res.status}`);
  const data = await res.arrayBuffer();
  if (generation !== s.modelGeneration) return { url, stale: true };
  const { imageBitmapTexturePlugin } = require("./gltfTextures") as typeof import("./gltfTextures");
  await s.scene.loadGlasses(data, (loader) => loader.register(imageBitmapTexturePlugin(s.createImageBitmap)));
  return { url, stale: false };
}

export function setArDebug(debug: boolean) {
  S?.scene.setDebugOccluder(debug);
}

export function setArGlassesVisible(visible: boolean) {
  S?.scene.setGlassesVisible(visible);
}

export function setArForwardOffset(offset: number) {
  if (S) S.scene.forwardOffset = offset;
}
