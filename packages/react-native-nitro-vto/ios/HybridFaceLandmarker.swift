import CoreMedia
import CryptoKit
import Foundation
import MediaPipeTasksVision
import NitroModules
import VisionCamera

// MediaPipe Tasks FaceLandmarker on VisionCamera frames: fallback face
// tracking when ARKit face tracking is unavailable.
final class HybridFaceLandmarker: HybridFaceLandmarkerSpec {
  private var landmarker: FaceLandmarker?
  private var lastTimestampMs = -1
  private var columnMajor: Bool?
  var status = "idle"

  func ensureModel(url: String, sha256: String) throws -> Promise<String> {
    return Promise.async {
      let fm = FileManager.default
      let dir = fm.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("nitro-vto", isDirectory: true)
      try fm.createDirectory(at: dir, withIntermediateDirectories: true)
      let name = sha256.isEmpty ? (URL(string: url)?.lastPathComponent ?? "model.task") : "\(sha256.lowercased()).task"
      let dest = dir.appendingPathComponent(name)
      if fm.fileExists(atPath: dest.path), sha256.isEmpty || (try? Self.digest(of: dest)) == sha256.lowercased() {
        return dest.path
      }
      guard let source = URL(string: url) else { throw RuntimeError.error(withMessage: "invalid model URL: \(url)") }
      let (tmp, response) = try await URLSession.shared.download(from: source)
      if let http = response as? HTTPURLResponse, http.statusCode != 200 {
        throw RuntimeError.error(withMessage: "model download failed: HTTP \(http.statusCode)")
      }
      if !sha256.isEmpty {
        let got = try Self.digest(of: tmp)
        guard got == sha256.lowercased() else {
          throw RuntimeError.error(withMessage: "model checksum mismatch: \(got)")
        }
      }
      try? fm.removeItem(at: dest)
      try fm.moveItem(at: tmp, to: dest)
      return dest.path
    }
  }

  private static func digest(of url: URL) throws -> String {
    let data = try Data(contentsOf: url, options: .mappedIfSafe)
    return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
  }

  func load(modelPath: String) throws {
    let options = FaceLandmarkerOptions()
    options.baseOptions.modelAssetPath = modelPath
    options.baseOptions.delegate = .GPU
    options.runningMode = .video
    options.numFaces = 1
    options.outputFaceBlendshapes = false
    options.outputFacialTransformationMatrixes = true
    landmarker = try FaceLandmarker(options: options)
    status = "loaded"
  }

  func detect(frame: any HybridFrameSpec) throws -> FaceLandmarks? {
    guard let landmarker else { throw RuntimeError.error(withMessage: "FaceLandmarker: load() first") }
    guard let native = frame as? any NativeFrame, let sampleBuffer = native.sampleBuffer else {
      throw RuntimeError.error(withMessage: "FaceLandmarker: frame has no sample buffer")
    }
    // VIDEO mode needs strictly increasing timestamps.
    let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
    var ts = Int(CMTimeGetSeconds(pts) * 1000)
    if ts <= lastTimestampMs { ts = lastTimestampMs + 1 }
    lastTimestampMs = ts
    let image = try MPImage(sampleBuffer: sampleBuffer)
    let result = try landmarker.detect(videoFrame: image, timestampInMilliseconds: ts)
    guard let points = result.faceLandmarks.first, let m = result.facialTransformationMatrixes.first,
          m.rows == 4, m.columns == 4 else {
      status = "no face"
      return nil
    }
    var values = (0..<16).map { Double(m.data[$0]) }
    // The packed layout isn't documented: the translation (tens of cm) sits
    // in 12...14 when column-major, in 3 / 7 / 11 when row-major.
    if columnMajor == nil {
      let colT = abs(values[12]) + abs(values[13]) + abs(values[14])
      let rowT = abs(values[3]) + abs(values[7]) + abs(values[11])
      columnMajor = colT >= rowT
    }
    if columnMajor == false {
      values = (0..<16).map { values[($0 % 4) * 4 + $0 / 4] }
    }
    var floats = [Float]()
    floats.reserveCapacity(points.count * 3)
    for p in points { floats.append(contentsOf: [p.x, p.y, p.z]) }
    let buffer = floats.withUnsafeBytes { raw in
      ArrayBuffer.copy(of: raw.bindMemory(to: UInt8.self).baseAddress!, size: raw.count)
    }
    status = "tracking"
    return FaceLandmarks(matrix: values, landmarks: buffer)
  }
}
