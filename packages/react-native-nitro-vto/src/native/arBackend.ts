// ARKit / ARCore backend: the platform owns the camera and tracks the face.
// Polls the native session for its latest frame and hands it to the renderer
// (same worklet runtime).
import type { BoxedHybridObject } from "react-native-nitro-modules";
import type { NativeVideoFrame } from "react-native-webgpu";
import { scheduleOnRN } from "react-native-worklets";
import type { ArFaceFrame, ArFaceSession } from "../specs/ArFaceSession.nitro";
import type { FacePose } from "../renderer/types";
import { getRenderer, setFaceTopology, type RNWebGPUApi } from "./renderer";

export type BackendEvent = "faceTracked" | "faceLost" | "stats" | "error";

export interface ArBackendConfig {
  session: BoxedHybridObject<ArFaceSession>;
  rnwebgpu: RNWebGPUApi;
  onEvent: (event: BackendEvent, detail: string) => void; // JS thread
}

let running = false;

export function startArBackend(cfg: ArBackendConfig) {
  const session = cfg.session.unbox();
  // face-local -> camera = view * face (both from the platform).
  const view = new Float32Array(16);
  const face = new Float32Array(16);
  const pose: FacePose = { matrix: new Float32Array(16), vertices: new Float32Array(0) };
  let topologySet = false;
  let tracked = false;
  let frames = 0;
  let statsT = performance.now();

  const poseOf = (f: ArFaceFrame): FacePose | null => {
    if (!f.hasFace) return null;
    const vertices = new Float32Array(f.getFaceVertices());
    if (!topologySet) {
      const triangles = new Uint16Array(session.getFaceTriangles());
      if (!triangles.length) return null;
      const [a = 0, b = 0] = session.bridgeVertices;
      setFaceTopology({ vertexCount: vertices.length / 3, triangles, bridgeVertices: [a, b] });
      topologySet = true;
    }
    view.set(f.viewMatrix);
    face.set(f.facePose);
    multiply(pose.matrix, view, face);
    pose.vertices = vertices;
    return pose;
  };

  running = true;
  const tick = () => {
    if (!running) return;
    const r = getRenderer();
    const f = session.acquireLatestFrame();
    if (f && r) {
      let video: NativeVideoFrame | null = null;
      try {
        video = cfg.rnwebgpu.createVideoFrameFromNativeBuffer(f.bufferPointer);
        const p = poseOf(f);
        r.drawFrame({
          video,
          width: f.width,
          height: f.height,
          imageTransform: f.imageTransform,
          rotation: f.imageRotation,
          mirrored: f.imageMirrored,
          projectionGL: f.projectionMatrix,
          pose: p,
        });
        if (!!p !== tracked) {
          tracked = !!p;
          scheduleOnRN(cfg.onEvent, tracked ? "faceTracked" : "faceLost", "");
        }
        frames++;
        const now = performance.now();
        if (now - statsT > 2000) {
          scheduleOnRN(cfg.onEvent, "stats", `${((frames * 1000) / (now - statsT)).toFixed(1)} fps drawn · tracker ${session.status}`);
          frames = 0;
          statsT = now;
        }
      } catch (e) {
        running = false;
        scheduleOnRN(cfg.onEvent, "error", e instanceof Error ? e.message : String(e));
      } finally {
        video?.release();
        f.release();
      }
    } else {
      f?.release();
    }
    setTimeout(tick, 4);
  };
  tick();
}

export function stopArBackend() {
  running = false;
}

// out = a * b (column-major 4x4).
function multiply(out: Float32Array, a: Float32Array, b: Float32Array) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!;
      out[c * 4 + r] = s;
    }
  }
}
