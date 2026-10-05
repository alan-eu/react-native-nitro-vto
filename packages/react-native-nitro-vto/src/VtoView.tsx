import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { PixelRatio, Platform, StyleSheet, View, type ViewProps } from "react-native";
import { NitroModules, type BoxedHybridObject } from "react-native-nitro-modules";
import { Canvas, installWebGPU, useCanvasRef } from "react-native-webgpu";
import { createSynchronizable, createWorkletRuntime, scheduleOnRuntime, type WorkletRuntime } from "react-native-worklets";
import type { Frame } from "react-native-vision-camera";
import type { ArUnavailableReason } from "./specs/NitroVtoView.nitro";
import type { ArFaceSession } from "./specs/ArFaceSession.nitro";
import type { FaceLandmarker } from "./specs/FaceLandmarker.nitro";
import {
  loadGlasses,
  setDebug,
  setForwardOffset,
  setGlassesVisible,
  startRenderer,
  stopRenderer,
  type RNWebGPUApi,
} from "./native/renderer";
import { startArBackend, stopArBackend, type BackendEvent } from "./native/arBackend";
import { drawMediaPipeFrame, startMediaPipeBackend, stopMediaPipeBackend } from "./native/mediapipeBackend";
import { callOnRuntime } from "./native/runtimeCall";

// "auto": the platform's AR framework (ARKit / ARCore) when available, else
// (Android) MediaPipe on VisionCamera frames.
export type VtoBackend = "auto" | "arkit" | "arcore" | "mediapipe";

const DEFAULT_MEDIAPIPE_MODEL = "https://static.alan.com/shop/pd/models/v1/face_landmarker.task";
const DEFAULT_MEDIAPIPE_SHA256 = "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff";

export interface VtoViewProps extends ViewProps {
  /** GLB URL (model authored in metres, ADR 0006 node names). */
  modelUrl: string;
  isActive?: boolean;
  /** Metres along the face's +Z between the nose bridge and the frame. */
  forwardOffset?: number;
  /** Shows the face occluder as a wireframe. */
  debug?: boolean;
  /** Tracking backend; "auto" picks the platform's AR framework, else MediaPipe. */
  backend?: VtoBackend;
  /** MediaPipe fallback model (face_landmarker.task), downloaded once and cached. */
  mediapipeModelUrl?: string;
  /** Expected SHA-256 (hex) of the model; empty to skip the check. */
  mediapipeModelSha256?: string;
  onModelLoaded?: (url: string) => void;
  /** Fires once per session, on the first tracked face. */
  onFaceTracked?: () => void;
  /** Fires when the current model is first shown on a tracked face. */
  onGlassesDisplayed?: (url: string) => void;
  /** No ARKit / ARCore: fires before falling back to MediaPipe. */
  onArUnavailable?: (reason: ArUnavailableReason) => void;
  onError?: (message: string) => void;
  /** Rendering / tracking rates, about every 2 s. */
  onStats?: (stats: string) => void;
}

export interface VtoViewMethods {
  hideGlasses(): void;
  showGlasses(): void;
}

type Mode =
  | { kind: "pending" }
  | { kind: "ar"; session: ArFaceSession }
  | { kind: "mediapipe"; landmarker: FaceLandmarker | null }
  | { kind: "unavailable" };

// One renderer runtime for the app: three.js and the WebGPU device live there.
let rendererRuntime: WorkletRuntime | null = null;
const getRendererRuntime = () => (rendererRuntime ??= createWorkletRuntime({ name: "nitro-vto-renderer" }));

const rnwebgpu = () => (globalThis as unknown as { RNWebGPU: RNWebGPUApi }).RNWebGPU;

/**
 * Glasses virtual try-on: platform face tracking (ARKit / ARCore, or MediaPipe
 * as a fallback) and a three.js renderer on react-native-webgpu.
 *
 * Camera permission must be granted before mounting. The app's Babel config
 * must run react-native-worklets in Bundle Mode with
 * `importForwarding: { relativePaths: ["react-native-nitro-vto/src"] }`.
 */
