# Unified three.js renderer on WebGPU, pluggable tracking backends

Supersedes [ADR 0001](./0001-use-filament.md) on the `poc/webgpu-unified` branch.

## Context and Problem Statement

The library renders with Filament, natively, on top of ARKit / ARCore: two native renderers that
share no code (constants mirrored by hand, ADR 0008), no web support, and no fallback for devices
without ARKit / ARCore. Can one renderer serve iOS, Android and the web, with the tracking source
chosen per device, while keeping the camera image zero-copy and frame rates on mobile?

## Considered Options

* Keep Filament per platform, add a separate web renderer
* three.js `WebGPURenderer` everywhere: react-native-webgpu on mobile, browser WebGPU on web, fed
  by pluggable tracking backends
* JS-side tracking everywhere (transformers.js + MediaPipe graphs on a WebGPU ONNX shim)

## Decision Outcome

Chosen option: "three.js `WebGPURenderer` everywhere", because one scene (`VtoScene`) covers all
platforms, the platform AR frameworks keep tracking native, and the camera buffers they expose
import into WebGPU without copies.

Backends (each delivers a camera image, a face pose and a face mesh with its topology):

| Backend | Platform | Camera → GPU | Face |
|---|---|---|---|
| ARKit | iOS | `ARFrame.capturedImage` → BGRA (VideoToolbox, ~2 ms) → IOSurface import | `ARFaceAnchor` (1220 vertices) |
| ARCore | Android | `TextureUpdateMode.EXPOSE_HARDWARE_BUFFER` → AHardwareBuffer import (opaque YCbCr) | `AugmentedFace` (468 vertices) |
| MediaPipe | Android fallback | VisionCamera frames, CPU upload | MediaPipe Tasks FaceLandmarker (GPU), model downloaded at runtime |
| transformers.js | web | `getUserMedia` | MediaPipe ONNX graphs on onnxruntime-web (WebGPU) |

JS-side tracking on mobile was measured and rejected: on mid-range Android its inference (a custom
WebGPU ONNX runtime, Hermes having no WebAssembly) cost 17–30 ms per frame on top of rendering.

### Consequences

* Good, because one renderer, one scene and one set of placement constants for all platforms.
* Good, because web support and a no-AR fallback (Android) come for free on the same scene.
* Good, because camera images stay zero-copy on ARKit (after the BGRA conversion) and ARCore.
* Bad, because three.js' lens transmission is GPU-heavy on mid-range Android (Galaxy A54: 14 fps
  drawn with refraction, 30 without); acceptable in user tests, cheaper refraction possible later.
* Bad, because apps must run react-native-worklets in Bundle Mode and depend on
  react-native-webgpu (iOS 17+, Android API 26+; ARCore hardware buffers need API 27+).
* Bad, because MediaPipe can't ship on iOS (its pods hang React Native at startup); not needed
  there, since every iOS 17 iPhone (A12+) supports ARKit face tracking.
* Neutral: Filament features not ported yet — IBL + AR light estimation, the clip-on lens
  material, preview mode, SSAO / TAA.
