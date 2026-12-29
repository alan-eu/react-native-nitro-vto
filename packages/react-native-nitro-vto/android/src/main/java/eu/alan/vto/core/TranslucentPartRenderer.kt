package eu.alan.vto.core

import android.content.Context
import android.graphics.Bitmap
import android.opengl.Matrix
import com.google.android.filament.Engine
import com.google.android.filament.Material
import com.google.android.filament.MaterialInstance
import com.google.android.filament.Texture
import com.google.android.filament.TextureSampler
import com.google.android.filament.gltfio.FilamentAsset

/**
 * Bends the light that goes through translucent parts (ADR 0026).
 *
 * gltfio's material shows what is straight behind each point, so a crystal rim
 * looks like a flat sheet of tinted glass. A real one is a thick bar: it bends
 * light by large angles, and picks it up from the side of the face or from the
 * room.
 */
class TranslucentPartRenderer(
    context: Context,
    private val engine: Engine,
    private val textures: ModelTextures,
    private val camera: CameraTextureRenderer,
    /** The reflection cubemap of the scene. */
    private val environment: Texture,
) {

    companion object {
        // Draws the parts before clear lenses, which have the default priority
        // of 4 and belong on top.
        private const val PRIORITY = 3
    }

    private val material: Material
    private val instances = mutableListOf<MaterialInstance>()

    private val mapSampler = TextureSampler(
        TextureSampler.MinFilter.LINEAR_MIPMAP_LINEAR,
        TextureSampler.MagFilter.LINEAR,
        TextureSampler.WrapMode.REPEAT,
    )
    private val roomSampler = TextureSampler(
        TextureSampler.MinFilter.LINEAR_MIPMAP_LINEAR,
        TextureSampler.MagFilter.LINEAR,
        TextureSampler.WrapMode.CLAMP_TO_EDGE,
    )
    private val cameraSampler = TextureSampler(
        TextureSampler.MinFilter.LINEAR,
        TextureSampler.MagFilter.LINEAR,
        TextureSampler.WrapMode.CLAMP_TO_EDGE,
    )

    private val headFromWorld = FloatArray(16)

    init {
        val buffer = LoaderUtils.loadAsset(context, "materials/translucent_part.filamat")
        material = Material.Builder().payload(buffer, buffer.remaining()).build(engine)
        // Filament can't fill in a missing external texture, and warns about each
        // new instance without one.
        material.setDefaultParameter("camera", camera.texture, cameraSampler)
    }

    /** Takes over the translucent parts of [asset], created from the glb of [translucentParts]. */
    fun attach(translucentParts: GlbTranslucentParts, asset: FilamentAsset) {
        val rm = engine.renderableManager
        for (part in translucentParts.parts) {
            val instance = createInstance(part)
            var templeInstance: MaterialInstance? = null

            for (node in part.nodes) {
                val isTemple = node.contains("Temple")
                if (isTemple && templeInstance == null) {
                    templeInstance = MaterialInstance.duplicate(instance, "temple")
                    templeInstance.setParameter("isTemple", true)
                    instances.add(templeInstance)
                }
                val ri = rm.getInstance(asset.getFirstEntityByName(node))
                rm.setMaterialInstanceAt(ri, 0, if (isTemple) templeInstance!! else instance)
                rm.setPriority(ri, PRIORITY)
            }
        }
        Matrix.setIdentityM(headFromWorld, 0)
        updateInstances()
    }

    /**
     * Call on every frame. The head's origin is at the nose bridge, with y up and
     * z out of the face.
     */
    fun update(headTransform: FloatArray) {
        Matrix.invertM(headFromWorld, 0, headTransform, 0)
        updateInstances()
    }

    /** Releases what the last attached asset used. Call after destroying the asset. */
    fun detach() {
        instances.forEach { engine.destroyMaterialInstance(it) }
        instances.clear()
    }

    fun destroy() {
        detach()
        engine.destroyMaterial(material)
    }

    private fun createInstance(part: TranslucentPart): MaterialInstance {
        val instance = material.createInstance()
        instances.add(instance)

        // Same as gltfio.
        instance.setDoubleSided(part.doubleSided)
        instance.setCullingMode(if (part.doubleSided) Material.CullingMode.NONE else Material.CullingMode.BACK)

        fun setMap(name: String, image: Bitmap?, isColor: Boolean) =
            instance.setParameter(name, textures.fromImage(image, isColor), mapSampler)

        instance.setParameter("baseColorFactor", part.baseColor[0], part.baseColor[1], part.baseColor[2])
        setMap("baseColorMap", part.baseColorImage, isColor = true)
        instance.setParameter("metallicFactor", part.metallic)
        instance.setParameter("roughnessFactor", part.roughness)
        setMap("metallicRoughnessMap", part.metallicRoughnessImage, isColor = false)
        instance.setParameter("normalScale", part.normalScale)
        setMap("normalMap", part.normalImage, isColor = false)
        instance.setParameter("transmissionFactor", part.transmission)
        setMap("transmissionMap", part.transmissionImage, isColor = false)
        instance.setParameter("specularFactor", part.specularFactor)
        setMap("specularMap", part.specularImage, isColor = false)
        instance.setParameter(
            "specularColorFactor", part.specularColor[0], part.specularColor[1], part.specularColor[2]
        )
        setMap("specularColorMap", part.specularColorImage, isColor = true)
        instance.setParameter("ior", part.ior)

        instance.setParameter("isTemple", false)
        instance.setParameter("room", environment, roomSampler)
        instance.setParameter("roomLastLevel", (environment.levels - 1).toFloat())
        instance.setParameter("roomIntensity", LightingConstants.STATIC_IBL_INTENSITY)
        return instance
    }

    private fun updateInstances() {
        for (instance in instances) {
            instance.setParameter("headFromWorld", MaterialInstance.FloatElement.MAT4, headFromWorld, 0, 1)
            instance.setParameter("showsCamera", camera.isShown)
            instance.setParameter("camera", camera.texture, cameraSampler)
            instance.setParameter(
                "cameraFromScreen", MaterialInstance.FloatElement.MAT3, camera.textureFromScreen, 0, 1
            )
        }
    }
}
