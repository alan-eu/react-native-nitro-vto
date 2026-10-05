import CoreVideo
import Foundation
import NitroModules

// One ARKit frame for the three.js renderer: the camera image (a retained
// CVPixelBuffer, handed to react-native-webgpu by pointer) plus camera and
// face tracking state.
final class HybridArFaceFrame: HybridArFaceFrameSpec {
  let width: Double
  let height: Double
  let timestampNs: Double
  let imageRotation: Double = 0
  let imageMirrored: Bool = false
  let imageTransform: [Double]
  let viewMatrix: [Double]
  let projectionMatrix: [Double]
  let facePose: [Double]
  private let vertices: [Float]?
  private var pixelBuffer: Unmanaged<CVPixelBuffer>?
  private let lock = NSLock()

  init(
    pixelBuffer: CVPixelBuffer,
    timestamp: TimeInterval,
    imageTransform: [Double],
    viewMatrix: [Double],
    projectionMatrix: [Double],
    facePose: [Double],
    vertices: [Float]?
  ) {
    self.width = Double(CVPixelBufferGetWidth(pixelBuffer))
    self.height = Double(CVPixelBufferGetHeight(pixelBuffer))
    self.timestampNs = timestamp * 1e9
    self.imageTransform = imageTransform
    self.viewMatrix = viewMatrix
    self.projectionMatrix = projectionMatrix
    self.facePose = facePose
    self.vertices = vertices
    self.pixelBuffer = Unmanaged.passRetained(pixelBuffer)
  }

  deinit {
    pixelBuffer?.release()
  }

  var hasFace: Bool { vertices != nil }

  var bufferPointer: UInt64 {
    lock.lock()
    defer { lock.unlock() }
    guard let pb = pixelBuffer else { return 0 }
    return UInt64(UInt(bitPattern: pb.toOpaque()))
  }

  var memorySize: Int { (vertices?.count ?? 0) * 4 }

  func getFaceVertices() throws -> ArrayBuffer {
    let v = vertices ?? []
    return v.withUnsafeBytes { raw in
      ArrayBuffer.copy(of: raw.bindMemory(to: UInt8.self).baseAddress ?? UnsafePointer(bitPattern: 1)!, size: raw.count)
    }
  }

  func release() throws {
    lock.lock()
    defer { lock.unlock() }
    pixelBuffer?.release()
    pixelBuffer = nil
  }
}
