package com.margelo.nitro.nitrovto

import com.margelo.nitro.core.ArrayBuffer
import java.nio.ByteBuffer
import java.nio.ByteOrder

class HybridArFaceFrame(
  override val width: Double,
  override val height: Double,
  override val timestampNs: Double,
  private var pointer: Long,
  override val imageRotation: Double,
  override val imageMirrored: Boolean,
  override val imageTransform: DoubleArray,
  override val viewMatrix: DoubleArray,
  override val projectionMatrix: DoubleArray,
  override val facePose: DoubleArray,
  private val vertices: FloatArray?,
) : HybridArFaceFrameSpec() {
  override val hasFace: Boolean
    get() = vertices != null

  override val bufferPointer: ULong
    get() = pointer.toULong()

  override val memorySize: Long
    get() = (vertices?.size ?: 0) * 4L

  override fun getFaceVertices(): ArrayBuffer {
    val v = vertices ?: FloatArray(0)
    val bytes = ByteBuffer.allocateDirect(v.size * 4).order(ByteOrder.nativeOrder())
    bytes.asFloatBuffer().put(v)
    return ArrayBuffer.wrap(bytes)
  }

  @Synchronized
  override fun release() {
    if (pointer != 0L) {
      HardwareBufferPointer.release(pointer)
      pointer = 0L
    }
  }

  override fun dispose() {
    release()
    super.dispose()
  }
}
