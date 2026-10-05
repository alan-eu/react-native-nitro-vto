# @alaneu/react-native-nitro-vto

Glasses virtual try-on for React Native (new architecture) and the web: ARKit / ARCore face
tracking, a MediaPipe fallback on Android, and one three.js renderer on
[react-native-webgpu](https://github.com/wcandillon/react-native-webgpu) (browser WebGPU on web).
Native parts are [Nitro Modules](https://nitro.margelo.com/).

> PoC branch `poc/webgpu-unified` — see the repo's `POC.md` and ADR 0023.

## Requirements

- React Native ≥ 0.78 (new architecture), `react-native-nitro-modules` ≥ 0.37
- `react-native-webgpu` ≥ 0.10.4, `react-native-worklets` ≥ 0.13, `three` ≥ 0.186,
  `react-native-vision-camera` ≥ 5.2.3 (Android fallback)
- iOS 17+ (every iPhone running it supports ARKit face tracking), Android API 26+
  (ARCore path: API 27+); web: a WebGPU browser, `@huggingface/transformers` (loaded at runtime)

## Install

```bash
npm install @alaneu/react-native-nitro-vto react-native-nitro-modules react-native-webgpu \
  react-native-worklets three react-native-vision-camera react-native-vision-camera-worklets
cd ios && pod install
```

The renderer runs on a worklet runtime: enable worklets **Bundle Mode** with import forwarding for
this package (`babel.config.js`), and its Metro config (`getBundleModeMetroConfig`):

```js
["react-native-worklets/plugin", {
  bundleMode: true,
  importForwarding: { relativePaths: ["react-native-nitro-vto/src"] },
}]
```

Metro must resolve `three` to its WebGPU build (`three/webgpu`); see `example/metro.config.js`.

## Usage

```tsx
import { VtoView, type VtoViewMethods } from "@alaneu/react-native-nitro-vto";

function TryOn() {
  const vto = useRef<VtoViewMethods>(null);
  return (
    <VtoView
      ref={vto}
      style={{ flex: 1 }}
      modelUrl="https://static.alan.com/shop/vto/878082.glb"
      onGlassesDisplayed={(url) => console.log("displayed", url)}
      onArUnavailable={(reason) => console.log("no ARKit / ARCore:", reason)}
    />
  );
}
```

Camera permission must be granted before mounting.

## Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `modelUrl` | `string` | — | GLB URL (metres, real-world size; ADR 0006 node names) |
| `isActive` | `boolean` | `true` | Whether tracking + rendering run |
| `forwardOffset` | `number` | `0.005` | Metres along the face's +Z between the nose bridge and the frame |
| `debug` | `boolean` | `false` | Shows the face occluder as a wireframe |
| `backend` | `"auto" \| "arkit" \| "arcore" \| "mediapipe"` | `"auto"` | `auto`: ARKit / ARCore when available, else (Android) MediaPipe |
| `mediapipeModelUrl` | `string` | static.alan.com `face_landmarker.task` | Fallback model, downloaded once and cached |
| `mediapipeModelSha256` | `string` | its hash | Integrity check of the download (empty to skip) |
| `onModelLoaded` | `(url: string) => void` | — | A model finished loading |
| `onFaceTracked` | `() => void` | — | First tracked face of the session |
| `onGlassesDisplayed` | `(url: string) => void` | — | The current model is first shown on a tracked face |
| `onArUnavailable` | `(reason: ArUnavailableReason) => void` | — | ARKit / ARCore can't run (`device-not-capable`, `arcore-not-installed`, `arcore-outdated`, `arcore-unavailable`, `face-tracking-unsupported`); Android then falls back to MediaPipe |
| `onError` | `(message: string) => void` | — | Loading / rendering errors |
| `onStats` | `(stats: string) => void` | — | Drawn fps and tracker status, about every 2 s |

Web only: `webModelBaseUrl` (MediaPipe ONNX graphs, HF repo layout), `transformersUrl`
(transformers.js ES module), `webVideoUrl` (test source instead of the webcam).

## Methods

| Method | Description |
| --- | --- |
| `hideGlasses()` | Hides the glasses; tracking continues |
| `showGlasses()` | Shows them again |

## License

MIT
