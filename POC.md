# PoC: unified three.js renderer + pluggable tracking backends

Branch `poc/webgpu-unified`. Goal: one renderer (three.js `WebGPURenderer`) on every platform —
react-native-webgpu on mobile, browser WebGPU on web — fed by the best tracking backend available.
Filament is not used on this branch (it stays on `main`).

Prior art: the `skia-threejs-explo` spike (ARCore → AHardwareBuffer → react-native-webgpu → three.js
at 30 fps on a Galaxy A54 / ~26 fps camera-bound on a Pixel 5, refractive lenses).

## Tracking backends

All produce, per camera frame: the camera image as a GPU external texture (+ rotation/mirroring),
the face pose (face-local → camera, metres), the face mesh vertices, and the mesh topology
(triangles, hole loops to close, nose-bridge vertices).

| Backend | Platform | Camera | Face data | Mesh |
|---|---|---|---|---|
| `arkit` | iOS (A12+) | ARKit `ARFrame.capturedImage` (CVPixelBuffer, NV12) | `ARFaceAnchor` transform + geometry | 1220 vertices, bridge 818/366 |
| `arcore` | Android (ARCore certified, API 27+) | ARCore `EXPOSE_HARDWARE_BUFFER` (AHardwareBuffer, opaque YCbCr) | `AugmentedFace` centre pose + mesh | 468 vertices, bridge 351/122 |
| `mediapipe` | Android/iOS fallback | VisionCamera frames | MediaPipe Tasks `FaceLandmarker` (GPU), model downloaded at runtime | 468 (+10 iris), bridge 351/122 |
| `web` | browser | `getUserMedia` | transformers.js + MediaPipe ONNX graphs on WebGPU | 468, bridge 351/122 |

Selection: automatic (`arkit`/`arcore` when supported, else `mediapipe`; `web` on web), overridable by prop.

## Renderer

`VtoScene` (three.js): camera background, glasses (GLB, temple articulation), depth-only face
occluder (holes closed) + back plane, refractive lenses (`KHR_materials_transmission`).
Mobile: runs on a worklet runtime, renders to a react-native-webgpu `<Canvas>`; GLB textures decoded
with `RNWebGPU.createImageBitmap`. Web: same scene on a `<canvas>`.

## Public API

A `VtoView` component keeping the `NitroVtoView` contract where it applies (`modelUrl`, `isActive`,
`isClipOn`, `forwardOffset`, `debug`, `onModelLoaded`, `onFaceTracked`, `onGlassesDisplayed`,
`onArUnavailable`), plus `backend?: 'auto' | 'arkit' | 'arcore' | 'mediapipe'` and the fallback
model URLs.

## Stages

1. [x] Android `arcore` backend + three.js renderer in the package; example app on the spike's stack
       (Expo 58 / RN 0.88 / worklets 0.13 Bundle Mode / react-native-webgpu 0.10). `VtoView` renders on
       the Galaxy A54 (glasses from static.alan.com, textures via `RNWebGPU.createImageBitmap`).
2. [x] iOS `arkit` backend (ARKit twin). iPhone 16e: 60 fps drawn (ARKit's rate) with refractive lenses.
       ARKit's `420f` (full-range biplanar) buffers aren't importable by Dawn ("Unsupported IOSurface
       format"), so frames are converted to BGRA with `VTPixelTransferSession` (~2 ms). The background
       uses ARKit's inverse `displayTransform` (crop / rotation / mirroring), like the Filament path.
3. [x] Backend interface + `VtoView` component + automatic selection. `native/renderer.ts` takes a
       generic `FrameInput` (camera buffer + orientation, GL projection, face pose); `native/arBackend.ts`
       feeds it from ARKit / ARCore. `backend` prop: `auto` → the platform AR framework (MediaPipe
       fallback: stage 5).
4. [x] `web` backend + web renderer (`VtoView.web.tsx`, `web/webVto.ts`): getUserMedia, transformers.js
       (onnxruntime-web, WebGPU) on MediaPipe's ONNX graphs, pose solver, the same `VtoScene`. Chrome
       (M-series Mac): ~85–115 fps, inference ~5 ms. transformers.js is loaded at runtime from jsdelivr
       (`transformersUrl` prop): Metro can't bundle onnxruntime-web (`import(variable)`, WASM). Web
       models: `webModelBaseUrl` (example serves them from `public/models`, to be hosted). static.alan.com
       sends no CORS headers, so browsers can't fetch its GLBs (the example serves `misc/models` locally).
       Test source: `?video=<image|video url>` (images get synthetic motion; hidden tabs don't play video).
5. [x] `mediapipe` fallback with async model download. `FaceLandmarker` Nitro object (MediaPipe Tasks
       Vision 1.0.0, GPU delegate, VIDEO mode) on VisionCamera frames; `ensureModel(url, sha256)`
       downloads `face_landmarker.task` once into the app cache and verifies it. Pose = MediaPipe's
       facial transformation matrix (cm → m) with a 63° projection; occluder = canonical face.
       `backend="auto"` falls back to it when ARKit / ARCore is unavailable (`backend="mediapipe"` forces
       it). Galaxy A54: ~10 fps drawn (detection on the camera thread + CPU frame upload).
       **Android only**: MediaPipe's iOS pods hang React Native at startup (bisected: white screen
       with them, fine without), and iOS doesn't need a fallback — iOS 17 (react-native-webgpu's
       minimum) only runs on A12+ iPhones, which all support ARKit face tracking. On iOS the
       `FaceLandmarker` is a stub and `VtoView` reports `onArUnavailable` (e.g. old iPads).
6. [x] Remove Filament code from the branch; [ADR 0023](./adrs/0023-unified-threejs-renderer-pluggable-tracking.md).

PoC shortcut: `noUncheckedIndexedAccess` is off in the package tsconfig (the ported numerical code
indexes typed arrays everywhere).

Not in the first pass (Filament features to port later): IBL + AR light estimation, clip-on lens
material, preview mode (orbit camera), SSAO/TAA.