export const VtoView = forwardRef<VtoViewMethods, VtoViewProps>(function VtoView(
  {
    modelUrl,
    isActive = true,
    forwardOffset = 0.005,
    debug = false,
    backend = "auto",
    mediapipeModelUrl = DEFAULT_MEDIAPIPE_MODEL,
    mediapipeModelSha256 = DEFAULT_MEDIAPIPE_SHA256,
    onModelLoaded,
    onFaceTracked,
    onGlassesDisplayed,
    onArUnavailable,
    onError,
    onStats,
    style,
    ...viewProps
  },
  ref
) {
  const canvasRef = useCanvasRef();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "pending" });
  const [ready, setReady] = useState(false);
  // Latest callbacks / state, read from long-lived handlers.
  const props = useRef({ onModelLoaded, onFaceTracked, onGlassesDisplayed, onArUnavailable, onError, onStats, modelUrl });
  props.current = { onModelLoaded, onFaceTracked, onGlassesDisplayed, onArUnavailable, onError, onStats, modelUrl };
  const faceTrackedOnce = useRef(false);
  const tracking = useRef(false);
  const loadedUrl = useRef<string | null>(null);
  const displayedUrl = useRef<string | null>(null);

  const maybeDisplayed = () => {
    const url = loadedUrl.current;
    if (url && tracking.current && displayedUrl.current !== url) {
      displayedUrl.current = url;
      props.current.onGlassesDisplayed?.(url);
    }
  };
  const report = (e: unknown) => props.current.onError?.(e instanceof Error ? e.message : String(e));

  useImperativeHandle(ref, () => ({
    hideGlasses: () => runOnRenderer(() => {
      "worklet";
      setGlassesVisible(false);
    }),
    showGlasses: () => runOnRenderer(() => {
      "worklet";
      setGlassesVisible(true);
    }),
  }));

  // Backend selection (once): the platform AR framework when supported and
  // allowed, else MediaPipe (model downloaded, then loaded).
  useEffect(() => {
    const platformAr = Platform.OS === "ios" ? "arkit" : "arcore";
    if (backend === "auto" || backend === platformAr) {
      const s = NitroModules.createHybridObject<ArFaceSession>("ArFaceSession");
      const availability = s.checkAvailability();
      if (availability === "supported") {
        setMode({ kind: "ar", session: s });
        return;
      }
      props.current.onArUnavailable?.(availability as ArUnavailableReason);
      // The MediaPipe fallback is Android-only (iOS 17+ iPhones all have
      // ARKit face tracking).
      if (backend !== "auto" || Platform.OS === "ios") {
        setMode({ kind: "unavailable" });
        return;
      }
    } else if (backend !== "mediapipe") {
      props.current.onArUnavailable?.("device-not-capable");
      setMode({ kind: "unavailable" });
      return;
    }
    const landmarker = NitroModules.createHybridObject<FaceLandmarker>("FaceLandmarker");
    setMode({ kind: "mediapipe", landmarker: null });
    let cancelled = false;
    landmarker
      .ensureModel(mediapipeModelUrl, mediapipeModelSha256)
      .then((path) => {
        if (cancelled) return;
        landmarker.load(path);
        setMode({ kind: "mediapipe", landmarker });
      })
      .catch(report);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Renderer + backend, while active and laid out.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || !isActive) return;
    if (mode.kind !== "ar" && !(mode.kind === "mediapipe" && mode.landmarker)) return;
    // Canvas size in pixels: the swapchain, and the AR display geometry (so
    // the platform's projection has the canvas' aspect).
    const width = Math.round(size.width * PixelRatio.get());
    const height = Math.round(size.height * PixelRatio.get());
    const session = mode.kind === "ar" ? mode.session : null;
    if (session) {
      try {
        session.start(width, height);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        props.current.onArUnavailable?.(message.includes("face-tracking-unsupported") ? "face-tracking-unsupported" : "arcore-unavailable");
        setMode({ kind: "unavailable" });
        return;
      }
    }
    faceTrackedOnce.current = false;
    const onEvent = (event: BackendEvent, detail: string) => {
      if (event === "error") props.current.onError?.(detail);
      else if (event === "stats") props.current.onStats?.(detail);
      else {
        tracking.current = event === "faceTracked";
        if (tracking.current && !faceTrackedOnce.current) {
          faceTrackedOnce.current = true;
          props.current.onFaceTracked?.();
        }
        maybeDisplayed();
      }
    };
    const rt = getRendererRuntime();
    const api = rnwebgpu();
    const rendererConfig = { rnwebgpu: api, contextId: canvas.getContextId(), width, height, debug, forwardOffset };
    const arConfig = session ? { session: NitroModules.box(session), rnwebgpu: api, onEvent } : null;
    const mediapipeConfig = { rnwebgpu: api, ios: Platform.OS === "ios", onEvent };
    let cancelled = false;
    callOnRuntime(rt, async () => {
      "worklet";
      installWebGPU();
      const r = await startRenderer(rendererConfig);
      if (arConfig) startArBackend(arConfig);
      else startMediaPipeBackend(mediapipeConfig);
      return r;
    })
      .then(() => !cancelled && setReady(true))
      .catch(report);
    return () => {
      cancelled = true;
      setReady(false);
      loadedUrl.current = null;
      displayedUrl.current = null;
      scheduleOnRuntime(rt, () => {
        "worklet";
        stopArBackend();
        stopMediaPipeBackend();
        stopRenderer();
      });
      // Let the renderer drop its last frame before the session closes.
      if (session) setTimeout(() => session.stop(), 100);
    };
    // debug / forwardOffset are applied live below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasRef, size, isActive, mode]);

  // Model.
  useEffect(() => {
    if (!ready || !rendererRuntime) return;
    const url = modelUrl;
    callOnRuntime(rendererRuntime, () => {
      "worklet";
      return loadGlasses(url);
    })
      .then((r) => {
        if (r.stale || props.current.modelUrl !== url) return;
        loadedUrl.current = url;
        props.current.onModelLoaded?.(url);
        maybeDisplayed();
      })
      .catch(report);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, modelUrl]);

  useEffect(() => {
    if (!ready) return;
    runOnRenderer(() => {
      "worklet";
      setDebug(debug);
      setForwardOffset(forwardOffset);
    });
  }, [ready, debug, forwardOffset]);

  const landmarker = mode.kind === "mediapipe" ? mode.landmarker : null;
  const boxedLandmarker = useMemo(() => (landmarker ? NitroModules.box(landmarker) : null), [landmarker]);

  return (
    <View style={[styles.root, style]} {...viewProps}>
      {mode.kind === "unavailable" ? null : (
        <Canvas
          ref={canvasRef}
          style={StyleSheet.absoluteFill}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setSize((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
          }}
        />
      )}
      {ready && isActive && boxedLandmarker ? <MediaPipeCamera landmarker={boxedLandmarker} /> : null}
    </View>
  );
});

