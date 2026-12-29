package eu.alan.vto.core

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import com.google.android.filament.Engine
import com.google.android.filament.Texture
import com.google.android.filament.android.TextureHelper

/**
 * Textures that our own materials need from the glb of the current model. The
 * ones that gltfio loads aren't accessible.
 */
class ModelTextures(private val engine: Engine) {

    companion object {
        /** Decodes an image of a glb, null when there is none. */
        fun decode(image: ByteArray?): Bitmap? {
            if (image == null) return null
            val options = BitmapFactory.Options().apply {
                inPremultiplied = false
                inScaled = false
            }
            return BitmapFactory.decodeByteArray(image, 0, image.size, options)
        }
    }

    /** Stands for the maps that a material doesn't have. */
    val white = create(
        Bitmap.createBitmap(intArrayOf(-1), 1, 1, Bitmap.Config.ARGB_8888),
        Texture.InternalFormat.RGBA8,
    )

    private val textures = mutableListOf<Texture>()

    /** Texture for an image, [white] when there is none. */
    fun fromImage(image: Bitmap?, isColor: Boolean): Texture {
        if (image == null) return white
        val format = if (isColor) Texture.InternalFormat.SRGB8_A8 else Texture.InternalFormat.RGBA8
        return create(image, format).also { textures.add(it) }
    }

    /** Destroys the textures made since the last call. Nothing may use them anymore. */
    fun clear() {
        textures.forEach { engine.destroyTexture(it) }
        textures.clear()
    }

    fun destroy() {
        clear()
        engine.destroyTexture(white)
    }

    private fun create(image: Bitmap, format: Texture.InternalFormat): Texture {
        val texture = Texture.Builder()
            .width(image.width)
            .height(image.height)
            .levels(0xff)
            .sampler(Texture.Sampler.SAMPLER_2D)
            .format(format)
            .usage(Texture.Usage.DEFAULT or Texture.Usage.GEN_MIPMAPPABLE)
            .build(engine)
        TextureHelper.setBitmap(engine, texture, 0, image)
        texture.generateMipmaps(engine)
        return texture
    }
}
