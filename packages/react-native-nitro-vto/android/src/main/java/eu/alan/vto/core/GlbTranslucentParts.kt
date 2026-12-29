package eu.alan.vto.core

import android.graphics.Bitmap
import java.nio.ByteBuffer
import java.util.TreeMap

/** How a model authors a translucent part. An image multiplies the value it is named after. */
class TranslucentPart(
    val doubleSided: Boolean,
    val baseColor: FloatArray,
    val baseColorImage: Bitmap?,
    val metallic: Float,
    val roughness: Float,
    val metallicRoughnessImage: Bitmap?,
    /** 0 when there is no normal map. */
    val normalScale: Float,
    val normalImage: Bitmap?,
    val transmission: Float,
    val transmissionImage: Bitmap?,
    val specularFactor: Float,
    val specularImage: Bitmap?,
    val specularColor: FloatArray,
    val specularColorImage: Bitmap?,
    val ior: Float,
) {
    val nodes = mutableListOf<String>()
}

/**
 * Finds the translucent parts of a glb: rims, temples and nose pads that let
 * light through. Lenses and parts that blend by alpha aren't.
 */
class GlbTranslucentParts(glb: ByteBuffer) {

    /** One per material. */
    val parts: List<TranslucentPart>

    init {
        val json = GlbJson(glb)
        // By offset of the material, which rims and temples usually share.
        val partByMaterial = TreeMap<Int, TranslucentPart>()

        for (node in json.rootMember("nodes")?.let { json.children(it) }.orEmpty()) {
            val name = json.string(json.member(node, "name"))
            if (name.isEmpty() || name == "LensL_geometry" || name == "LensR_geometry") continue

            val mesh = json.rootEntry("meshes", json.member(node, "mesh"))
            val primitives = json.member(mesh, "primitives") ?: continue
            val primitive = json.children(primitives).singleOrNull() ?: continue

            val material = json.rootEntry("materials", json.member(primitive, "material")) ?: continue
            val part = partByMaterial[material.first] ?: readMaterial(json, material) ?: continue
            partByMaterial[material.first] = part
            part.nodes.add(name)
        }
        parts = partByMaterial.values.toList()
    }

    /** Null when the material isn't translucent. */
    private fun readMaterial(json: GlbJson, material: IntRange): TranslucentPart? {
        val extensions = json.member(material, "extensions")
        val transmission = json.member(extensions, "KHR_materials_transmission")
        val transmissionFactor = json.number(json.member(transmission, "transmissionFactor"), 0.0).toFloat()
        if (transmissionFactor <= 0f) return null
        if (json.string(json.member(material, "alphaMode")) == "BLEND") return null

        val pbr = json.member(material, "pbrMetallicRoughness")
        val baseColor = floatArrayOf(1f, 1f, 1f)
        json.numbers(json.member(pbr, "baseColorFactor"), baseColor)

        val normal = json.member(material, "normalTexture")
        val normalImage = readImage(json, normal)

        val specular = json.member(extensions, "KHR_materials_specular")
        val specularColor = floatArrayOf(1f, 1f, 1f)
        json.numbers(json.member(specular, "specularColorFactor"), specularColor)

        return TranslucentPart(
            doubleSided = json.member(material, "doubleSided")?.let { json.text(it) } == "true",
            baseColor = baseColor,
            baseColorImage = readImage(json, json.member(pbr, "baseColorTexture")),
            metallic = json.number(json.member(pbr, "metallicFactor"), 1.0).toFloat(),
            roughness = json.number(json.member(pbr, "roughnessFactor"), 1.0).toFloat(),
            metallicRoughnessImage = readImage(json, json.member(pbr, "metallicRoughnessTexture")),
            normalScale =
                if (normalImage == null) 0f else json.number(json.member(normal, "scale"), 1.0).toFloat(),
            normalImage = normalImage,
            transmission = transmissionFactor,
            transmissionImage = readImage(json, json.member(transmission, "transmissionTexture")),
            specularFactor = json.number(json.member(specular, "specularFactor"), 1.0).toFloat(),
            specularImage = readImage(json, json.member(specular, "specularTexture")),
            specularColor = specularColor,
            specularColorImage = readImage(json, json.member(specular, "specularColorTexture")),
            ior = json.number(json.member(json.member(extensions, "KHR_materials_ior"), "ior"), 1.5).toFloat(),
        )
    }

    /** Image of a material's [reference] to a texture, null when there is none. */
    private fun readImage(json: GlbJson, reference: IntRange?): Bitmap? =
        ModelTextures.decode(json.textureImage(json.member(reference, "index")))
}
