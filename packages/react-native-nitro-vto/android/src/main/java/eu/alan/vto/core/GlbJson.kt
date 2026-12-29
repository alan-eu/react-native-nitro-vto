package eu.alan.vto.core

import android.util.Base64
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.SortedMap

/**
 * Reads the JSON chunk of a glb, and locates its values so they can be edited as
 * text. A JSON library would escape the slashes of data URIs when writing them
 * back, which gltfio can't read.
 *
 * Ranges are byte ranges of a JSON value or key in the glb, surrounding
 * whitespace excluded.
 */
class GlbJson(val glb: ByteBuffer) {

    companion object {
        private const val MAGIC = 0x46546C67 // "glTF"

        // glb layout: 12-byte header (magic, version, total length), then the
        // JSON chunk's length, type and content, then the binary chunk's.
        private const val TOTAL_LENGTH_OFFSET = 8
        private const val JSON_LENGTH_OFFSET = 12
        private const val JSON_OFFSET = 20
        private const val CHUNK_HEADER_SIZE = 8
    }

    private val bytes = glb.duplicate().order(ByteOrder.LITTLE_ENDIAN)
    private val jsonLength = readJsonLength()
    private val rootItems =
        trimmed(JSON_OFFSET until JSON_OFFSET + jsonLength)?.let { children(it) }.orEmpty()

    // 0 when this isn't a glb.
    private fun readJsonLength(): Int {
        if (bytes.limit() < JSON_OFFSET || bytes.getInt(0) != MAGIC) return 0
        val length = bytes.getInt(JSON_LENGTH_OFFSET)
        return if (length in 0..bytes.limit() - JSON_OFFSET) length else 0
    }

    /**
     * Content of a range. ISO-8859-1 maps bytes to chars one to one, so text is
     * written back unchanged whatever its encoding.
     */
    fun text(range: IntRange): String = String(read(range.first, range.count()), Charsets.ISO_8859_1)

    /** Direct children of an object or array. Object children alternate key, value. */
    fun children(container: IntRange): List<IntRange> {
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
                trimmed(start until i)?.let { result.add(it) }
                if (c == '}' || c == ']') break
                start = i + 1
            }
            i++
        }
        return result
    }

    /** Value of [key] in an object. */
    fun member(obj: IntRange?, key: String): IntRange? = obj?.let { member(children(it), key) }

    /** Value of [key] in the root object. */
    fun rootMember(key: String): IntRange? = member(rootItems, key)

    /** Entry of a root array such as "materials" that the JSON number [index] refers to. */
    fun rootEntry(key: String, index: IntRange?): IntRange? {
        val array = rootMember(key) ?: return null
        val position = index?.let { text(it).toIntOrNull() } ?: return null
        return children(array).getOrNull(position)
    }

    /** [range] as a number, or [fallback] when there is none. */
    fun number(range: IntRange?, fallback: Double): Double =
        if (range == null) fallback else text(range).toDoubleOrNull() ?: 0.0

    /** Writes the numbers of an array over the first components of [out]. */
    fun numbers(array: IntRange?, out: FloatArray) {
        val items = array?.let { children(it) } ?: return
        for (i in 0 until minOf(out.size, items.size)) {
            out[i] = number(items[i], out[i].toDouble()).toFloat()
        }
    }

    /** [range] as a string without its quotes, empty when there is none. */
    fun string(range: IntRange?): String =
        if (range == null || range.count() < 2) ""
        else String(read(range.first + 1, range.count() - 2), Charsets.UTF_8)

    /** Bytes of the image of the texture that the JSON number [index] refers to, null when there is none in the glb. */
    fun textureImage(index: IntRange?): ByteArray? {
        val image = rootEntry("images", member(rootEntry("textures", index), "source"))

        val uri = member(image, "uri")?.let { text(it) }.orEmpty()
        val comma = uri.indexOf(',')
        if (uri.startsWith("\"data:") && comma >= 0) {
            return try {
                Base64.decode(uri.substring(comma + 1, uri.length - 1), Base64.DEFAULT)
            } catch (e: IllegalArgumentException) {
                null
            }
        }

        val view = rootEntry("bufferViews", member(image, "bufferView"))
        val offset = JSON_OFFSET.toLong() + jsonLength + CHUNK_HEADER_SIZE +
            number(member(view, "byteOffset"), 0.0).toLong()
        val length = number(member(view, "byteLength"), 0.0).toLong()
        if (length <= 0 || offset < 0 || offset > bytes.limit() || length > bytes.limit() - offset) return null
        return read(offset.toInt(), length.toInt())
    }

    /** A copy of the glb with text inserted in its JSON, by offset in this glb. */
    fun inserting(insertions: SortedMap<Int, String>): ByteBuffer {
        if (insertions.isEmpty()) return glb

        // Chunks are 4-byte aligned; JSON is padded with spaces.
        val inserted = insertions.values.sumOf { it.length }
        val padding = (4 - inserted % 4) % 4
        val jsonEnd = JSON_OFFSET + jsonLength

        val result = ByteBuffer.allocateDirect(bytes.limit() + inserted + padding)
            .order(ByteOrder.LITTLE_ENDIAN)
        var copied = 0
        for ((offset, addition) in insertions) {
            result.put(slice(copied, offset))
            result.put(addition.toByteArray(Charsets.ISO_8859_1))
            copied = offset
        }
        result.put(slice(copied, jsonEnd))
        result.put(" ".repeat(padding).toByteArray(Charsets.ISO_8859_1))
        result.put(slice(jsonEnd, bytes.limit()))

        result.putInt(JSON_LENGTH_OFFSET, jsonLength + inserted + padding)
        result.putInt(TOTAL_LENGTH_OFFSET, result.limit())
        result.rewind()
        return result
    }

    private fun member(items: List<IntRange>, key: String): IntRange? {
        for (i in 0 until items.size - 1 step 2) {
            if (text(items[i]) == "\"$key\"") return items[i + 1]
        }
        return null
    }

    private fun charAt(index: Int): Char = (bytes.get(index).toInt() and 0xFF).toChar()

    private fun trimmed(range: IntRange): IntRange? {
        var first = range.first
        var last = range.last
        while (first <= last && charAt(first) in " \n\r\t") first++
        while (first <= last && charAt(last) in " \n\r\t") last--
        return (first..last).takeUnless { it.isEmpty() }
    }

    private fun slice(from: Int, to: Int): ByteBuffer {
        val slice = bytes.duplicate()
        slice.limit(to)
        slice.position(from)
        return slice
    }

    private fun read(offset: Int, length: Int): ByteArray {
        val result = ByteArray(length)
        slice(offset, offset + length).get(result)
        return result
    }
}
