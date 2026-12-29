package eu.alan.vto.core

import android.content.Context
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES30
import android.util.Log
import com.google.android.filament.Box
import com.google.android.filament.Engine
import com.google.android.filament.Entity
import com.google.android.filament.EntityManager
import com.google.android.filament.IndexBuffer
import com.google.android.filament.Material
import com.google.android.filament.MaterialInstance
import com.google.android.filament.RenderableManager
import com.google.android.filament.Scene
import com.google.android.filament.Texture
import com.google.android.filament.TextureSampler
import com.google.android.filament.VertexBuffer
import com.google.ar.core.Coordinates2d
import com.google.ar.core.Frame

/**
 * Handles camera texture rendering for AR background.
 * Creates and manages the EGL context, external texture, and fullscreen quad.
 */
class CameraTextureRenderer(private val context: Context) {

    companion object {
        private const val TAG = "CameraTextureRenderer"
    }

    // EGL context for ARCore
    private var eglDisplay: EGLDisplay = EGL14.EGL_NO_DISPLAY
    private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
    private var eglSurface: EGLSurface = EGL14.EGL_NO_SURFACE

    // Camera textures (multiple to avoid read/write conflicts with ARCore)
    // @see https://github.com/google/filament/issues/5498
    private var cameraTextureIds: IntArray = IntArray(4)
    private var cameraTextures: Array<Texture?> = arrayOfNulls(4)

    /** The camera feed. ARCore cycles through several textures, so it changes every frame. */
    lateinit var texture: Texture
        private set

    /** False in preview mode, where the background is a flat color. */
    var isShown = true
        private set

