#import "TintedLensRenderer.h"

#include <filament/Material.h>
#include <filament/MaterialInstance.h>
#include <filament/RenderableManager.h>
#include <filament/Texture.h>
#include <filament/TextureSampler.h>

using namespace filament;
using namespace filament::gltfio;

@implementation TintedLensRenderer {
    Engine *_engine;
    TextureProvider *_textureProvider;
    Material *_tintMaterial;
    Material *_reflectionMaterial;
    Texture *_white;

    std::vector<MaterialInstance *> _instances;
    std::vector<Texture *> _textures;
}

- (instancetype)initWithEngine:(Engine *)engine
               textureProvider:(TextureProvider *)textureProvider
                  tintMaterial:(NSData *)tintMaterial
            reflectionMaterial:(NSData *)reflectionMaterial {
    self = [super init];
    if (self) {
        _engine = engine;
        _textureProvider = textureProvider;
        _tintMaterial = Material::Builder().package(tintMaterial.bytes, tintMaterial.length).build(*engine);
        _reflectionMaterial = Material::Builder()
                .package(reflectionMaterial.bytes, reflectionMaterial.length)
                .build(*engine);

        // Stands for the maps a lens doesn't have.
        static const uint32_t kWhitePixel = 0xFFFFFFFF;
        _white = Texture::Builder().width(1).height(1).format(Texture::InternalFormat::RGBA8).build(*engine);
        _white->setImage(*engine, 0, Texture::PixelBufferDescriptor(
                &kWhitePixel, sizeof(kWhitePixel), Texture::Format::RGBA, Texture::Type::UBYTE));
    }
    return self;
}

- (void)attachLenses:(GlbTintedLenses *)lenses toAsset:(FilamentAsset *)asset {
    RenderableManager &rm = _engine->getRenderableManager();
    const TextureSampler sampler(TextureSampler::MinFilter::LINEAR_MIPMAP_LINEAR,
                                 TextureSampler::MagFilter::LINEAR,
                                 TextureSampler::WrapMode::REPEAT);

    for (const TintedLens &lens : lenses.lenses) {
        Texture *tintMap = [self textureFromImage:lens.tintImage flags:TextureProvider::TextureFlags::sRGB];
        Texture *transmissionMap = [self textureFromImage:lens.transmissionImage
                                                    flags:TextureProvider::TextureFlags::NONE];
        Texture *specularColorMap = [self textureFromImage:lens.specularColorImage
                                                     flags:TextureProvider::TextureFlags::sRGB];

        MaterialInstance *tint = _tintMaterial->createInstance();
        MaterialInstance *reflection = _reflectionMaterial->createInstance();
        for (MaterialInstance *instance : {tint, reflection}) {
            instance->setParameter("tintFactor", lens.tint);
            instance->setParameter("tintMap", tintMap, sampler);
            instance->setParameter("transmissionFactor", lens.transmission);
            instance->setParameter("transmissionMap", transmissionMap, sampler);
        }
        reflection->setParameter("roughness", lens.roughness);
        reflection->setParameter("specularFactor", lens.specularFactor);
        reflection->setParameter("specularColorFactor", lens.specularColor);
        reflection->setParameter("specularColorMap", specularColorMap, sampler);

        _instances.push_back(tint);
        _instances.push_back(reflection);

        for (const std::string &node : lens.nodes) {
            RenderableManager::Instance ri = rm.getInstance(asset->getFirstEntityByName(node.c_str()));
            rm.setMaterialInstanceAt(ri, 0, tint);
            rm.setMaterialInstanceAt(ri, 1, reflection);
            rm.setBlendOrderAt(ri, 0, 0);
            rm.setBlendOrderAt(ri, 1, 1);
        }
    }

    // Upload the images, which decode in parallel.
    _textureProvider->waitForCompletion();
    _textureProvider->updateQueue();
    while (_textureProvider->popTexture()) {}
}

// The texture is ready to bind, but its content only comes with the upload.
- (Texture *)textureFromImage:(NSData *)image flags:(TextureProvider::TextureFlags)flags {
    if (!image) return _white;
    Texture *texture = _textureProvider->pushTexture(
            (const uint8_t *)image.bytes, image.length, "image/png", flags);
    if (!texture) return _white;
    _textures.push_back(texture);
    return texture;
}

- (void)detach {
    for (MaterialInstance *instance : _instances) _engine->destroy(instance);
    for (Texture *texture : _textures) _engine->destroy(texture);
    _instances.clear();
    _textures.clear();
}

- (void)destroy {
    [self detach];
    _engine->destroy(_tintMaterial);
    _engine->destroy(_reflectionMaterial);
    _engine->destroy(_white);
}

@end
