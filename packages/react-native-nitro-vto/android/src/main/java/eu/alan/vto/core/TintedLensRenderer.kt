package eu.alan.vto.core

import android.content.Context
import android.graphics.Bitmap
import com.google.android.filament.Engine
import com.google.android.filament.Material
import com.google.android.filament.MaterialInstance
import com.google.android.filament.Texture
import com.google.android.filament.TextureSampler
import com.google.android.filament.android.TextureHelper
import com.google.android.filament.gltfio.FilamentAsset

/**
 * Draws tinted lenses over whatever is behind them (ADR 0024).
 *
 * gltfio's lens tints a copy of the screen taken before any translucent part is
 * drawn. The temples are missing from it, so they end up either hidden by the
 * lens or drawn over it without its tint. Here a lens is two draws that come
 * after every other part: one multiplies the screen by the tint, the other adds
 * the reflections.
 */
class TintedLensRenderer(context: Context, private val engine: Engine) {

    private val tintMaterial = loadMaterial(context, "materials/lens_tint.filamat")
    private val reflectionMaterial = loadMaterial(context, "materials/lens_reflection.filamat")

    // Stands for the maps a lens doesn't have.
    private val white = createTexture(
        Bitmap.createBitmap(intArrayOf(-1), 1, 1, Bitmap.Config.ARGB_8888),
        Texture.InternalFormat.RGBA8,
    )

    private val instances = mutableListOf<MaterialInstance>()
    private val textures = mutableListOf<Texture>()

    /** Takes over the tinted lenses of [asset], created from the glb of [tintedLenses]. */
    fun attach(tintedLenses: GlbTintedLenses, asset: FilamentAsset) {
        val rm = engine.renderableManager
        val sampler = TextureSampler(
            TextureSampler.MinFilter.LINEAR_MIPMAP_LINEAR,
            TextureSampler.MagFilter.LINEAR,
            TextureSampler.WrapMode.REPEAT,
        )

        for (lens in tintedLenses.lenses) {
            val tintMap = textureFromImage(lens.tintImage, Texture.InternalFormat.SRGB8_A8)
            val transmissionMap = textureFromImage(lens.transmissionImage, Texture.InternalFormat.RGBA8)
            val specularColorMap = textureFromImage(lens.specularColorImage, Texture.InternalFormat.SRGB8_A8)

            val tint = tintMaterial.createInstance()
            val reflection = reflectionMaterial.createInstance()
            for (instance in arrayOf(tint, reflection)) {
                instance.setParameter("tintFactor", lens.tint[0], lens.tint[1], lens.tint[2])
                instance.setParameter("tintMap", tintMap, sampler)
                instance.setParameter("transmissionFactor", lens.transmission)
                instance.setParameter("transmissionMap", transmissionMap, sampler)
            }
            reflection.setParameter("roughness", lens.roughness)
            reflection.setParameter("specularFactor", lens.specularFactor)
            reflection.setParameter(
                "specularColorFactor", lens.specularColor[0], lens.specularColor[1], lens.specularColor[2]
            )
            reflection.setParameter("specularColorMap", specularColorMap, sampler)

            instances.add(tint)
            instances.add(reflection)

            for (node in lens.nodes) {
                val ri = rm.getInstance(asset.getFirstEntityByName(node))
                rm.setMaterialInstanceAt(ri, 0, tint)
                rm.setMaterialInstanceAt(ri, 1, reflection)
                rm.setBlendOrderAt(ri, 0, 0)
                rm.setBlendOrderAt(ri, 1, 1)
            }
        }
    }

    /** Releases what the last attached asset used. Call after destroying the asset. */
    fun detach() {
        instances.forEach { engine.destroyMaterialInstance(it) }
        textures.forEach { engine.destroyTexture(it) }
        instances.clear()
        textures.clear()
    }

    fun destroy() {
        detach()
        engine.destroyMaterial(tintMaterial)
        engine.destroyMaterial(reflectionMaterial)
        engine.destroyTexture(white)
    }

    private fun loadMaterial(context: Context, filename: String): Material {
        val buffer = LoaderUtils.loadAsset(context, filename)
        return Material.Builder().payload(buffer, buffer.remaining()).build(engine)
    }

    private fun textureFromImage(image: Bitmap?, format: Texture.InternalFormat): Texture =
        if (image == null) white else createTexture(image, format).also { textures.add(it) }

    private fun createTexture(image: Bitmap, format: Texture.InternalFormat): Texture {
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
