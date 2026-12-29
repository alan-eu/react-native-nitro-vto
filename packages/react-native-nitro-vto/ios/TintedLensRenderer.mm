#import "TintedLensRenderer.h"

#include <filament/Material.h>
#include <filament/MaterialInstance.h>
#include <filament/RenderableManager.h>
#include <filament/TextureSampler.h>

using namespace filament;
using namespace filament::gltfio;

@implementation TintedLensRenderer {
    Engine *_engine;
    ModelTextures *_textures;
    Material *_tintMaterial;
    Material *_reflectionMaterial;

    std::vector<MaterialInstance *> _instances;
}

- (instancetype)initWithEngine:(Engine *)engine
                      textures:(ModelTextures *)textures
                  tintMaterial:(NSData *)tintMaterial
            reflectionMaterial:(NSData *)reflectionMaterial {
    self = [super init];
    if (self) {
        _engine = engine;
        _textures = textures;
        _tintMaterial = Material::Builder().package(tintMaterial.bytes, tintMaterial.length).build(*engine);
        _reflectionMaterial = Material::Builder()
                .package(reflectionMaterial.bytes, reflectionMaterial.length)
                .build(*engine);
    }
    return self;
}

- (void)attachLenses:(GlbTintedLenses *)lenses toAsset:(FilamentAsset *)asset {
    RenderableManager &rm = _engine->getRenderableManager();
    const TextureSampler sampler(TextureSampler::MinFilter::LINEAR_MIPMAP_LINEAR,
                                 TextureSampler::MagFilter::LINEAR,
                                 TextureSampler::WrapMode::REPEAT);

    for (const TintedLens &lens : lenses.lenses) {
        Texture *tintMap = [_textures textureFromImage:lens.tintImage isColor:YES];
        Texture *transmissionMap = [_textures textureFromImage:lens.transmissionImage isColor:NO];
        Texture *specularColorMap = [_textures textureFromImage:lens.specularColorImage isColor:YES];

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
}

- (void)detach {
    for (MaterialInstance *instance : _instances) _engine->destroy(instance);
    _instances.clear();
}

- (void)destroy {
    [self detach];
    _engine->destroy(_tintMaterial);
    _engine->destroy(_reflectionMaterial);
}

@end
