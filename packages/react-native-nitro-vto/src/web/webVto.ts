// Web backend + renderer: getUserMedia camera, MediaPipe face landmarks
// through transformers.js (onnxruntime-web, WebGPU), pose from the landmarks,
// and the shared three.js VtoScene on a <canvas> (browser WebGPU).
import * as THREE from "three/webgpu";
import type * as Transformers from "@huggingface/transformers";
import { VtoScene } from "../renderer/VtoScene";
import { CANONICAL_TRIANGLES } from "../tracking/canonicalFace";
import type { ImageSampler, Roi } from "../tracking/faceTracker";
import { focalFromFov } from "../tracking/pose";
import { loadTransformersFaceModels } from "../tracking/transformersModels";
import { VtoSession } from "../tracking/vtoSession";

export type WebVtoEvent = "faceTracked" | "faceLost" | "stats" | "error";

export interface WebVtoOptions {
  canvas: HTMLCanvasElement;
  // Base URL of the HF-style model repos (<base>/mediapipe-face_detector/...).
  modelBaseUrl: string;
  // transformers.js ES module URL. Loaded by the browser at runtime: Metro
  // can't bundle onnxruntime-web (dynamic import(), WASM).
  transformersUrl: string;
  // Test source instead of the webcam: a video (looped), or an image animated
  // with synthetic head motion (hidden tabs, e.g. automation, don't play video).
  videoUrl?: string;
  debug: boolean;
  forwardOffset: number;
  onEvent: (event: WebVtoEvent, detail: string) => void;
}

// Webcams don't report intrinsics; ~60° vertical FOV is typical. Pose and the
// render camera share the same focal, so the overlay stays registered anyway.
const VFOV = 60;
// Working resolution (long side): inference only sees 128 / 256 px crops.
const MAX_FRAME = 1280;

export class WebVto {
  private stream: MediaStream | null = null;
  private video = document.createElement("video");
  private image: HTMLImageElement | null = null;
  private readonly t0 = performance.now();
  // The current frame: the camera cover-cropped to the view's aspect and
  // mirrored (selfie view). Tracking, background and camera all use it.
  private frame = document.createElement("canvas");
  private frameCtx = this.frame.getContext("2d", { willReadFrequently: true })!;
  private crop = new OffscreenCanvas(256, 256);
  private cropCtx = this.crop.getContext("2d", { willReadFrequently: true })!;
  private background: THREE.CanvasTexture | null = null;
  private running = false;
  private tracked = false;
  private modelGeneration = 0;

  private constructor(
    private opts: WebVtoOptions,
    private renderer: THREE.WebGPURenderer,
    private scene: VtoScene,
    private session: VtoSession
  ) {}

  static async create(opts: WebVtoOptions) {
    const renderer = new THREE.WebGPURenderer({ canvas: opts.canvas, antialias: true });
    await renderer.init();
    const scene = new VtoScene(renderer, { width: 1, height: 1, focal: 1, debugOccluder: opts.debug });
    scene.forwardOffset = opts.forwardOffset;
    // MediaPipe's canonical topology (468 vertices), bridge 351 / 122.
    scene.setFaceTopology({ vertexCount: 468, triangles: CANONICAL_TRIANGLES, bridgeVertices: [351, 122] });

    // Hidden from Metro: a native browser import of an absolute URL.
    const importUrl = new Function("url", "return import(url)") as (url: string) => Promise<typeof Transformers>;
    const transformers = await importUrl(opts.transformersUrl);
    const { env } = transformers;
    const base = new URL(opts.modelBaseUrl, location.href);
    env.allowLocalModels = false;
    env.allowRemoteModels = true;
    env.remoteHost = `${base.origin}/`;
    // e.g. "/models/" -> "models/{model}/", "/shop/vto/models" -> "shop/vto/models/{model}/".
    const path = base.pathname.replace(/^\/+|\/+$/g, "");
    env.remotePathTemplate = path ? `${path}/{model}/` : "{model}/";
    const models = await loadTransformersFaceModels({ transformers, device: "webgpu" });
    const session = new VtoSession(models, { width: 1, height: 1, focal: 1 });

    const vto = new WebVto(opts, renderer, scene, session);
    await vto.startCamera();
    vto.running = true;
    vto.loop();
    return vto;
  }

