package eu.alan.vto.core

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.nio.ByteBuffer
import java.util.TreeMap

/** How a model authors a tinted lens. An image multiplies the value it is named after. */
class TintedLens(
    val tint: FloatArray,
    val tintImage: Bitmap?,
    val transmission: Float,
    val transmissionImage: Bitmap?,
    val roughness: Float,
    val specularFactor: Float,
    val specularColor: FloatArray,
    val specularColorImage: Bitmap?,
) {
    val nodes = mutableListOf<String>()
}

/**
 * Finds the tinted lenses of a glb and gives each a second copy of its geometry,
 * because [TintedLensRenderer] draws them twice.
 *
 * Clear lenses are left alone: they blend at a low alpha, which already shows
 * what is behind them.
 */
class GlbTintedLenses(source: ByteBuffer) {

    /** The glb to give to gltfio. */
    val glb: ByteBuffer

    val lenses: List<TintedLens>

    init {
        val json = GlbJson(source)
        val insertions = TreeMap<Int, String>()
        // By offset of the material, which both lenses usually share.
        val lensByMaterial = TreeMap<Int, TintedLens>()

        for (node in json.rootMember("nodes")?.let { json.children(it) }.orEmpty()) {
            val name = json.string(json.member(node, "name"))
            if (name != "LensL_geometry" && name != "LensR_geometry") continue

            val mesh = json.rootEntry("meshes", json.member(node, "mesh"))
            val primitives = json.member(mesh, "primitives") ?: continue
            val part = json.children(primitives).singleOrNull() ?: continue

            val material = json.rootEntry("materials", json.member(part, "material")) ?: continue
            val lens = lensByMaterial[material.first] ?: readMaterial(json, material) ?: continue
            lensByMaterial[material.first] = lens

            insertions[part.last + 1] = "," + json.text(part)
            lens.nodes.add(name)
        }
        lenses = lensByMaterial.values.toList()
        glb = json.inserting(insertions)
    }

    /** Null when the material isn't a tinted lens. */
    private fun readMaterial(json: GlbJson, material: IntRange): TintedLens? {
        val extensions = json.member(material, "extensions")
        val transmission = json.member(extensions, "KHR_materials_transmission") ?: return null

        val pbr = json.member(material, "pbrMetallicRoughness")
        val baseColor = floatArrayOf(1f, 1f, 1f, 1f)
        readNumbers(json, json.member(pbr, "baseColorFactor"), baseColor)
        if (baseColor[3] < 0.99f) return null

        val specular = json.member(extensions, "KHR_materials_specular")
        val specularColor = floatArrayOf(1f, 1f, 1f)
        readNumbers(json, json.member(specular, "specularColorFactor"), specularColor)

        return TintedLens(
            tint = baseColor.copyOf(3),
            tintImage = readImage(json, json.member(pbr, "baseColorTexture")),
            transmission = json.number(json.member(transmission, "transmissionFactor"), 0.0).toFloat(),
            transmissionImage = readImage(json, json.member(transmission, "transmissionTexture")),
            roughness = json.number(json.member(pbr, "roughnessFactor"), 1.0).toFloat(),
            specularFactor = json.number(json.member(specular, "specularFactor"), 1.0).toFloat(),
            specularColor = specularColor,
            specularColorImage = readImage(json, json.member(specular, "specularColorTexture")),
        )
    }

    /** Writes the numbers of a JSON array over the first components of [out]. */
    private fun readNumbers(json: GlbJson, array: IntRange?, out: FloatArray) {
        val items = array?.let { json.children(it) } ?: return
        for (i in 0 until minOf(out.size, items.size)) {
            out[i] = json.number(items[i], 0.0).toFloat()
        }
    }

    /** Image of a material's [reference] to a texture, null when there is none. */
    private fun readImage(json: GlbJson, reference: IntRange?): Bitmap? {
        val image = json.textureImage(json.member(reference, "index")) ?: return null
        val options = BitmapFactory.Options().apply {
            inPremultiplied = false
            inScaled = false
        }
        return BitmapFactory.decodeByteArray(image, 0, image.size, options)
    }
}
