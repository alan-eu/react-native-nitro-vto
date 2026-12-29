package eu.alan.vto.core

import java.nio.ByteBuffer

/**
 * Removes the texture entries of a glb that no material references.
 *
 * gltfio uploads every entry in order, and reuses the upload when a later entry
 * points at the same image. An unreferenced entry is uploaded as linear data, so
 * a base color sharing its image misses the sRGB decode and renders too pale.
 */
object GlbTexturePruner {

    /** Edits [glb] in place. Leaves it as is when there is nothing to remove or it can't be parsed. */
    fun pruneUnusedTextures(glb: ByteBuffer) {
        val json = GlbJson(glb)
        val textures = json.rootMember("textures") ?: return
        val materials = json.rootMember("materials") ?: return

        val entries = json.children(textures)
        val references = textureIndices(json, materials)
        val referenced = references.map { json.text(it).toIntOrNull() ?: return }
        if (referenced.any { it !in entries.indices }) return

        val kept = referenced.distinct().sorted()
        if (kept.isEmpty() || kept.size == entries.size) return

        // Patch in place and pad with spaces: a new index is never longer than
        // the old one, and no other offset in the file moves.
        val array = kept.joinToString(",", "[", "]") { json.text(entries[it]) }
        overwrite(glb, textures, array)
        references.forEachIndexed { i, reference ->
            overwrite(glb, reference, kept.indexOf(referenced[i]).toString())
        }
    }

    /**
     * Every "index" value below [value]. Within materials, only texture
     * references have one.
     */
    private fun textureIndices(json: GlbJson, value: IntRange): List<IntRange> {
        val type = json.text(value.first..value.first)
        return when (type) {
            "[" -> json.children(value).flatMap { textureIndices(json, it) }
            "{" -> json.children(value).chunked(2).filter { it.size == 2 }.flatMap { (key, item) ->
                if (json.text(key) == "\"index\"") listOf(item) else textureIndices(json, item)
            }
            else -> emptyList()
        }
    }

    /** Replaces the content of [target], which is at least as long as [content]. */
    private fun overwrite(glb: ByteBuffer, target: IntRange, content: String) {
        val bytes = content.toByteArray(Charsets.ISO_8859_1)
        for (i in target) {
            glb.put(i, bytes.getOrElse(i - target.first) { ' '.code.toByte() })
        }
    }
}
