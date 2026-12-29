package eu.alan.vto.core

import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Removes the texture entries of a glb that no material references.
 *
 * gltfio uploads every entry in order, and reuses the upload when a later entry
 * points at the same image. An unreferenced entry is uploaded as linear data, so
 * a base color sharing its image misses the sRGB decode and renders too pale.
 */
object GlbTexturePruner {

    private const val MAGIC = 0x46546C67 // "glTF"

    // glb layout: 12-byte header, then the JSON chunk's length, type and content.
    private const val JSON_LENGTH_OFFSET = 12
    private const val JSON_OFFSET = 20

    /** Edits [buffer] in place. Leaves it as is when there is nothing to remove or it can't be parsed. */
    fun pruneUnusedTextures(buffer: ByteBuffer) {
        val glb = buffer.duplicate().order(ByteOrder.LITTLE_ENDIAN)
        if (glb.limit() < JSON_OFFSET || glb.getInt(0) != MAGIC) return
        val jsonLength = glb.getInt(JSON_LENGTH_OFFSET)
        if (jsonLength < 0 || jsonLength > glb.limit() - JSON_OFFSET) return

        val root = glb.trimmed(JSON_OFFSET until JSON_OFFSET + jsonLength)
        if (root.isEmpty()) return
        val members = glb.members(root)
        val textures = members["\"textures\""] ?: return
        val materials = members["\"materials\""] ?: return

        val entries = glb.children(textures)
        val references = glb.textureIndices(materials)
        val referenced = references.map { glb.text(it).toIntOrNull() ?: return }
        if (referenced.any { it !in entries.indices }) return

        val kept = referenced.distinct().sorted()
        if (kept.isEmpty() || kept.size == entries.size) return

        // Patch in place and pad with spaces: a new index is never longer than
        // the old one, and no other offset in the file moves.
        val array = kept.joinToString(",", "[", "]") { glb.text(entries[it]) }
        glb.overwrite(textures, array)
        references.forEachIndexed { i, reference ->
            glb.overwrite(reference, kept.indexOf(referenced[i]).toString())
        }
    }

    // The ranges below are byte ranges of a JSON value or key, surrounding
    // whitespace excluded. ISO-8859-1 maps bytes to chars one to one, so text
    // is written back unchanged whatever its encoding.

    private fun ByteBuffer.text(range: IntRange): String {
        val bytes = ByteArray(range.count()) { get(range.first + it) }
        return String(bytes, Charsets.ISO_8859_1)
    }

    /** Replaces the content of [target], which is at least as long as [content]. */
    private fun ByteBuffer.overwrite(target: IntRange, content: String) {
        val bytes = content.toByteArray(Charsets.ISO_8859_1)
        for (i in target) {
            put(i, bytes.getOrElse(i - target.first) { ' '.code.toByte() })
        }
    }

    private fun ByteBuffer.charAt(index: Int): Char = (get(index).toInt() and 0xFF).toChar()

    private fun ByteBuffer.trimmed(range: IntRange): IntRange {
        var first = range.first
        var last = range.last
        while (first <= last && charAt(first) in " \n\r\t") first++
        while (first <= last && charAt(last) in " \n\r\t") last--
        return first..last
    }

    /** Direct children of a JSON object or array. Object children alternate key, value. */
    private fun ByteBuffer.children(container: IntRange): List<IntRange> {
        val result = mutableListOf<IntRange>()
        var start = container.first + 1
        var depth = 0
        var inString = false
        var i = start
        while (i <= container.last) {
            val c = charAt(i)
            if (inString) {
                if (c == '\\') i++ else if (c == '"') inString = false
            } else if (c == '"') {
                inString = true
            } else if (c == '{' || c == '[') {
                depth++
            } else if (depth > 0) {
                if (c == '}' || c == ']') depth--
            } else if (c == ',' || c == ':' || c == '}' || c == ']') {
                val child = trimmed(start until i)
                if (!child.isEmpty()) result.add(child)
                if (c == '}' || c == ']') break
                start = i + 1
            }
            i++
        }
        return result
    }

    /** Values of a JSON object by key, quotes included. */
    private fun ByteBuffer.members(obj: IntRange): Map<String, IntRange> =
        children(obj).chunked(2).filter { it.size == 2 }.associate { (key, value) -> text(key) to value }

    /**
     * Every "index" value below [value]. Within materials, only texture
     * references have one.
     */
    private fun ByteBuffer.textureIndices(value: IntRange): List<IntRange> =
        when (charAt(value.first)) {
            '[' -> children(value).flatMap { textureIndices(it) }
            '{' -> members(value).flatMap { (key, item) ->
                if (key == "\"index\"") listOf(item) else textureIndices(item)
            }
            else -> emptyList()
        }
}
