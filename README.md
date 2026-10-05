# React Native VTO

A React Native library for glasses virtual try-on: ARKit (iOS) / ARCore (Android) face tracking, a MediaPipe fallback on Android, and one three.js renderer on react-native-webgpu (browser WebGPU on web).

> Branch `poc/webgpu-unified`: see [POC.md](./POC.md) and [ADR 0023](./adrs/0023-unified-threejs-renderer-pluggable-tracking.md).

## Features

- Real-time face tracking with ARCore (Android) and ARKit (iOS); MediaPipe fallback on Android
- One three.js renderer (WebGPU) on iOS, Android and the web, refractive lenses
- GLB model loading from URLs with automatic caching
- Runtime model switching
- Callbacks for model-loaded, face-tracked, glasses-displayed
- World-space positioning with proper perspective projection
- Face occlusion support (glasses appear behind face when appropriate)

## Package

This repo publishes [`@alaneu/react-native-nitro-vto`](./packages/react-native-nitro-vto), built on [Nitro Modules](https://nitro.margelo.com/) for the React Native new architecture (RN ≥ 0.78 with `newArchEnabled=true`).

See its [README](./packages/react-native-nitro-vto/README.md) for install, usage, and full API.

The old-architecture wrapper `@alaneu/react-native-vto` is no longer maintained; its last release is 0.15.5.

## Requirements

- iOS 17+ (any iPhone running it supports ARKit face tracking; no simulator)
- Android API 26+ (ARCore with hardware buffers: API 27+; otherwise the MediaPipe fallback)
- react-native-webgpu, react-native-worklets in Bundle Mode with
  `importForwarding: { relativePaths: ["react-native-nitro-vto/src"] }`, react-native-vision-camera
  (fallback), three
- Web: a WebGPU browser

## How it works

Glasses positioning uses world-space coordinates driven by the platform's perspective camera:

1. **Camera** — the three.js camera uses the ARKit/ARCore view + projection matrices directly
   (MediaPipe / web: a perspective camera matching the landmark model's).
2. **Position** — world-space coordinates derived from face-mesh nose-bridge vertices
   - Android (ARCore): vertices 351 and 122
   - iOS (ARKit): vertices 818 and 366
3. **Rotation** — face-transform rotation quaternion, in world space.

Models should be authored in meters at real-world size (e.g. a glasses frame width of ~0.135 m). World-space coordinates — rather than screen-space — ensure correct perspective projection and natural glasses behavior when the head moves.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for repo layout, dev setup, coding guidelines, and the publish flow (its Filament toolchain sections don't apply to this branch).

## License

MIT
