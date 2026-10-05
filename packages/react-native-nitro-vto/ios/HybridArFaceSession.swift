import ARKit
import Foundation
import NitroModules
import VideoToolbox

// ARKit face tracking (front TrueDepth camera) for the three.js renderer. The
// session delivers frames on its own queue; the latest one is kept for
// acquireLatestFrame() (the renderer polls from its worklet runtime).
final class HybridArFaceSession: HybridArFaceSessionSpec {
  private let session = ARSession()
  private let receiver = FrameReceiver()
  private let queue = DispatchQueue(label: "eu.alan.nitrovto.arkit", qos: .userInteractive)

  var status: String { receiver.status }

  // ARFaceGeometry nose-bridge vertices (ADR 0004 / 0016).
  var bridgeVertices: [Double] { [818, 366] }

  func checkAvailability() throws -> String {
    ARFaceTrackingConfiguration.isSupported ? "supported" : "face-tracking-unsupported"
  }

  func start(displayWidth: Double, displayHeight: Double) throws {
    guard ARFaceTrackingConfiguration.isSupported else {
      throw RuntimeError.error(withMessage: "face-tracking-unsupported")
    }
    // The projection / display transform are for the canvas, in points or
    // pixels alike (only the aspect matters).
    receiver.viewport = CGSize(width: displayWidth, height: displayHeight)
    session.delegate = receiver
    session.delegateQueue = queue
    let configuration = ARFaceTrackingConfiguration()
    configuration.maximumNumberOfTrackedFaces = 1
    configuration.isLightEstimationEnabled = false
    session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    receiver.status = "starting"
  }

  func stop() throws {
    session.pause()
    receiver.clear()
    receiver.status = "stopped"
  }

  func getFaceTriangles() throws -> ArrayBuffer {
    let t = receiver.triangles ?? []
    return t.withUnsafeBytes { raw in
      ArrayBuffer.copy(of: raw.bindMemory(to: UInt8.self).baseAddress ?? UnsafePointer(bitPattern: 1)!, size: raw.count)
    }
  }

  func acquireLatestFrame() throws -> (any HybridArFaceFrameSpec)? {
    receiver.take()
  }
}

private func flatten(_ m: simd_float4x4) -> [Double] {
  let c = [m.columns.0, m.columns.1, m.columns.2, m.columns.3]
  return c.flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] }
}

// ARKit delivers full-range biplanar YUV ('420f'), which Dawn can't import as
// a shared IOSurface: frames are converted to BGRA (VideoToolbox, hardware)
// into a small pool of IOSurface-backed buffers.
private final class BGRAConverter {
  private var session: VTPixelTransferSession?
  private var pool: CVPixelBufferPool?
  private var size = CGSize.zero

  func convert(_ source: CVPixelBuffer) -> CVPixelBuffer? {
    let w = CVPixelBufferGetWidth(source)
    let h = CVPixelBufferGetHeight(source)
    if pool == nil || size != CGSize(width: w, height: h) {
      size = CGSize(width: w, height: h)
      let attrs: [CFString: Any] = [
        kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey: w,
        kCVPixelBufferHeightKey: h,
        kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary,
        kCVPixelBufferMetalCompatibilityKey: true,
      ]
      pool = nil
      CVPixelBufferPoolCreate(nil, [kCVPixelBufferPoolMinimumBufferCountKey: 4] as CFDictionary, attrs as CFDictionary, &pool)
    }
    if session == nil {
      VTPixelTransferSessionCreate(allocator: nil, pixelTransferSessionOut: &session)
    }
    guard let pool, let session else { return nil }
    var out: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, pool, &out)
    guard let out else { return nil }
    return VTPixelTransferSessionTransferImage(session, from: source, to: out) == noErr ? out : nil
  }
}

private final class FrameReceiver: NSObject, ARSessionDelegate {
  var viewport = CGSize(width: 1, height: 1)
  var status = "idle"
  private let converter = BGRAConverter()
  private var convertMs = 0.0
  private(set) var triangles: [UInt16]?
  private var latest: HybridArFaceFrame?
  private let lock = NSLock()
  private var count = 0
  private var t0 = CACurrentMediaTime()

  func session(_ session: ARSession, didUpdate frame: ARFrame) {
    let size = viewport
    let camera = frame.camera
    let view = camera.viewMatrix(for: .portrait)
    let projection = camera.projectionMatrix(for: .portrait, viewportSize: size, zNear: 0.01, zFar: 10)
    // View UV -> image UV (the inverse of image -> view), as in
    // CameraTextureRenderer.mm.
    let t = frame.displayTransform(for: .portrait, viewportSize: size).inverted()
    let face = frame.anchors.lazy.compactMap { $0 as? ARFaceAnchor }.first { $0.isTracked }
    var vertices: [Float]?
    if let face {
      let geometry = face.geometry
      vertices = geometry.vertices.flatMap { [$0.x, $0.y, $0.z] }
      if triangles == nil {
        let n = geometry.triangleCount * 3
        triangles = (0..<n).map { UInt16(bitPattern: geometry.triangleIndices[$0]) }
      }
    }
    let tc = CACurrentMediaTime()
    guard let image = converter.convert(frame.capturedImage) else { return }
    convertMs += (CACurrentMediaTime() - tc) * 1000
    let f = HybridArFaceFrame(
      pixelBuffer: image,
      timestamp: frame.timestamp,
      imageTransform: [t.a, t.b, t.c, t.d, t.tx, t.ty].map { Double($0) },
      viewMatrix: flatten(view),
      projectionMatrix: flatten(projection),
      facePose: face.map { flatten($0.transform) } ?? [],
      vertices: vertices
    )
    lock.lock()
    let previous = latest
    latest = f
    lock.unlock()
    try? previous?.release()

    count += 1
    let now = CACurrentMediaTime()
    if now - t0 > 1 {
      status = String(format: "%.1f fps, face=%@, bgra %.1fms", Double(count) / (now - t0), face != nil ? "true" : "false", convertMs / Double(count))
      convertMs = 0
      count = 0
      t0 = now
    }
  }

  func take() -> HybridArFaceFrame? {
    lock.lock()
    defer { lock.unlock() }
    let f = latest
    latest = nil
    return f
  }

  func clear() {
    lock.lock()
    let f = latest
    latest = nil
    lock.unlock()
    try? f?.release()
  }
}
