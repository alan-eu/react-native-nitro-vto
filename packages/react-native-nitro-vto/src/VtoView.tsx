import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { PixelRatio, Platform, StyleSheet, View, type ViewProps } from "react-native";
import { NitroModules } from "react-native-nitro-modules";
import { Canvas, useCanvasRef } from "react-native-webgpu";
import { createWorkletRuntime, scheduleOnRuntime, type WorkletRuntime } from "react-native-worklets";
import { installWebGPU } from "react-native-webgpu";
import type { ArUnavailableReason } from "./specs/NitroVtoView.nitro";
import type { ArFaceSession } from "./specs/ArFaceSession.nitro";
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
import { callOnRuntime } from "./native/runtimeCall";

// "auto": the platform's AR framework (ARKit / ARCore) when available.
export type VtoBackend = "auto" | "arkit" | "arcore";

export interface VtoViewProps extends ViewProps {
  /** GLB URL (model authored in metres, ADR 0006 node names). */
  modelUrl: string;
  isActive?: boolean;
  /** Metres along the face's +Z between the nose bridge and the frame. */
  forwardOffset?: number;
  /** Shows the face occluder as a wireframe. */
  debug?: boolean;
  /** Tracking backend; "auto" picks the platform's AR framework. */
  backend?: VtoBackend;
  onModelLoaded?: (url: string) => void;
  /** Fires once per session, on the first tracked face. */
  onFaceTracked?: () => void;
  /** Fires when the current model is first shown on a tracked face. */
  onGlassesDisplayed?: (url: string) => void;
  onArUnavailable?: (reason: ArUnavailableReason) => void;
  onError?: (message: string) => void;
  /** Rendering / tracking rates, about every 2 s. */
  onStats?: (stats: string) => void;
}

export interface VtoViewMethods {
  hideGlasses(): void;
  showGlasses(): void;
}

// One renderer runtime for the app: three.js and the WebGPU device live there.
let rendererRuntime: WorkletRuntime | null = null;

const rnwebgpu = () => (globalThis as unknown as { RNWebGPU: RNWebGPUApi }).RNWebGPU;

/**
 * Glasses virtual try-on: platform face tracking (ARKit / ARCore) and a
 * three.js renderer on react-native-webgpu.
 *
 * Camera permission must be granted before mounting. The app's Babel config
 * must run react-native-worklets in Bundle Mode with
 * `importForwarding: { relativePaths: ["react-native-nitro-vto/src"] }`.
 */
export const VtoView = forwardRef<VtoViewMethods, VtoViewProps>(function VtoView(
  { modelUrl, isActive = true, forwardOffset = 0.005, debug = false, backend = "auto", onModelLoaded, onFaceTracked, onGlassesDisplayed, onArUnavailable, onError, onStats, style, ...viewProps },
  ref
) {
  const canvasRef = useCanvasRef();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  // Latest callbacks / state, read from long-lived handlers.
  const props = useRef({ onModelLoaded, onFaceTracked, onGlassesDisplayed, onArUnavailable, onError, onStats, modelUrl });
  props.current = { onModelLoaded, onFaceTracked, onGlassesDisplayed, onArUnavailable, onError, onStats, modelUrl };
  const session = useRef<ArFaceSession | null>(null);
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

  // Backend availability (once).
  useEffect(() => {
    const platformAr = Platform.OS === "ios" ? "arkit" : "arcore";
    if (backend !== "auto" && backend !== platformAr) {
      setUnavailable(true);
      props.current.onArUnavailable?.("device-not-capable");
      return;
    }
    const s = NitroModules.createHybridObject<ArFaceSession>("ArFaceSession");
    const availability = s.checkAvailability();
    if (availability !== "supported") {
      setUnavailable(true);
      props.current.onArUnavailable?.(availability as ArUnavailableReason);
      return;
    }
    session.current = s;
  }, []);

  // Session + renderer, while active and laid out.
  useEffect(() => {
    const s = session.current;
    const canvas = canvasRef.current;
    if (!s || !canvas || !size || !isActive || unavailable) return;
    // Canvas size in pixels: the swapchain, and the AR display geometry (so
    // the platform's projection has the canvas' aspect).
    const width = Math.round(size.width * PixelRatio.get());
    const height = Math.round(size.height * PixelRatio.get());
    try {
      s.start(width, height);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const reason = message.includes("face-tracking-unsupported") ? "face-tracking-unsupported" : "arcore-unavailable";
      setUnavailable(true);
      props.current.onArUnavailable?.(reason);
      return;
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
    const rt = (rendererRuntime ??= createWorkletRuntime({ name: "nitro-vto-renderer" }));
    const api = rnwebgpu();
    const rendererConfig = { rnwebgpu: api, contextId: canvas.getContextId(), width, height, debug, forwardOffset };
    const backendConfig = { session: NitroModules.box(s), rnwebgpu: api, onEvent };
    let cancelled = false;
    callOnRuntime(rt, async () => {
      "worklet";
      installWebGPU();
      const r = await startRenderer(rendererConfig);
      startArBackend(backendConfig);
      return r;
    })
      .then(() => !cancelled && setReady(true))
      .catch((e) => props.current.onError?.(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      setReady(false);
      loadedUrl.current = null;
      displayedUrl.current = null;
      scheduleOnRuntime(rt, () => {
        "worklet";
        stopArBackend();
        stopRenderer();
      });
      // Let the renderer drop its last frame before the session closes.
      setTimeout(() => s.stop(), 100);
    };
    // debug / forwardOffset are applied live below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasRef, size, isActive, unavailable]);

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
      .catch((e) => props.current.onError?.(e instanceof Error ? e.message : String(e)));
  }, [ready, modelUrl]);

  useEffect(() => {
    if (!ready) return;
    runOnRenderer(() => {
      "worklet";
      setDebug(debug);
      setForwardOffset(forwardOffset);
    });
  }, [ready, debug, forwardOffset]);

  return (
    <View style={[styles.root, style]} {...viewProps}>
      {unavailable ? null : (
        <Canvas
          ref={canvasRef}
          style={StyleSheet.absoluteFill}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setSize((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
          }}
        />
      )}
    </View>
  );
});

function runOnRenderer(fn: () => void) {
  if (rendererRuntime) scheduleOnRuntime(rendererRuntime, fn);
}

const styles = StyleSheet.create({
  root: { backgroundColor: "#000", overflow: "hidden" },
});
