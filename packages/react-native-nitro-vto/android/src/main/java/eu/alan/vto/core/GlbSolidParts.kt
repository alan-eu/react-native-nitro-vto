package eu.alan.vto.core

import com.google.android.filament.MaterialInstance
import com.google.android.filament.gltfio.FilamentAsset
import java.nio.ByteBuffer
import java.util.TreeMap

/**
 * Keeps solid parts out of the refraction pass, so they show through translucent
 * ones (ADR 0024).
 *
 * gltfio takes the first of its shaders that supports what a material declares.
 * For an opaque material with KHR_materials_specular that is the transmission
 * shader, which draws in the refraction pass even with nothing to transmit. An
 * empty KHR_materials_clearcoat doesn't change the look, but only the shader made
 * for specular, which draws in the opaque pass, supports both.
 */
class GlbSolidParts(source: ByteBuffer) {

    // What gltfio leaves out of a material because of the clearcoat.
    private class DroppedSettings(
        val specularTexture: Boolean,
        val specularColorTexture: Boolean,
        val ior: Float?,
    )

    private val droppedByMaterial = mutableMapOf<String, DroppedSettings>()

    /** The glb to give to gltfio. */
    val glb: ByteBuffer

    init {
        val json = GlbJson(source)
        val insertions = TreeMap<Int, String>()

        for (material in json.rootMember("materials")?.let { json.children(it) }.orEmpty()) {
            val alphaMode = json.member(material, "alphaMode")
            if (alphaMode != null && json.string(alphaMode) != "OPAQUE") continue

            val extensions = json.member(material, "extensions") ?: continue
            val specular = json.member(extensions, "KHR_materials_specular") ?: continue
            if (json.member(extensions, "KHR_materials_transmission") != null) continue
            if (json.member(extensions, "KHR_materials_clearcoat") != null) continue

            insertions[extensions.first + 1] = "\"KHR_materials_clearcoat\":{},"

            val ior = json.member(json.member(extensions, "KHR_materials_ior"), "ior")
            droppedByMaterial[json.string(json.member(material, "name"))] = DroppedSettings(
                specularTexture = json.member(specular, "specularTexture") != null,
                specularColorTexture = json.member(specular, "specularColorTexture") != null,
                ior = ior?.let { json.number(it, 0.0).toFloat() },
            )
        }
        glb = json.inserting(insertions)
    }

    /**
     * gltfio ignores the specular textures and the index of refraction of
     * materials with a clearcoat. Sets them back, once [asset] is created from
     * [glb].
     */
    fun restoreDroppedSettings(asset: FilamentAsset) {
        val identity = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)
        for (material in asset.instance.materialInstances) {
            if (material.material.name != "specular_ubershader") continue

            val dropped = droppedByMaterial[material.name] ?: continue
            if (dropped.specularTexture) {
                material.setParameter("specularIndex", 0)
                material.setParameter("specularUvMatrix", MaterialInstance.FloatElement.MAT3, identity, 0, 1)
            }
            if (dropped.specularColorTexture) {
                material.setParameter("specularColorIndex", 0)
                material.setParameter("specularColorUvMatrix", MaterialInstance.FloatElement.MAT3, identity, 0, 1)
            }
            dropped.ior?.let { material.setParameter("ior", it) }
        }
    }
}