function runOnRenderer(fn: () => void) {
  if (rendererRuntime) scheduleOnRuntime(rendererRuntime, fn);
}

// Frames being tracked + drawn (camera thread -> renderer runtime).
const mediapipeInflight = createSynchronizable(0);

// VisionCamera feed for the MediaPipe backend: detection on the camera
// thread, drawing (with that frame's result) on the renderer runtime.
const MediaPipeCamera = memo(function MediaPipeCamera({ landmarker }: { landmarker: BoxedHybridObject<FaceLandmarker> }) {
  // VisionCamera is only required on this path (AR devices never load it).
  const vc = require("react-native-vision-camera") as typeof import("react-native-vision-camera");
  const runtime = getRendererRuntime();
  const onFrame = useCallback(
    (frame: Frame) => {
      "worklet";
      if (mediapipeInflight.getBlocking() >= 1) {
        frame.dispose();
        return;
      }
      mediapipeInflight.setBlocking(1);
      let result;
      try {
        result = landmarker.unbox().detect(frame);
      } catch {
        result = undefined;
      }
      scheduleOnRuntime(
        runtime,
        (f: Frame, r: typeof result) => {
          "worklet";
          drawMediaPipeFrame(f, r);
          mediapipeInflight.setBlocking(0);
        },
        frame,
        result
      );
    },
    [landmarker, runtime]
  );
  const frameOutput = vc.useFrameOutput({
    // BGRA (iOS) / RGBA (Android), physically rotated upright.
    pixelFormat: "rgb",
    enablePhysicalBufferRotation: true,
    targetResolution: CAMERA_RESOLUTION,
    dropFramesWhileBusy: true,
    onFrame,
  });
  useEffect(() => {
    frameOutput.outputOrientation = "up";
  }, [frameOutput]);
  const outputs = useMemo(() => [frameOutput], [frameOutput]);
  vc.useCamera({
    isActive: true,
    device: "front",
    outputs,
    constraints: CAMERA_CONSTRAINTS,
    // Unmirrored buffers (MediaPipe's pose is for the raw image); the
    // renderer mirrors the selfie view.
    mirrorMode: "off",
    orientationSource: "custom",
  });
  return null;
});

const CAMERA_RESOLUTION = { width: 720, height: 1280 };
const CAMERA_CONSTRAINTS = [{ fps: 30 }];

const styles = StyleSheet.create({
  root: { backgroundColor: "#000", overflow: "hidden" },
});
