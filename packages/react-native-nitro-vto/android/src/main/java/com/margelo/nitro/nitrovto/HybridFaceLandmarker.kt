package com.margelo.nitro.nitrovto

import android.graphics.Bitmap
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker
import com.margelo.nitro.NitroModules
import com.margelo.nitro.camera.HybridFrameSpec
import com.margelo.nitro.camera.public.NativeFrame
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Promise
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest

// MediaPipe Tasks FaceLandmarker on VisionCamera frames: fallback face
// tracking when ARCore is unavailable.
class HybridFaceLandmarker : HybridFaceLandmarkerSpec() {
  private var landmarker: FaceLandmarker? = null
  private var bitmap: Bitmap? = null
  private var lastTimestampMs = -1L
  private var columnMajor: Boolean? = null
  private var statusText = "idle"
  override val status: String
    get() = statusText

  override fun ensureModel(url: String, sha256: String): Promise<String> =
    Promise.async {
      val ctx = NitroModules.applicationContext ?: throw Error("FaceLandmarker: no React context")
      val dir = File(ctx.cacheDir, "nitro-vto").apply { mkdirs() }
      val name = if (sha256.isEmpty()) url.substringAfterLast('/') else "${sha256.lowercase()}.task"
      val dest = File(dir, name)
      if (dest.exists() && (sha256.isEmpty() || digest(dest) == sha256.lowercase())) return@async dest.absolutePath
      val tmp = File(dir, "$name.download")
      val connection = URL(url).openConnection() as HttpURLConnection
      try {
        if (connection.responseCode != 200) throw Error("model download failed: HTTP ${connection.responseCode}")
        connection.inputStream.use { input -> tmp.outputStream().use { input.copyTo(it) } }
      } finally {
        connection.disconnect()
      }
      if (sha256.isNotEmpty()) {
        val got = digest(tmp)
        if (got != sha256.lowercase()) {
          tmp.delete()
          throw Error("model checksum mismatch: $got")
        }
      }
      dest.delete()
      if (!tmp.renameTo(dest)) throw Error("could not store the model")
      dest.absolutePath
    }

  private fun digest(file: File): String {
    val md = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buf = ByteArray(1 shl 16)
      while (true) {
        val n = input.read(buf)
        if (n < 0) break
        md.update(buf, 0, n)
      }
    }
    return md.digest().joinToString("") { "%02x".format(it) }
  }

  override fun load(modelPath: String) {
    val ctx = NitroModules.applicationContext ?: throw Error("FaceLandmarker: no React context")
    val options = FaceLandmarker.FaceLandmarkerOptions.builder()
      .setBaseOptions(BaseOptions.builder().setModelAssetPath(modelPath).setDelegate(Delegate.GPU).build())
      .setRunningMode(RunningMode.VIDEO)
      .setNumFaces(1)
      .setOutputFaceBlendshapes(false)
      .setOutputFacialTransformationMatrixes(true)
      .build()
    landmarker?.close()
    landmarker = FaceLandmarker.createFromOptions(ctx, options)
    statusText = "loaded"
  }

  override fun detect(frame: HybridFrameSpec): FaceLandmarks? {
    val lm = landmarker ?: throw Error("FaceLandmarker: load() first")
    val native = frame as? NativeFrame ?: throw Error("FaceLandmarker: frame has no ImageProxy")
    val image = native.image
    // 'rgb' frames: RGBA_8888, one plane, possibly padded rows.
    val plane = image.planes[0]
    val w = image.width
    val h = image.height
    var bmp = bitmap
    if (bmp == null || bmp.width != w || bmp.height != h) {
      bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      bitmap = bmp
    }
    val src = plane.buffer.apply { rewind() }
    if (plane.rowStride == w * 4) {
      bmp!!.copyPixelsFromBuffer(src)
    } else {
      val packed = ByteBuffer.allocateDirect(w * h * 4)
      val row = ByteArray(w * 4)
      for (y in 0 until h) {
        src.position(y * plane.rowStride)
        src.get(row)
        packed.put(row)
      }
      packed.rewind()
      bmp!!.copyPixelsFromBuffer(packed)
    }
    // VIDEO mode needs strictly increasing timestamps.
    var ts = image.imageInfo.timestamp / 1_000_000
    if (ts <= lastTimestampMs) ts = lastTimestampMs + 1
    lastTimestampMs = ts
    val result = lm.detectForVideo(BitmapImageBuilder(bmp).build(), ts)
    val points = result.faceLandmarks().firstOrNull()
    val m = result.facialTransformationMatrixes().orElse(null)?.firstOrNull()
    if (points == null || m == null || m.size != 16) {
      statusText = "no face"
      return null
    }
    var values = DoubleArray(16) { m[it].toDouble() }
    // The packed layout isn't documented: the translation (tens of cm) sits
    // in 12..14 when column-major, in 3 / 7 / 11 when row-major.
    if (columnMajor == null) {
      val colT = Math.abs(values[12]) + Math.abs(values[13]) + Math.abs(values[14])
      val rowT = Math.abs(values[3]) + Math.abs(values[7]) + Math.abs(values[11])
      columnMajor = colT >= rowT
    }
    if (columnMajor == false) {
      val v = values
      values = DoubleArray(16) { v[(it % 4) * 4 + it / 4] }
    }
    val bytes = ByteBuffer.allocateDirect(points.size * 12).order(ByteOrder.nativeOrder())
    val floats = bytes.asFloatBuffer()
    for (p in points) {
      floats.put(p.x())
      floats.put(p.y())
      floats.put(p.z())
    }
    statusText = "tracking"
    return FaceLandmarks(values, ArrayBuffer.wrap(bytes))
  }
}
