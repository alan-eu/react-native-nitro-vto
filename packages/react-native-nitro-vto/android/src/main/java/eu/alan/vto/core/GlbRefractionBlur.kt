package eu.alan.vto.core

import java.nio.ByteBuffer
import java.util.TreeMap

/**
 * Narrows the blur of what is seen through translucent parts (ADR 0025).
 *
 * Filament blurs by roughness alone, as if everything behind a part were far
 * away, but skin is right behind the frame. It also blurs less as the index of
 * refraction nears 1, so this lowers the index. That would dim reflections too,
 * and a brighter specular color makes up for it exactly.
 */
object GlbRefractionBlur {

    // What materials use when they don't author an index of refraction.
    private const val DEFAULT_IOR = 1.5f

    // Gives the blur that a frame's roughness causes on skin 15 mm behind it.
    // Mirrored on iOS in GlbRefractionBlur.mm.
    private const val SKIN_DISTANCE_IOR = 1.15f

    private val specularScale = reflectance(DEFAULT_IOR) / reflectance(SKIN_DISTANCE_IOR)

    /** Returns [glb] itself when there is nothing to change or it can't be parsed. */
    fun matchSkinDistance(glb: ByteBuffer): ByteBuffer {
        val json = GlbJson(glb)
        val materials = json.rootMember("materials") ?: return glb
        if (isMilky(json)) return glb

        val insertions = TreeMap<Int, String>()
        for (material in json.children(materials)) {
            val extensions = json.member(material, "extensions") ?: continue
            if (json.member(extensions, "KHR_materials_transmission") == null) continue
            if (json.member(extensions, "KHR_materials_ior") != null) continue

            var added = "\"KHR_materials_ior\":{\"ior\":$SKIN_DISTANCE_IOR},"
            val specular = json.member(extensions, "KHR_materials_specular")
            val color = json.member(specular, "specularColorFactor")
            val scaled = scaledSpecularColor(json, color)
            if (specular == null) {
                added += "\"KHR_materials_specular\":{\"specularColorFactor\":$scaled},"
            } else if (color == null) {
                val separator = if (json.children(specular).isEmpty()) "" else ","
                insertions[specular.first + 1] = "\"specularColorFactor\":$scaled$separator"
            } else {
                // Leaves the authored value under a name that gltfio ignores.
                insertions[color.first] = "$scaled,\"authoredSpecularColorFactor\":"
            }
            insertions[extensions.first + 1] = added
        }
        return json.inserting(insertions)
    }

    /** Share of the light that is reflected when looking straight at the surface. */
    private fun reflectance(ior: Float): Float {
        val ratio = (ior - 1f) / (ior + 1f)
        return ratio * ratio
    }

    /**
     * Whether the authoring tool marks the frame as milky. gltfio doesn't know that
     * setting, and less blur would make these frames look even clearer.
     */
    private fun isMilky(json: GlbJson): Boolean {
        val extras = json.member(json.rootMember("asset"), "extras")
        val generations = json.member(extras, "generations") ?: return false
        return json.children(generations).any { generation ->
            val info = json.member(generation, "additionalInfo")
            json.string(json.member(info, "diffuseTransmission")) == "true"
        }
    }

    private fun scaledSpecularColor(json: GlbJson, authored: IntRange?): String {
        val color = floatArrayOf(1f, 1f, 1f)
        json.numbers(authored, color)
        return color.joinToString(",", "[", "]") { (it * specularScale).toString() }
    }
}
