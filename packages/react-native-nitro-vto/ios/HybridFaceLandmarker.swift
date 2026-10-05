import Foundation
import NitroModules
import VisionCamera

// The MediaPipe fallback is Android-only (see NitroVto.podspec): every iPhone
// running iOS 17+ supports ARKit face tracking.
final class HybridFaceLandmarker: HybridFaceLandmarkerSpec {
  var status = "unavailable on iOS"

  func ensureModel(url: String, sha256: String) throws -> Promise<String> {
    Promise.rejected(withError: RuntimeError.error(withMessage: "the MediaPipe fallback is Android-only"))
  }

  func load(modelPath: String) throws {
    throw RuntimeError.error(withMessage: "the MediaPipe fallback is Android-only")
  }

  func detect(frame: any HybridFrameSpec) throws -> FaceLandmarks? { nil }
}
