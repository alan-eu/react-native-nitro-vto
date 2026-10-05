import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { VtoViewMethods, VtoViewProps } from "./VtoView";
import type { WebVto } from "./web/webVto";

export type { VtoBackend, VtoViewMethods, VtoViewProps } from "./VtoView";

// Web: same component contract as native, backed by getUserMedia +
// transformers.js (MediaPipe face landmarks) + three.js on browser WebGPU.
const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.0/dist/transformers.min.js";

export interface VtoWebProps {
  /** Base URL of the MediaPipe ONNX model repos (HF layout). */
  webModelBaseUrl?: string;
  /** transformers.js ES module URL. */
  transformersUrl?: string;
  /** Test source instead of the webcam. */
  webVideoUrl?: string;
}

export const VtoView = forwardRef<VtoViewMethods, VtoViewProps & VtoWebProps>(function VtoView(
  {
    modelUrl,
    isActive = true,
    forwardOffset = 0.005,
    debug = false,
    webModelBaseUrl = "/models/",
    transformersUrl = TRANSFORMERS_URL,
    webVideoUrl,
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vto = useRef<WebVto | null>(null);
  const [ready, setReady] = useState(false);
  const props = useRef({ onModelLoaded, onFaceTracked, onGlassesDisplayed, onArUnavailable, onError, onStats, modelUrl });
  props.current = { onModelLoaded, onFaceTracked, onGlassesDisplayed, onArUnavailable, onError, onStats, modelUrl };
  const tracking = useRef(false);
  const faceTrackedOnce = useRef(false);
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
    hideGlasses: () => vto.current?.setGlassesVisible(false),
    showGlasses: () => vto.current?.setGlassesVisible(true),
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isActive) return;
    if (!navigator.gpu || (!webVideoUrl && !navigator.mediaDevices?.getUserMedia)) {
      props.current.onArUnavailable?.("device-not-capable");
      return;
    }
    let cancelled = false;
    let instance: WebVto | null = null;
    const onResize = () => instance?.layout();
    (async () => {
      const { WebVto } = await import("./web/webVto");
      instance = await WebVto.create({
        canvas,
        modelBaseUrl: webModelBaseUrl,
        transformersUrl,
        videoUrl: webVideoUrl,
        debug,
        forwardOffset,
        onEvent: (event, detail) => {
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
        },
      });
      if (cancelled) {
        instance.stop();
        return;
      }
      vto.current = instance;
      window.addEventListener("resize", onResize);
      setReady(true);
    })().catch((e) => props.current.onError?.(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      window.removeEventListener("resize", onResize);
      instance?.stop();
      vto.current = null;
      setReady(false);
      loadedUrl.current = null;
      displayedUrl.current = null;
    };
    // debug / forwardOffset are applied live below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, webModelBaseUrl, transformersUrl, webVideoUrl]);

  useEffect(() => {
    if (!ready || !vto.current) return;
    const url = modelUrl;
    vto.current
      .loadGlasses(url)
      .then((r) => {
        if (r.stale || props.current.modelUrl !== url) return;
        loadedUrl.current = url;
        props.current.onModelLoaded?.(url);
        maybeDisplayed();
      })
      .catch((e) => props.current.onError?.(e instanceof Error ? e.message : String(e)));
  }, [ready, modelUrl]);

  useEffect(() => {
    vto.current?.setDebug(debug);
    vto.current?.setForwardOffset(forwardOffset);
  }, [ready, debug, forwardOffset]);

  return (
    <View style={[styles.root, style]} {...viewProps}>
      {createElement("canvas", { ref: canvasRef, style: { width: "100%", height: "100%", display: "block" } })}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { backgroundColor: "#000", overflow: "hidden" },
});
