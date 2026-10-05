package com.margelo.nitro.nitrovto

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Build
import android.util.Log
import android.view.Surface
import androidx.annotation.RequiresApi
import com.google.ar.core.ArCoreApk
import com.google.ar.core.AugmentedFace
import com.google.ar.core.Config
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import com.google.ar.core.exceptions.DeadlineExceededException
import com.google.ar.core.exceptions.NotYetAvailableException
import com.margelo.nitro.NitroModules
import com.margelo.nitro.core.ArrayBuffer
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.EnumSet

// ARCore Augmented Faces on the front camera, camera images exposed as
// AHardwareBuffers (Config.TextureUpdateMode.EXPOSE_HARDWARE_BUFFER, API 27+):
// no GL context. A dedicated thread runs Session.update() (blocking) and
// keeps the latest frame for acquireLatestFrame().
class HybridArFaceSession : HybridArFaceSessionSpec() {
  private var session: Session? = null
  private var thread: Thread? = null
  @Volatile private var running = false
  @Volatile private var statusText = "idle"
  private val lock = Any()
  private var latest: HybridArFaceFrame? = null
  @Volatile private var triangles: ShortArray? = null
  private var sensorRotation = 270

  override val status: String
    get() = statusText

  // ARCore's mesh is MediaPipe's canonical topology.
  override val bridgeVertices: DoubleArray = doubleArrayOf(351.0, 122.0)

  override fun checkAvailability(): String {
    if (Build.VERSION.SDK_INT < 27) return "device-not-capable"
    val ctx = NitroModules.applicationContext ?: return "arcore-unavailable"
    return when (ArCoreApk.getInstance().checkAvailability(ctx)) {
      ArCoreApk.Availability.SUPPORTED_INSTALLED -> "supported"
      ArCoreApk.Availability.SUPPORTED_NOT_INSTALLED -> "arcore-not-installed"
      ArCoreApk.Availability.SUPPORTED_APK_TOO_OLD -> "arcore-outdated"
      ArCoreApk.Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE -> "device-not-capable"
      else -> "arcore-unavailable"
    }
  }

  override fun start(displayWidth: Double, displayHeight: Double) {
    if (running) return
    val availability = checkAvailability()
    if (availability != "supported") throw Error("ARCore unavailable: $availability")
    val ctx = NitroModules.applicationContext!!
    val s = Session(ctx, EnumSet.of(Session.Feature.FRONT_CAMERA))
    val config = Config(s).apply {
      augmentedFaceMode = Config.AugmentedFaceMode.MESH3D
      planeFindingMode = Config.PlaneFindingMode.DISABLED
      lightEstimationMode = Config.LightEstimationMode.DISABLED
      updateMode = Config.UpdateMode.BLOCKING
      textureUpdateMode = Config.TextureUpdateMode.EXPOSE_HARDWARE_BUFFER
    }
    try {
      s.configure(config)
    } catch (e: Exception) {
      s.close()
      throw Error("face-tracking-unsupported: ${e.message}")
    }
    sensorRotation = sensorOrientation(ctx, s.cameraConfig.cameraId)
    s.setDisplayGeometry(Surface.ROTATION_0, displayWidth.toInt(), displayHeight.toInt())
    s.resume()
    Log.i(TAG, "started: camera ${s.cameraConfig.imageSize} ${s.cameraConfig.fpsRange}, sensor $sensorRotation°, display ${displayWidth.toInt()}x${displayHeight.toInt()}")
    session = s
    running = true
    statusText = "starting"
    thread = Thread({ loop(s) }, "vto-arcore").apply { start() }
  }

  override fun stop() {
    running = false
    thread?.join(1000)
    thread = null
    session?.pause()
    session?.close()
    session = null
    synchronized(lock) {
      latest?.release()
      latest = null
    }
    statusText = "stopped"
  }

  override fun getFaceTriangles(): ArrayBuffer {
    val t = triangles ?: ShortArray(0)
    val bytes = ByteBuffer.allocateDirect(t.size * 2).order(ByteOrder.nativeOrder())
    bytes.asShortBuffer().put(t)
    return ArrayBuffer.wrap(bytes)
  }

  override fun acquireLatestFrame(): HybridArFaceFrameSpec? =
    synchronized(lock) {
      val f = latest
      latest = null
      f
    }

  private fun sensorOrientation(ctx: Context, cameraId: String): Int =
    try {
      val cm = ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager
      cm.getCameraCharacteristics(cameraId).get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 270
    } catch (e: Exception) {
      270
    }

  @RequiresApi(27)
  private fun loop(s: Session) {
    var n = 0
    var t0 = System.nanoTime()
    val view = FloatArray(16)
    val proj = FloatArray(16)
    val pose = FloatArray(16)
    while (running) {
      try {
        val frame = s.update()
        val hb = try {
          frame.hardwareBuffer
        } catch (e: NotYetAvailableException) {
          continue
        } catch (e: DeadlineExceededException) {
          continue
        } ?: continue
        val camera = frame.camera
        camera.getViewMatrix(view, 0)
        camera.getProjectionMatrix(proj, 0, 0.01f, 10f)
        val face = s.getAllTrackables(AugmentedFace::class.java).firstOrNull { it.trackingState == TrackingState.TRACKING }
        var vertices: FloatArray? = null
        if (face != null) {
          face.centerPose.toMatrix(pose, 0)
          // ARCore hands out the same buffers each frame: read from the start.
          val vb = face.meshVertices
          vb.rewind()
          vertices = FloatArray(vb.remaining()).also { vb.get(it) }
          if (vertices.isEmpty()) vertices = null
          if (triangles == null) {
            val ib = face.meshTriangleIndices
            ib.rewind()
            triangles = ShortArray(ib.remaining()).also { ib.get(it) }
          }
        }
        val f = HybridArFaceFrame(
          hb.width.toDouble(),
          hb.height.toDouble(),
          frame.timestamp.toDouble(),
          HardwareBufferPointer.acquire(hb),
          sensorRotation.toDouble(),
          true,
          DoubleArray(0),
          view.map { it.toDouble() }.toDoubleArray(),
          proj.map { it.toDouble() }.toDoubleArray(),
          pose.map { it.toDouble() }.toDoubleArray(),
          vertices,
        )
        synchronized(lock) {
          latest?.release()
          latest = f
        }
        n++
        val now = System.nanoTime()
        if (now - t0 > 1_000_000_000L) {
          statusText = "%.1f fps, face=%b".format(n * 1e9 / (now - t0), face != null)
          n = 0
          t0 = now
        }
      } catch (e: Throwable) {
        statusText = "error: ${e.message}"
        Log.e(TAG, "update failed", e)
        Thread.sleep(50)
      }
    }
  }

  companion object {
    private const val TAG = "NitroVtoArCore"
  }
}