  private async startCamera() {
    this.video.muted = true;
    this.video.playsInline = true;
    if (this.opts.videoUrl && /\.(jpe?g|png|webp)$/i.test(this.opts.videoUrl)) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      // onload, not decode(): decode() doesn't settle in hidden tabs.
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error(`could not load ${img.src}`));
        img.src = this.opts.videoUrl!;
      });
      this.image = img;
      this.layout();
      return;
    }
    if (this.opts.videoUrl) {
      this.video.loop = true;
      this.video.crossOrigin = "anonymous";
      this.video.src = this.opts.videoUrl;
    } else {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 1280, height: 720 } });
      this.video.srcObject = this.stream;
    }
    await this.video.play();
    this.layout();
  }

  // Sizes the frame / renderer / camera to the canvas' displayed size.
  layout() {
    const canvas = this.opts.canvas;
    const cssW = canvas.clientWidth || 1;
    const cssH = canvas.clientHeight || 1;
    const scale = MAX_FRAME / Math.max(cssW, cssH);
    this.frame.width = Math.round(cssW * scale);
    this.frame.height = Math.round(cssH * scale);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setSize(cssW, cssH, false);
    // Focal of the cover-cropped frame, from the camera's vertical FOV.
    const vw = (this.image ? this.image.naturalWidth : this.video.videoWidth) || 1280;
    const vh = (this.image ? this.image.naturalHeight : this.video.videoHeight) || 720;
    const cover = Math.max(this.frame.width / vw, this.frame.height / vh);
    const focal = focalFromFov(vh, VFOV) * cover;
    this.scene.setCamera(this.frame.width, this.frame.height, focal);
    this.session.camera = { width: this.frame.width, height: this.frame.height, focal };
    this.session.reset();
    this.background?.dispose();
    this.background = new THREE.CanvasTexture(this.frame);
    this.background.colorSpace = THREE.SRGBColorSpace;
    this.scene.setBackground(this.background);
  }

  private drawFrame() {
    const { frame, frameCtx: ctx, video, image } = this;
    const source = image ?? video;
    const vw = image ? image.naturalWidth : video.videoWidth;
    const vh = image ? image.naturalHeight : video.videoHeight;
    if (!vw || !vh) return false;
    const cover = Math.max(frame.width / vw, frame.height / vh);
    const dw = vw * cover;
    const dh = vh * cover;
    ctx.save();
    if (image) {
      // Synthetic head motion: roll, zoom and pan around the frame centre.
      const t = (performance.now() - this.t0) / 1000;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, frame.width, frame.height);
      ctx.translate(frame.width / 2, frame.height / 2);
      ctx.rotate(0.25 * Math.sin((2 * Math.PI * t) / 4));
      const z = 1 + 0.2 * Math.sin((2 * Math.PI * t) / 5);
      ctx.scale(z, z);
      ctx.translate(-frame.width / 2 + 40 * Math.sin((2 * Math.PI * t) / 3), -frame.height / 2);
    } else {
      ctx.translate(frame.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, (frame.width - dw) / 2, (frame.height - dh) / 2, dw, dh);
    ctx.restore();
    return true;
  }

  // Canvas-2D ROI sampler: crop / rotate / scale with a canvas transform.
  private sampler: ImageSampler = {
    width: 0,
    height: 0,
    sample: (roi: Roi, n: number, lo: number, hi: number) => {
      const { crop, cropCtx: ctx } = this;
      if (crop.width !== n) {
        crop.width = n;
        crop.height = n;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, n, n);
      ctx.translate(n / 2, n / 2);
      ctx.scale(n / roi.size, n / roi.size);
      ctx.rotate(-roi.rotation);
      ctx.translate(-roi.cx, -roi.cy);
      ctx.drawImage(this.frame, 0, 0);
      const px = ctx.getImageData(0, 0, n, n).data;
      const out = new Float32Array(n * n * 3);
      const k = (hi - lo) / 255;
      for (let i = 0, j = 0; i < px.length; i += 4, j += 3) {
        out[j] = px[i] * k + lo;
        out[j + 1] = px[i + 1] * k + lo;
        out[j + 2] = px[i + 2] * k + lo;
      }
      return out;
    },
  };

  private frames = 0;
  private statsT = performance.now();

  private loop = async () => {
    if (!this.running) return;
    try {
      if (this.drawFrame()) {
        this.background!.needsUpdate = true;
        this.sampler.width = this.frame.width;
        this.sampler.height = this.frame.height;
        const f = await this.session.step(this.sampler, performance.now());
        this.scene.update(f.pose);
        this.scene.render();
        if (!!f.pose !== this.tracked) {
          this.tracked = !!f.pose;
          this.opts.onEvent(this.tracked ? "faceTracked" : "faceLost", "");
        }
        this.frames++;
        const now = performance.now();
        if (now - this.statsT > 2000) {
          const t = f.timing;
          this.opts.onEvent(
            "stats",
            `${((this.frames * 1000) / (now - this.statsT)).toFixed(1)} fps drawn · inference ${t.inferMs.toFixed(1)}ms (transformers.js webgpu)`
          );
          this.frames = 0;
          this.statsT = now;
        }
      }
    } catch (e) {
      this.opts.onEvent("error", e instanceof Error ? e.message : String(e));
    }
    if (!this.running) return;
    // rAF is paused in hidden tabs (e.g. automation windows): keep ticking.
    if (document.visibilityState === "hidden") this.tick.port2.postMessage(0);
    else requestAnimationFrame(this.loop);
  };
  // Hidden tabs throttle timers to ~1 Hz; message ports are not throttled.
  private tick = (() => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => this.loop();
    return channel;
  })();

  // Loads glasses (GLB URL); a newer call wins over a slower older one.
  async loadGlasses(url: string) {
    const generation = ++this.modelGeneration;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`GLB ${url}: HTTP ${res.status}`);
    const data = await res.arrayBuffer();
    if (generation !== this.modelGeneration) return { url, stale: true };
    await this.scene.loadGlasses(data);
    return { url, stale: false };
  }

  setDebug(debug: boolean) {
    this.scene.setDebugOccluder(debug);
  }

  setGlassesVisible(visible: boolean) {
    this.scene.setGlassesVisible(visible);
  }

  setForwardOffset(offset: number) {
    this.scene.forwardOffset = offset;
  }

  stop() {
    this.running = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.video.pause();
    this.renderer.dispose();
  }
}
