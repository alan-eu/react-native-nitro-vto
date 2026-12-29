package eu.alan.vto.core

import com.google.android.filament.ColorGrading
import com.google.android.filament.Engine
import com.google.android.filament.ToneMapper
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.pow

/**
 * The view's tone curve: Khronos PBR Neutral without its shadow toe (ADR 0023).
 *
 * Colors come out unchanged up to [COMPRESSION_START], so the camera feed and
 * dark frames keep their shadows. Brighter highlights roll off instead of
 * clipping.
 *
 * Mirrored on iOS in NeutralColorGrading.mm, keep the two in sync.
 */
object NeutralColorGrading {

    /** Linear value of the brightest channel above which highlights are compressed. */
    private const val COMPRESSION_START = 0.8f

    /** How fast compressed highlights fade to white. */
    private const val DESATURATION = 0.15f

    /** Entries per side of the lookup table. */
    private const val LUT_SIZE = 33

    /** Brightest scene value the table covers, just under the limit of Filament's own. */
    private const val HDR_MAX = 58f

    /**
     * Range compression ahead of the table: values well below the knee stay
     * nearly linear, so shadows get as many table entries as they would without it.
     */
    private const val RANGE_KNEE = 2f

    // Filament runs tone mappers in linear Rec.2020. Same matrices as its
    // ColorSpaceUtils.h, written as rows.
    private val SRGB_TO_REC2020 = floatArrayOf(
        0.6275074f, 0.3292777f, 0.0433038f,
        0.0691077f, 0.9195045f, 0.0113591f,
        0.0163965f, 0.0880243f, 0.8955135f,
    )
    private val REC2020_TO_SRGB = floatArrayOf(
        1.6602135f, -0.5875643f, -0.0728276f,
        -0.1245520f, 1.1329461f, -0.0083483f,
        -0.0181550f, -0.1006048f, 1.1188319f,
    )

    fun build(engine: Engine): ColorGrading {
        // Filament's Android API can't take a custom tone mapper, and on iOS a
        // subclass doesn't link, so on both platforms the curve lives in a
        // lookup table. The table only accepts display colors in [0, 1]:
        // Filament's generic tone mapper first applies compressRange to fit
        // highlights in, and each entry undoes it.
        val lut = buildLut()
        val rangeCompressor = ToneMapper.Generic(1f, 1f, compressRange(1f), HDR_MAX)
        return ColorGrading.Builder()
            .toneMapper(rangeCompressor)
            .customLut(lut, LUT_SIZE)
            .build(engine)
    }

    /** RGB floats, red varying fastest. Direct and native-ordered, as Filament's JNI reads it raw. */
    private fun buildLut(): FloatBuffer {
        val lut = ByteBuffer.allocateDirect(LUT_SIZE * LUT_SIZE * LUT_SIZE * 3 * Float.SIZE_BYTES)
            .order(ByteOrder.nativeOrder())
            .asFloatBuffer()
        val decoded = FloatArray(LUT_SIZE) { srgbDecode(it / (LUT_SIZE - 1f)) }
        val color = FloatArray(3)

        for (b in 0 until LUT_SIZE) for (g in 0 until LUT_SIZE) for (r in 0 until LUT_SIZE) {
            color[0] = decoded[r]
            color[1] = decoded[g]
            color[2] = decoded[b]

            transform(SRGB_TO_REC2020, color)
            for (c in 0..2) color[c] = expandRange(color[c].coerceIn(0f, 1f))

            toneMap(color)
            transform(REC2020_TO_SRGB, color)
            for (c in 0..2) lut.put(srgbEncode(color[c].coerceIn(0f, 1f)))
        }
        lut.rewind()
        return lut
    }

    private fun toneMap(color: FloatArray) {
        val peak = maxOf(color[0], color[1], color[2])
        if (peak <= COMPRESSION_START) return

        val room = 1f - COMPRESSION_START
        val newPeak = 1f - room * room / (peak + room - COMPRESSION_START)
        val whiteness = 1f - 1f / (DESATURATION * (peak - newPeak) + 1f)
        for (c in 0..2) {
            val compressed = color[c] * (newPeak / peak)
            color[c] = compressed + (newPeak - compressed) * whiteness
        }
    }

    /** Maps [0, HDR_MAX] to [0, 1]. */
    private fun compressRange(x: Float): Float =
        (1f + RANGE_KNEE / HDR_MAX) * x / (x + RANGE_KNEE)

    private fun expandRange(y: Float): Float =
        RANGE_KNEE * y / (1f + RANGE_KNEE / HDR_MAX - y)

    private fun srgbDecode(x: Float): Float =
        if (x <= 0.04045f) x / 12.92f else ((x + 0.055f) / 1.055f).pow(2.4f)

    private fun srgbEncode(x: Float): Float =
        if (x <= 0.0031308f) x * 12.92f else 1.055f * x.pow(1f / 2.4f) - 0.055f

    private fun transform(rows: FloatArray, color: FloatArray) {
        val (r, g, b) = color
        for (c in 0..2) {
            color[c] = rows[3 * c] * r + rows[3 * c + 1] * g + rows[3 * c + 2] * b
        }
    }
}
