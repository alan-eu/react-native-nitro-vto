# Changelog

## [0.16.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.15.5...v0.16.0) (2026-12-29)

### ⚠ BREAKING CHANGES

* render glb lenses double-sided and remove isClipOn (#95)
* drop old-arch wrapper and fold core into react-native-nitro-vto (#91)

### chore

* drop old-arch wrapper and fold core into react-native-nitro-vto ([#91](https://github.com/alan-eu/react-native-nitro-vto/issues/91)) ([23dbaf8](https://github.com/alan-eu/react-native-nitro-vto/commit/23dbaf87424a1a7df292a5a43f5b3d4347cd1640))

### 🐛 Bug Fixes

* align the glasses on Android phones with an off-center lens ([#102](https://github.com/alan-eu/react-native-nitro-vto/issues/102)) ([adb83f3](https://github.com/alan-eu/react-native-nitro-vto/commit/adb83f3836e1d239f0227bb5f1120513000ccd6a))
* correct pale base colors and crushed shadows ([#96](https://github.com/alan-eu/react-native-nitro-vto/issues/96)) ([9893a19](https://github.com/alan-eu/react-native-nitro-vto/commit/9893a19f9fdcb9c275033850a2420fb561f3ef94))
* narrow the blur of skin behind translucent frames ([#99](https://github.com/alan-eu/react-native-nitro-vto/issues/99)) ([6a36c76](https://github.com/alan-eu/react-native-nitro-vto/commit/6a36c7685d358de522a841aef973f95070bb3037))
* narrow the refraction blur of the 10 flagged models too ([#100](https://github.com/alan-eu/react-native-nitro-vto/issues/100)) ([b165ce7](https://github.com/alan-eu/react-native-nitro-vto/commit/b165ce7586fe4227bec34ff9a23eb470ec970a4f))
* render glb lenses double-sided and remove isClipOn ([#95](https://github.com/alan-eu/react-native-nitro-vto/issues/95)) ([2ea2822](https://github.com/alan-eu/react-native-nitro-vto/commit/2ea28221a677716fc2a89efc6c054ab4ed6fa2ba))
* show parts behind tinted lenses and translucent frames ([#97](https://github.com/alan-eu/react-native-nitro-vto/issues/97)) ([41fb8ad](https://github.com/alan-eu/react-native-nitro-vto/commit/41fb8adb0e8f35c607f24a026fbfa79f53414058))
* turn the AR light off in preview mode ([#98](https://github.com/alan-eu/react-native-nitro-vto/issues/98)) ([3a52457](https://github.com/alan-eu/react-native-nitro-vto/commit/3a524575f7996bb91dafd6dff924207b5da67997))

## [0.15.5](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.15.4...v0.15.5) (2026-09-22)

### 🐛 Bug Fixes

* **android:** destroy the engine and ARCore session on unmount ([#90](https://github.com/alan-eu/react-native-nitro-vto/issues/90)) ([3af7cba](https://github.com/alan-eu/react-native-nitro-vto/commit/3af7cba88bc71e8b98483351df463a365e77c603))

## [0.15.4](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.15.3...v0.15.4) (2026-09-22)

### 🐛 Bug Fixes

* use Studio Small 08 environment with 20k IBL ([#89](https://github.com/alan-eu/react-native-nitro-vto/issues/89)) ([182ef2d](https://github.com/alan-eu/react-native-nitro-vto/commit/182ef2daf471dd351e01e4febab376877d47d0f3))

## [0.15.3](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.15.2...v0.15.3) (2026-08-31)

### 🐛 Bug Fixes

* **ios,android:** render transmission as authored via a neutral tone pipeline ([#87](https://github.com/alan-eu/react-native-nitro-vto/issues/87)) ([53cf837](https://github.com/alan-eu/react-native-nitro-vto/commit/53cf8375668204195188f0cbf853800e87fc95aa))
* **ios:** keep the preview background quad in the render pass ([#88](https://github.com/alan-eu/react-native-nitro-vto/issues/88)) ([556f6c5](https://github.com/alan-eu/react-native-nitro-vto/commit/556f6c5b8f3c0f9290a928b9e45d7061c0813e76))

## [0.15.2](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.15.1...v0.15.2) (2026-08-19)

### 🐛 Bug Fixes

* **android:** scope the ARCore install prompt to the process, not the view ([#86](https://github.com/alan-eu/react-native-nitro-vto/issues/86)) ([ebb881e](https://github.com/alan-eu/react-native-nitro-vto/commit/ebb881e28ff44d87e7e96be111591945e3e9c76a))

## [0.15.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.15.0...v0.15.1) (2026-08-18)

### 🐛 Bug Fixes

* **android:** gate AR on checkAvailability so an unsupported device stops looping to the Play Store ([#85](https://github.com/alan-eu/react-native-nitro-vto/issues/85)) ([818c3a8](https://github.com/alan-eu/react-native-nitro-vto/commit/818c3a8e95984a985e876d9ab1168d2b1a644710))

## [0.15.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.14.0...v0.15.0) (2026-08-18)

### ✨ Features

* **ios, android:** preview mode to inspect the glasses without AR ([#84](https://github.com/alan-eu/react-native-nitro-vto/issues/84)) ([b5bf6eb](https://github.com/alan-eu/react-native-nitro-vto/commit/b5bf6eba47a72292d2111ddeb100325e3af429ce))

### 🐛 Bug Fixes

* **ios/android:** race condition on multiple downloads ([#82](https://github.com/alan-eu/react-native-nitro-vto/issues/82)) ([b43fd44](https://github.com/alan-eu/react-native-nitro-vto/commit/b43fd444be70ba19964c13782b6e0677a71138ac))

## [0.14.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.13.1...v0.14.0) (2026-06-22)

### ✨ Features

* **ios, android:** dedicated shader/material for the clip-on lenses ([#80](https://github.com/alan-eu/react-native-nitro-vto/issues/80)) ([0f85e50](https://github.com/alan-eu/react-native-nitro-vto/commit/0f85e50893c067a903e31e6e7848a80c2d846a36))
* **ios, android:** lifecycle (background/foreground) handlers ([#81](https://github.com/alan-eu/react-native-nitro-vto/issues/81)) ([5335e5e](https://github.com/alan-eu/react-native-nitro-vto/commit/5335e5ef2cac2dd14f28850d48aabe751a926f89))

### 🐛 Bug Fixes

* **ios, android:** better HDRi/IBL for realistic lenses reflections ([#79](https://github.com/alan-eu/react-native-nitro-vto/issues/79)) ([4fe9d0e](https://github.com/alan-eu/react-native-nitro-vto/commit/4fe9d0e3a7f44ee12df899858c42218f375c0f65))
* temple asymmetry gone ([#78](https://github.com/alan-eu/react-native-nitro-vto/issues/78)) ([a8ec4c5](https://github.com/alan-eu/react-native-nitro-vto/commit/a8ec4c527c50420847a32b1bf852a2231b4d87e7))

## [0.13.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.13.0...v0.13.1) (2026-06-04)

### 🐛 Bug Fixes

* remove `react-native.config.js` ([#77](https://github.com/alan-eu/react-native-nitro-vto/issues/77)) ([7fab152](https://github.com/alan-eu/react-native-nitro-vto/commit/7fab152f5e6c9a3968b39ce612c5ddd0939e2f68))

## [0.13.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.12.3...v0.13.0) (2026-06-03)

### ✨ Features

* harness mod and argent agent conf ([#73](https://github.com/alan-eu/react-native-nitro-vto/issues/73)) ([ddab071](https://github.com/alan-eu/react-native-nitro-vto/commit/ddab071b767cd71bef93ac2d16af64088e74e5d1))

### 🐛 Bug Fixes

* **ios,android:** anchor glasses by lens-center so off-center frames don't ride too high/low ([#76](https://github.com/alan-eu/react-native-nitro-vto/issues/76)) ([dd58598](https://github.com/alan-eu/react-native-nitro-vto/commit/dd5859899523770371c763f10b1d2e46874b18d0))
* **ios,android:** articulate temples in asset-root-local space ([#74](https://github.com/alan-eu/react-native-nitro-vto/issues/74)) ([30f4b89](https://github.com/alan-eu/react-native-nitro-vto/commit/30f4b8922013cc01341c7039355f0fd4ca2d8e89))
* **ios,android:** remove skybox ([#71](https://github.com/alan-eu/react-native-nitro-vto/issues/71)) ([f71e4a6](https://github.com/alan-eu/react-native-nitro-vto/commit/f71e4a684eb2ab79d58ce67c410d41436bdf9e8b))
* **ios,android:** render solar/clip-on lenses without backface culling ([#75](https://github.com/alan-eu/react-native-nitro-vto/issues/75)) ([1587409](https://github.com/alan-eu/react-native-nitro-vto/commit/15874097ed528f5e64683197fa419b41249bc37f))

## [0.12.3](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.12.2...v0.12.3) (2026-05-29)

### ✨ Features

* bump `filament` to 1.71.4 ([#70](https://github.com/alan-eu/react-native-nitro-vto/issues/70)) ([cfd1368](https://github.com/alan-eu/react-native-nitro-vto/commit/cfd13686d529259a3677e310bf041392576a04b4))

## [0.12.2](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.12.1...v0.12.2) (2026-05-28)

### 🐛 Bug Fixes

* **android:** aim the directional light off the camera axis ([#69](https://github.com/alan-eu/react-native-nitro-vto/issues/69)) ([2044d4e](https://github.com/alan-eu/react-native-nitro-vto/commit/2044d4e97986734ae37d82d21af087108e544fb6))
* **ios, android:** center glasses on face anchor symmetry axis ([#67](https://github.com/alan-eu/react-native-nitro-vto/issues/67)) ([b4cf394](https://github.com/alan-eu/react-native-nitro-vto/commit/b4cf3941c422150ee5ab1750c364044d10d81c9b))
* **ios, android:** reduce X shrink to avoidbad nose occlusion ([#68](https://github.com/alan-eu/react-native-nitro-vto/issues/68)) ([8c740e4](https://github.com/alan-eu/react-native-nitro-vto/commit/8c740e47388354a2d8adac092bf4b09d18393460))

## [0.12.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.12.0...v0.12.1) (2026-05-18)

### ✨ Features

* **android:** add `HIGH_SAMPLING_RATE_SENSORS` perm to avoid Samsung crash ([#65](https://github.com/alan-eu/react-native-nitro-vto/issues/65)) ([8f40f6a](https://github.com/alan-eu/react-native-nitro-vto/commit/8f40f6a5fbc73d770f107bad85310a725e89d426))
* **android:** Rely on `LATEST_CAMERA_IMAGE` ARCore update mode instead of `BLOCKING` ([#64](https://github.com/alan-eu/react-native-nitro-vto/issues/64)) ([e39de8f](https://github.com/alan-eu/react-native-nitro-vto/commit/e39de8f3073d74779de6c7511900e103b7f7c54e))
* drop kalman filters as they bring nothing ([#63](https://github.com/alan-eu/react-native-nitro-vto/issues/63)) ([3197efa](https://github.com/alan-eu/react-native-nitro-vto/commit/3197efab3baaa07d63d015de3f165a7287bd05ba))
* drop occlusion props, always on from now on ([#62](https://github.com/alan-eu/react-native-nitro-vto/issues/62)) ([30b465d](https://github.com/alan-eu/react-native-nitro-vto/commit/30b465d446db6bb7e563b3dcac12faaf54bf6ec3))

## [0.12.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.11.6...v0.12.0) (2026-05-11)

### ✨ Features

* add native FPS counter ([#57](https://github.com/alan-eu/react-native-nitro-vto/issues/57)) ([8cb3bea](https://github.com/alan-eu/react-native-nitro-vto/commit/8cb3beaef56f6ad9f7006543cd38aa8a1a7da5f2))
* enable post-processing and filmic tone mapping ([#55](https://github.com/alan-eu/react-native-nitro-vto/issues/55)) ([f11324d](https://github.com/alan-eu/react-native-nitro-vto/commit/f11324d38da8146c10ff207644e2747404a5e506))
* enable post-processing and filmic tone mapping ([#55](https://github.com/alan-eu/react-native-nitro-vto/issues/55)) ([#56](https://github.com/alan-eu/react-native-nitro-vto/issues/56)) ([e8d0fa9](https://github.com/alan-eu/react-native-nitro-vto/commit/e8d0fa9a8bea2490057ec04ec242d8159f605c55))
* **ios, android:** articulate temples, single occlusion back plane and const extraction ([#52](https://github.com/alan-eu/react-native-nitro-vto/issues/52)) ([2399c5b](https://github.com/alan-eu/react-native-nitro-vto/commit/2399c5b4d0ffc0df32667fa6ddb53cf33ad50eb4))
* **ios, android:** Enable SSAO and TAA ([#58](https://github.com/alan-eu/react-native-nitro-vto/issues/58)) ([a74898f](https://github.com/alan-eu/react-native-nitro-vto/commit/a74898f83d10a33533ddf33ad8898078d6aec9d7))
* **ios:** fill ARKit face mesh eye/mouth holes for occlusion ([#53](https://github.com/alan-eu/react-native-nitro-vto/issues/53)) ([2045859](https://github.com/alan-eu/react-native-nitro-vto/commit/204585972b7bb8472ae99eda63dc560bce4d37b5))

### 🐛 Bug Fixes

* bit-exact camera-feed round-trip through Filmic ([#60](https://github.com/alan-eu/react-native-nitro-vto/issues/60)) ([3b22397](https://github.com/alan-eu/react-native-nitro-vto/commit/3b22397944dee5335faef68b4f43d120d7851e3f))
* **ios:** workaround for Filament iOS Metal bug ([#59](https://github.com/alan-eu/react-native-nitro-vto/issues/59)) ([39f48df](https://github.com/alan-eu/react-native-nitro-vto/commit/39f48df59968dbd316d37f44c4b4c016aed010d6))

## [0.11.6](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.11.5...v0.11.6) (2026-04-28)

### 🐛 Bug Fixes

* **expo config plugin:** don't make arcore mandatory ([#51](https://github.com/alan-eu/react-native-nitro-vto/issues/51)) ([ffec68f](https://github.com/alan-eu/react-native-nitro-vto/commit/ffec68f0bed540ee7fb5316ba89a58484572ab09))

## [0.11.5](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.11.4...v0.11.5) (2026-04-27)

## [0.11.4](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.11.3...v0.11.4) (2026-04-25)

### 🐛 Bug Fixes

* **ios:** Update pod declaration ([#49](https://github.com/alan-eu/react-native-nitro-vto/issues/49)) ([59d91d3](https://github.com/alan-eu/react-native-nitro-vto/commit/59d91d39d5602defe3d3f87d067372a40023b594))

## [0.11.3](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.11.2...v0.11.3) (2026-04-25)

### 🐛 Bug Fixes

* **ios:** Host own Filament podspec to remove arm64 exclusion ([#48](https://github.com/alan-eu/react-native-nitro-vto/issues/48)) ([8a04a3f](https://github.com/alan-eu/react-native-nitro-vto/commit/8a04a3f6348c4ea5487ba28aab91923a3ecacadf))

## [0.11.2](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.11.1...v0.11.2) (2026-04-24)

### 🐛 Bug Fixes

* **ios:** strip Filament's simulator arm64 exclusion from Pods xcconfigs ([#47](https://github.com/alan-eu/react-native-nitro-vto/issues/47)) ([0341e61](https://github.com/alan-eu/react-native-nitro-vto/commit/0341e61c77338b472c0a9f07754ec67e9986e00a))

## [0.11.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.11.0...v0.11.1) (2026-04-24)

### 🐛 Bug Fixes

* **ios:** strip Filament's simulator arm64 exclusion via Expo config plugin ([#46](https://github.com/alan-eu/react-native-nitro-vto/issues/46)) ([28215b2](https://github.com/alan-eu/react-native-nitro-vto/commit/28215b249993a8230cedf653a31e7ac367a6307a))

## [0.11.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.10.3...v0.11.0) (2026-04-23)

### ⚠ BREAKING CHANGES

* replace switchModel/resetSession with modelUrl prop + sticky hideGlasses/showGlasses (#45)

### ✨ Features

* replace switchModel/resetSession with modelUrl prop + sticky hideGlasses/showGlasses ([#45](https://github.com/alan-eu/react-native-nitro-vto/issues/45)) ([828e1ce](https://github.com/alan-eu/react-native-nitro-vto/commit/828e1ce104961181406ba89d39e47bb8fc2cf478))

## [0.10.3](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.10.2...v0.10.3) (2026-04-22)

### 🐛 Bug Fixes

* **ios:** release MTKView drawables and flush GPU commands on destroy to avoid memory-pressure jetsam after leaving VTO ([#44](https://github.com/alan-eu/react-native-nitro-vto/issues/44)) ([a405138](https://github.com/alan-eu/react-native-nitro-vto/commit/a40513841452413fd56cbc87014a3eac17bdcb2b))

## [0.10.2](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.10.1...v0.10.2) (2026-04-22)

### 🐛 Bug Fixes

* **android:** destroy camera_feed material instance + buffers to prevent Filament teardown panic ([#43](https://github.com/alan-eu/react-native-nitro-vto/issues/43)) ([fc81560](https://github.com/alan-eu/react-native-nitro-vto/commit/fc81560572f2b3aab4006e2e25dfc0cd0cefc37f))

## [0.10.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.10.0...v0.10.1) (2026-04-22)

### 🐛 Bug Fixes

* **android:** pause on detach instead of destroy to avoid Filament panic on nav-back ([#42](https://github.com/alan-eu/react-native-nitro-vto/issues/42)) ([5d66c88](https://github.com/alan-eu/react-native-nitro-vto/commit/5d66c8820446cee742da6f565b0b98bb7cc69893))

## [0.10.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.9.1...v0.10.0) (2026-04-22)

### ✨ Features

* **android:** tweak camera feed lighting ([#37](https://github.com/alan-eu/react-native-nitro-vto/issues/37)) ([2850e2a](https://github.com/alan-eu/react-native-nitro-vto/commit/2850e2a8a1ebbe55601354020572a79f78655156))
* faceTracked and glassesDisplayed callbacks ([#39](https://github.com/alan-eu/react-native-nitro-vto/issues/39)) ([2a3069b](https://github.com/alan-eu/react-native-nitro-vto/commit/2a3069bd85d0d3430679566f2f8c03b8c91cac33))
* **iOS, android:** better HDRi and env lighthing ([#32](https://github.com/alan-eu/react-native-nitro-vto/issues/32)) ([dced686](https://github.com/alan-eu/react-native-nitro-vto/commit/dced6861f58b41cb9aecbfaf061b715d883a02f2))
* share core package and old arch support ([#40](https://github.com/alan-eu/react-native-nitro-vto/issues/40)) ([9bf5fb6](https://github.com/alan-eu/react-native-nitro-vto/commit/9bf5fb6622923c14c6ad67b86cda1fb5d512d2b0))
* unified assets (materials and envs) between iOS and Android ([#36](https://github.com/alan-eu/react-native-nitro-vto/issues/36)) ([826eeca](https://github.com/alan-eu/react-native-nitro-vto/commit/826eecac18c1726bf2497801a368cb10c8c95aca))

### 🐛 Bug Fixes

* **android:** translucent material ([#35](https://github.com/alan-eu/react-native-nitro-vto/issues/35)) ([171ca67](https://github.com/alan-eu/react-native-nitro-vto/commit/171ca6707970b645a12e28a360b5cec622b438a0))

All notable changes to this project will be documented in this file. See [Conventional Commits](https://www.conventionalcommits.org/) for commit guidelines.

## [0.9.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.9.0...v0.9.1) (2026-01-06)

## [0.9.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.8.0...v0.9.0) (2026-01-06)

### Features

* **iOS, android:** debug util ([#30](https://github.com/alan-eu/react-native-nitro-vto/issues/30)) ([cd19763](https://github.com/alan-eu/react-native-nitro-vto/commit/cd19763c6123cc3707c5f563d30657c77c5b5dcf))
* **iOS, android:** forward offset for glasses from react-native ([#29](https://github.com/alan-eu/react-native-nitro-vto/issues/29)) ([dec5120](https://github.com/alan-eu/react-native-nitro-vto/commit/dec512024e19ece41d89f85091b6df10d47dc2de))
* **iOS, android:** split backplane in left/right planes to be able to display temples ([#28](https://github.com/alan-eu/react-native-nitro-vto/issues/28)) ([8de1145](https://github.com/alan-eu/react-native-nitro-vto/commit/8de11454abcbb54c0e6e99d79dfc4a0f3c066505))

## [0.8.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.7.1...v0.8.0) (2026-01-05)

### Features

* expo app config plugin and move example to expo ([#26](https://github.com/alan-eu/react-native-nitro-vto/issues/26)) ([915e0b4](https://github.com/alan-eu/react-native-nitro-vto/commit/915e0b4468a16b7ee1b83ce60af089d555deb4a0))
* flatten occlusion props ([#27](https://github.com/alan-eu/react-native-nitro-vto/issues/27)) ([b577773](https://github.com/alan-eu/react-native-nitro-vto/commit/b5777738f645b159b0f6201bf2213df413b98c66))

### Bug Fixes

* **android:** move kt classes on the right folder ([#25](https://github.com/alan-eu/react-native-nitro-vto/issues/25)) ([385bcaf](https://github.com/alan-eu/react-native-nitro-vto/commit/385bcaffab383230688a42ad8268b91653e73783))

## [0.7.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.7.0...v0.7.1) (2026-01-04)

## [0.7.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.6.0...v0.7.0) (2026-01-04)

### Features

* **iOS, android:** glasses occlusion by face mesh ([#24](https://github.com/alan-eu/react-native-nitro-vto/issues/24)) ([11b03ff](https://github.com/alan-eu/react-native-nitro-vto/commit/11b03ff7b0316173a96dcf6e9c8f1162cdb7029c))

## [0.6.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.5.6...v0.6.0) (2026-01-02)

### Features

* **iOS, android:** remove modelWidthMeters prop - models are now expected in real-world meters ([#20](https://github.com/alan-eu/react-native-nitro-vto/issues/20)) ([50cb760](https://github.com/alan-eu/react-native-nitro-vto/commit/50cb7608550ef9c153fa34bde047e0888e50e78f))
* **iOS, android:** remove uneeded setViewportSize calls ([#21](https://github.com/alan-eu/react-native-nitro-vto/issues/21)) ([ba777a5](https://github.com/alan-eu/react-native-nitro-vto/commit/ba777a56567cc10ed911c9bba1e2d9cfb9ea354c))
* **iOS, android:** use world-space positioning with ARKit/ARCore camera matrices ([#19](https://github.com/alan-eu/react-native-nitro-vto/issues/19)) ([b038675](https://github.com/alan-eu/react-native-nitro-vto/commit/b0386758290e36fc07bbf790efbbf46284189e4c))

### Bug Fixes

* **android:** move implementation to the right folder ([#22](https://github.com/alan-eu/react-native-nitro-vto/issues/22)) ([675e92c](https://github.com/alan-eu/react-native-nitro-vto/commit/675e92c8d8ab441dc7cfda2de999bb067e6bce8e))
* **android:** move implementation to the right folder ([#23](https://github.com/alan-eu/react-native-nitro-vto/issues/23)) ([efe631b](https://github.com/alan-eu/react-native-nitro-vto/commit/efe631b132bcbf57ec55abe22b3da7d1c331e007))

## [0.5.6](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.5.5...v0.5.6) (2025-12-27)

### Bug Fixes

* **android:** Use multiple textures for camera stream to avoid green flickering ([#18](https://github.com/alan-eu/react-native-nitro-vto/issues/18)) ([f61ff08](https://github.com/alan-eu/react-native-nitro-vto/commit/f61ff08f1839def001bfc19ac91fdc0080e67b91))

## [0.5.4](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.5.3...v0.5.4) (2025-12-19)

### Bug Fixes

* Filament version mismatch for assets on iOS ([#17](https://github.com/alan-eu/react-native-nitro-vto/issues/17)) ([c99f292](https://github.com/alan-eu/react-native-nitro-vto/commit/c99f2925264bf708f2fca7486ed886118f5cff54))

## [0.5.3](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.5.2...v0.5.3) (2025-12-19)

### Bug Fixes

* add missing assets to package files ([#16](https://github.com/alan-eu/react-native-nitro-vto/issues/16)) ([d6fdabf](https://github.com/alan-eu/react-native-nitro-vto/commit/d6fdabf788a94c08cb6af1cba865ef17fcb6a19b))

## [0.5.2](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.5.1...v0.5.2) (2025-12-19)

## [0.5.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.5.0...v0.5.1) (2025-12-19)

### Bug Fixes

* podspec ([#14](https://github.com/alan-eu/react-native-nitro-vto/issues/14)) ([7c5668e](https://github.com/alan-eu/react-native-nitro-vto/commit/7c5668e800492ffce7956beb97060ee6c0d69252))

## [0.5.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.4.0...v0.5.0) (2025-12-18)

### Features

* drop mirror flip on Android to match iOS ([#12](https://github.com/alan-eu/react-native-nitro-vto/issues/12)) ([132fae4](https://github.com/alan-eu/react-native-nitro-vto/commit/132fae4be0384cc76f82ba6a63162aa9248e4510))
* ios implem ([#11](https://github.com/alan-eu/react-native-nitro-vto/issues/11)) ([f4f29e6](https://github.com/alan-eu/react-native-nitro-vto/commit/f4f29e63fe1a199ef8c0b37a63884befa86a52fd))

## [0.4.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.3.0...v0.4.0) (2025-12-17)

### Features

* onModelLoaded callback ([#8](https://github.com/alan-eu/react-native-nitro-vto/issues/8)) ([f0b9caa](https://github.com/alan-eu/react-native-nitro-vto/commit/f0b9caacacefade3087fcad021196c6ea816cc4f))

## [0.3.0](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.2.6...v0.3.0) (2025-12-17)

### Features

* load remote models ([#7](https://github.com/alan-eu/react-native-nitro-vto/issues/7)) ([647f93a](https://github.com/alan-eu/react-native-nitro-vto/commit/647f93aa470d8715ad8f063d6f825c66085dd0fc))

## [0.2.6](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.2.5...v0.2.6) (2025-12-17)

## [0.2.5](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.2.4...v0.2.5) (2025-12-17)

## [0.2.4](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.2.3...v0.2.4) (2025-12-17)

## [0.2.3](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.2.2...v0.2.3) (2025-12-17)

## [0.2.2](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.2.1...v0.2.2) (2025-12-17)

## [0.2.1](https://github.com/alan-eu/react-native-nitro-vto/compare/v0.2.0...v0.2.1) (2025-12-17)

## [0.2.0](https://github.com/alan-eu/react-native-nitro-vto/compare/f31bf7b7b6ed45c3c54bd97aed20fc81ecd6d849...v0.2.0) (2025-12-17)

### Features

* cleaned updateTransform ([8f71714](https://github.com/alan-eu/react-native-nitro-vto/commit/8f717144ab6ec2a7f34a864dc8374cc18f66de95))
* indirect light based on ARCore pixel intensity and increased far for filament camera ([c54f95b](https://github.com/alan-eu/react-native-nitro-vto/commit/c54f95b97841d100835adebbe346e2c0340ca10f))
* initial commit ([f31bf7b](https://github.com/alan-eu/react-native-nitro-vto/commit/f31bf7b7b6ed45c3c54bd97aed20fc81ecd6d849))
* Kalman filter to reduce jittering ([7fc35ae](https://github.com/alan-eu/react-native-nitro-vto/commit/7fc35aec10d66bcabe919815a1a9576d2b607c79))
* migrate to Nitro modules with HybridView ([#1](https://github.com/alan-eu/react-native-nitro-vto/issues/1)) ([01ab586](https://github.com/alan-eu/react-native-nitro-vto/commit/01ab586e7e9c0186d01ac5aadb23f1b5ee38c034))
* rotation ok-ish ([201cba0](https://github.com/alan-eu/react-native-nitro-vto/commit/201cba0097273fb675aa28c0da16029f60b964b6))
* skew at roll and scale at yaw fixed ([ea7af5f](https://github.com/alan-eu/react-native-nitro-vto/commit/ea7af5ffdd242dc6de7749f5d8cc6c3d3779ca97))
* switch glasses model ([d7998ea](https://github.com/alan-eu/react-native-nitro-vto/commit/d7998ea21eb4ddf1779755b441e716bf978c904d))
* use nose bridge pos ([92701b6](https://github.com/alan-eu/react-native-nitro-vto/commit/92701b67c73ceb6047e3f5ff13d4a77c2f9034bb))
* WIP ([bcd8073](https://github.com/alan-eu/react-native-nitro-vto/commit/bcd8073675d3633f360134ae25bc017f50a85e17))

### Bug Fixes

* corrupted lock file ([2c8a4c2](https://github.com/alan-eu/react-native-nitro-vto/commit/2c8a4c22ec3d194aaba98bcf45e9ce5f319c2517))
