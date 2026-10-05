// MediaPipe fallback backend (devices without ARKit / ARCore): VisionCamera
// owns the camera; the camera thread runs the native FaceLandmarker on each
// frame and forwards frame + result here (renderer runtime).
import type { Frame } from "react-native-vision-camera";
import { scheduleOnRN } from "react-native-worklets";
import type { FaceLandmarks } from "../specs/FaceLandmarker.nitro";
import type { FacePose } from "../renderer/types";
import { CANONICAL_TRIANGLES, CANONICAL_VERTICES } from "../tracking/canonicalFace";
import { getRenderer, setFaceTopology, type RNWebGPUApi } from "./renderer";
import type { BackendEvent } from "./arBackend";

export interface MediaPipeBackendConfig {
  rnwebgpu: RNWebGPUApi;
  // From the JS thread: react-native's Platform isn't available in worklet
  // runtimes (TurboModule access).
  ios: boolean;
  onEvent: (event: BackendEvent, detail: string) => void; // JS thread
}

// MediaPipe's geometry pipeline solves the pose for a perspective camera with
// this vertical FOV over the (upright) input image.
const MEDIAPIPE_VFOV = 63;

let cfg: MediaPipeBackendConfig | null = null;
let tracked = false;
let frames = 0;
let statsT = 0;
let staging: GPUTexture | null = null;
const pose: FacePose = { matrix: new Float32Array(16), vertices: new Float32Array(0) };
const projection = new Float32Array(16);

export function startMediaPipeBackend(config: MediaPipeBackendConfig) {
  cfg = config;
  tracked = false;
  frames = 0;
  statsT = performance.now();
  // Canonical face (cm -> m) as the occluder: MediaPipe's pose maps the
  // canonical model, not the live mesh.
  pose.vertices = new Float32Array(CANONICAL_VERTICES.length);
  for (let i = 0; i < CANONICAL_VERTICES.length; i++) pose.vertices[i] = CANONICAL_VERTICES[i] * 0.01;
  setFaceTopology({ vertexCount: CANONICAL_VERTICES.length / 3, triangles: CANONICAL_TRIANGLES, bridgeVertices: [351, 122] });
}

export function stopMediaPipeBackend() {
  cfg = null;
  staging?.destroy();
  staging = null;
}

// Perspective projection (GL clip space) of the camera image, cover-fitted
// into the canvas, mirrored for the selfie view.
function makeProjection(imageW: number, imageH: number, canvasAspect: number) {
  const f = 1 / Math.tan((MEDIAPIPE_VFOV * Math.PI) / 360);
  const imageAspect = imageW / imageH;
  // NDC of the image -> NDC of the canvas: the cover fit shows a part of it.
  const cover = Math.max(canvasAspect / imageAspect, 1 / 1);
  const sx = (cover * imageAspect) / canvasAspect;
  const sy = cover;
  const near = 0.01;
  const far = 10;
  projection.fill(0);
  projection[0] = -(f / imageAspect) * sx; // mirrored (selfie)
  projection[5] = f * sy;
  projection[10] = -(far + near) / (far - near);
  projection[11] = -1;
  projection[14] = (-2 * far * near) / (far - near);
}

export function drawMediaPipeFrame(frame: Frame, result: FaceLandmarks | undefined) {
  const r = getRenderer();
  const c = cfg;
  try {
    if (!r || !c) return;
    const W = frame.width;
    const H = frame.height;
    let video = null;
    let texture: GPUTextureView | undefined;
    if (c.ios) {
      // BGRA CVPixelBuffer, imported zero-copy.
      const nb = frame.getNativeBuffer();
      video = c.rnwebgpu.createVideoFrameFromNativeBuffer(nb.pointer);
      nb.release();
    } else {
      // CameraX analysis buffers are CPU-only: upload.
      if (!staging || staging.width !== W || staging.height !== H) {
        staging?.destroy();
        staging = r.device.createTexture({
          size: [W, H],
          format: "rgba8unorm",
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
        });
      }
      r.device.queue.writeTexture({ texture: staging }, frame.getPixelBuffer(), { bytesPerRow: frame.bytesPerRow, rowsPerImage: H }, { width: W, height: H });
      texture = staging.createView();
    }
    const canvasAspect = r.scene.camera.aspect || W / H;
    makeProjection(W, H, canvasAspect);
    let p: FacePose | null = null;
    if (result) {
      // cm -> m: rotation part unchanged, translation / 100.
      const m = result.matrix;
      for (let i = 0; i < 16; i++) pose.matrix[i] = m[i];
      pose.matrix[12] = m[12] * 0.01;
      pose.matrix[13] = m[13] * 0.01;
      pose.matrix[14] = m[14] * 0.01;
      p = pose;
    }
    try {
      r.drawFrame({ video: video ?? undefined, texture, width: W, height: H, rotation: 0, mirrored: true, projectionGL: projection, pose: p });
    } finally {
      video?.release();
    }
    if (!!p !== tracked) {
      tracked = !!p;
      scheduleOnRN(c.onEvent, tracked ? "faceTracked" : "faceLost", "");
    }
    frames++;
    const now = performance.now();
    if (now - statsT > 2000) {
      scheduleOnRN(c.onEvent, "stats", `${((frames * 1000) / (now - statsT)).toFixed(1)} fps drawn · MediaPipe fallback`);
      frames = 0;
      statsT = now;
    }
  } catch (e) {
    if (c) scheduleOnRN(c.onEvent, "error", e instanceof Error ? e.message : String(e));
  } finally {
    frame.dispose();
  }
}