    /**
     * Coordinates in [texture] of a position on screen, x right and y up in
     * [0,1]. A 3x3 matrix, column by column.
     */
    val textureFromScreen = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)

    // Background quad
    private lateinit var cameraMaterial: Material
    private lateinit var cameraMaterialInstance: MaterialInstance
    @Entity private var backgroundQuadEntity: Int = 0
    private var backgroundQuadVertexBuffer: VertexBuffer? = null
    private var backgroundQuadIndexBuffer: IndexBuffer? = null
    private var uvTransformSet = false

    // Flat-color background for preview mode, swapped onto the same quad.
    private var solidMaterial: Material? = null
    private var solidMaterialInstance: MaterialInstance? = null

    // Reference to engine and scene (set during setup)
    private lateinit var engine: Engine
    private lateinit var scene: Scene

    /**
     * Returns the EGL context for sharing with Filament engine
     */
    fun getEglContext(): EGLContext = eglContext

    /**
     * Returns the camera texture IDs for ARCore (multiple textures to avoid sync issues)
     */
    fun getCameraTextureIds(): IntArray = cameraTextureIds

    /**
     * Initialize EGL context and create camera texture.
     * Must be called before creating Filament engine.
     */
    fun initializeEglContext() {
        createEglContext()
        makeEglContextCurrent()
        // Create multiple textures to avoid read/write sync issues with ARCore
        for (i in cameraTextureIds.indices) {
            cameraTextureIds[i] = createExternalTextureId()
        }
        Log.d(TAG, "Created camera texture IDs: ${cameraTextureIds.contentToString()}")
    }

    /**
     * Setup the camera background rendering.
     * Must be called after Filament engine is created.
     */
    fun setup(engine: Engine, scene: Scene) {
        this.engine = engine
        this.scene = scene

        // Load camera background material
        val materialBuffer = LoaderUtils.loadAsset(context, "materials/camera_background.filamat")
        cameraMaterial = Material.Builder()
            .payload(materialBuffer, materialBuffer.remaining())
            .build(engine)
        cameraMaterialInstance = cameraMaterial.createInstance()

        // Import all external OES textures that ARCore cycles through
        for (i in cameraTextureIds.indices) {
            cameraTextures[i] = Texture.Builder()
                .sampler(Texture.Sampler.SAMPLER_EXTERNAL)
                .format(Texture.InternalFormat.RGB8)
                .importTexture(cameraTextureIds[i].toLong())
                .build(engine)
        }

        // Set initial texture on material (will be updated each frame)
        texture = cameraTextures[0]!!
        cameraMaterialInstance.setParameter(
            "cameraTexture",
            texture,
            TextureSampler(
                TextureSampler.MinFilter.LINEAR,
                TextureSampler.MagFilter.LINEAR,
                TextureSampler.WrapMode.CLAMP_TO_EDGE
            )
        )

        Log.d(TAG, "Camera textures imported, IDs: ${cameraTextureIds.contentToString()}")

        // Flat-color background material for preview mode. Optional: without it
        // preview mode still renders, on the camera feed's last contents.
        try {
            val solidBuffer = LoaderUtils.loadAsset(context, "materials/background_solid.filamat")
            solidMaterial = Material.Builder()
                .payload(solidBuffer, solidBuffer.remaining())
                .build(engine)
            solidMaterialInstance = solidMaterial?.createInstance()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to load solid background material; preview background disabled: ${e.message}")
        }

        // Create fullscreen quad geometry
        createBackgroundQuad()
    }

    /**
     * Preview mode: paint the background quad with a flat color instead of the
     * camera feed. Components are sRGB in [0,1]; the material undoes the view's
     * tonemap so the pixel on screen is exactly this color. Idempotent.
     */
    fun useSolidBackground(red: Float, green: Float, blue: Float) {
        val instance = solidMaterialInstance ?: return
        // Raw sRGB components: the material does its own sRGB→linear step (it
        // has to, to pre-invert the view's tonemap), so Filament must not
        // convert here.
        instance.setParameter("color", red, green, blue, 1f)
        bindBackgroundMaterial(instance)
        isShown = false
    }

    /**
     * Bind the camera feed back onto the background quad after
     * [useSolidBackground]. Idempotent.
     */
    fun useCameraFeed() {
        bindBackgroundMaterial(cameraMaterialInstance)
        isShown = true
    }

    /**
     * Swap which material draws the background quad. The quad, its geometry and
     * its render priority stay put — only the shader bound to it changes.
     */
    private fun bindBackgroundMaterial(instance: MaterialInstance) {
        if (backgroundQuadEntity == 0) return
        val rm = engine.renderableManager
        val ri = rm.getInstance(backgroundQuadEntity)
        if (ri == 0) return
        rm.setMaterialInstanceAt(ri, 0, instance)
    }

    /**
     * Make EGL context current for OpenGL operations
     */
    fun makeEglContextCurrent() {
        if (!EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)) {
            throw RuntimeException("Unable to make EGL context current")
        }
    }

    /**
     * Update the material to use the correct texture for the current frame.
     * ARCore cycles through the texture array, so we need to bind the right one.
     */
    fun updateCameraTexture(frame: Frame) {
        val currentTextureId = frame.cameraTextureName
        val index = cameraTextureIds.indexOf(currentTextureId)
        if (index >= 0 && cameraTextures[index] != null) {
            texture = cameraTextures[index]!!
            cameraMaterialInstance.setParameter(
                "cameraTexture",
                texture,
                TextureSampler(
                    TextureSampler.MinFilter.LINEAR,
                    TextureSampler.MagFilter.LINEAR,
                    TextureSampler.WrapMode.CLAMP_TO_EDGE
                )
            )
        }
    }

    /**
     * Update UV coordinates using ARCore's transformCoordinates2d
     */
    fun updateUvTransform(frame: Frame): Boolean {
        if (uvTransformSet) return true

        try {
            // NDC coordinates for the 4 quad vertices
            val ndcCoords = floatArrayOf(
                0f, 0f,  // bottom-left
                1f, 0f,  // bottom-right
                0f, 1f,  // top-left
                1f, 1f   // top-right
            )

            // Output buffer for transformed texture coordinates
            val textureCoords = FloatArray(8)

            // Transform NDC to texture coordinates using ARCore
            frame.transformCoordinates2d(
                Coordinates2d.VIEW_NORMALIZED,
                ndcCoords,
                Coordinates2d.TEXTURE_NORMALIZED,
                textureCoords
            )

            // Build new vertex data with positions and transformed UVs
            // Flipped vertically AND horizontally (for front camera mirror effect)
            val vertices = floatArrayOf(
                -1f, -1f, textureCoords[6], textureCoords[7],  // bottom-left gets bottom-right UV
                 1f, -1f, textureCoords[4], textureCoords[5],  // bottom-right gets bottom-left UV
                -1f,  1f, textureCoords[2], textureCoords[3],  // top-left gets top-right UV
                 1f,  1f, textureCoords[0], textureCoords[1]   // top-right gets top-left UV
            )

            backgroundQuadVertexBuffer?.setBufferAt(engine, 0, MatrixUtils.createFloatBuffer(vertices))

            // Same mapping as a matrix, from the corners of the quad.
            for (axis in 0..1) {
                val bottomLeft = vertices[2 + axis]
                textureFromScreen[axis] = vertices[6 + axis] - bottomLeft      // along x
                textureFromScreen[3 + axis] = vertices[10 + axis] - bottomLeft // along y
                textureFromScreen[6 + axis] = bottomLeft
            }
            uvTransformSet = true
            return true
        } catch (e: Exception) {
            Log.e(TAG, "Failed to update UV transform: ${e.message}")
            return false
        }
    }

    /**
     * Reset UV transform flag (call when session is reset)
     */
    fun resetUvTransform() {
        uvTransformSet = false
    }

    /**
     * Destroy all resources
     */
    fun destroy() {
        // Order matters: renderable (entity) -> geometry buffers -> material
        // instance -> material. Filament asserts if a material is destroyed
        // while instances are still alive ("destroying material 'camera_feed'
        // but 1 instances still alive"), which crashed com.alanmobile.

        scene.removeEntity(backgroundQuadEntity)
        EntityManager.get().destroy(backgroundQuadEntity)

        backgroundQuadVertexBuffer?.let { engine.destroyVertexBuffer(it) }
        backgroundQuadVertexBuffer = null
        backgroundQuadIndexBuffer?.let { engine.destroyIndexBuffer(it) }
        backgroundQuadIndexBuffer = null

        engine.destroyMaterialInstance(cameraMaterialInstance)
        engine.destroyMaterial(cameraMaterial)
        solidMaterialInstance?.let { engine.destroyMaterialInstance(it) }
        solidMaterialInstance = null
        solidMaterial?.let { engine.destroyMaterial(it) }
        solidMaterial = null

        // Destroy all camera textures
        for (texture in cameraTextures) {
            texture?.let { engine.destroyTexture(it) }
        }

        // Destroy EGL context
        EGL14.eglDestroySurface(eglDisplay, eglSurface)
        EGL14.eglDestroyContext(eglDisplay, eglContext)
        EGL14.eglTerminate(eglDisplay)
    }

    private fun createEglContext() {
        eglDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        if (eglDisplay == EGL14.EGL_NO_DISPLAY) {
            throw RuntimeException("Unable to get EGL display")
        }

        val version = IntArray(2)
        if (!EGL14.eglInitialize(eglDisplay, version, 0, version, 1)) {
            throw RuntimeException("Unable to initialize EGL")
        }

        val configAttribs = intArrayOf(
            EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
            EGL14.EGL_RED_SIZE, 8,
            EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_DEPTH_SIZE, 16,
            EGL14.EGL_NONE
        )

        val configs = arrayOfNulls<EGLConfig>(1)
        val numConfigs = IntArray(1)
        EGL14.eglChooseConfig(eglDisplay, configAttribs, 0, configs, 0, 1, numConfigs, 0)

        if (numConfigs[0] == 0) {
            throw RuntimeException("Unable to find suitable EGL config")
        }

        val contextAttribs = intArrayOf(
            EGL14.EGL_CONTEXT_CLIENT_VERSION, 3,
            EGL14.EGL_NONE
        )

        eglContext = EGL14.eglCreateContext(eglDisplay, configs[0], EGL14.EGL_NO_CONTEXT, contextAttribs, 0)
        if (eglContext == EGL14.EGL_NO_CONTEXT) {
            throw RuntimeException("Unable to create EGL context")
        }

        val surfaceAttribs = intArrayOf(
            EGL14.EGL_WIDTH, 1,
            EGL14.EGL_HEIGHT, 1,
            EGL14.EGL_NONE
        )
        eglSurface = EGL14.eglCreatePbufferSurface(eglDisplay, configs[0], surfaceAttribs, 0)
        if (eglSurface == EGL14.EGL_NO_SURFACE) {
            throw RuntimeException("Unable to create EGL surface")
        }
    }

    private fun createExternalTextureId(): Int {
        val textures = IntArray(1)
        GLES30.glGenTextures(1, textures, 0)
        GLES30.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textures[0])
        GLES30.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE)
        GLES30.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE)
        GLES30.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR)
        GLES30.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
        return textures[0]
    }

    private fun createBackgroundQuad() {
        // Position (x,y) and UV (u,v) for each vertex - UVs set later by ARCore
        val vertices = floatArrayOf(
            -1f, -1f, 0f, 0f,
             1f, -1f, 0f, 0f,
            -1f,  1f, 0f, 0f,
             1f,  1f, 0f, 0f
        )

        backgroundQuadVertexBuffer = VertexBuffer.Builder()
            .vertexCount(4)
            .bufferCount(1)
            .attribute(VertexBuffer.VertexAttribute.POSITION, 0, VertexBuffer.AttributeType.FLOAT2, 0, 16)
            .attribute(VertexBuffer.VertexAttribute.UV0, 0, VertexBuffer.AttributeType.FLOAT2, 8, 16)
            .build(engine)
        backgroundQuadVertexBuffer!!.setBufferAt(engine, 0, MatrixUtils.createFloatBuffer(vertices))

        val indices = shortArrayOf(0, 1, 2, 2, 1, 3)
        // Field (not local) so destroy() can free it — otherwise this IndexBuffer
        // leaks and engine.destroy() asserts.
        backgroundQuadIndexBuffer = IndexBuffer.Builder()
            .indexCount(6)
            .bufferType(IndexBuffer.Builder.IndexType.USHORT)
            .build(engine)
        backgroundQuadIndexBuffer!!.setBuffer(engine, MatrixUtils.createShortBuffer(indices))

        // Create entity
        backgroundQuadEntity = EntityManager.get().create()

        // Bounding box for the fullscreen quad (prevents frustum culling)
        val boundingBox = Box(-1f, -1f, 0f, 1f, 1f, 0f)

        RenderableManager.Builder(1)
            .material(0, cameraMaterialInstance)
            .geometry(0, RenderableManager.PrimitiveType.TRIANGLES, backgroundQuadVertexBuffer!!, backgroundQuadIndexBuffer!!)
            .boundingBox(boundingBox)
            .culling(false)
            .receiveShadows(false)
            .castShadows(false)
            .priority(0)  // background: camera(0) → occluder(1) → glasses(4)
            .build(engine, backgroundQuadEntity)

        scene.addEntity(backgroundQuadEntity)
    }
}
