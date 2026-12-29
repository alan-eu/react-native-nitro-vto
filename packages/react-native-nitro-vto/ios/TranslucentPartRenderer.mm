#import "TranslucentPartRenderer.h"
#import "LightingConstants.h"

#include <filament/Material.h>
#include <filament/MaterialInstance.h>
#include <filament/RenderableManager.h>
#include <filament/TextureSampler.h>

using namespace filament;
using namespace filament::math;
using namespace filament::gltfio;

// Draws the parts before clear lenses, which have the default priority of 4 and
// belong on top.
static constexpr uint8_t kPriority = 3;

@implementation TranslucentPartRenderer {
    Engine *_engine;
    Material *_material;
    ModelTextures *_textures;
    CameraTextureRenderer *_camera;
    Texture *_environment;

    std::vector<MaterialInstance *> _instances;
}

- (instancetype)initWithEngine:(Engine *)engine
                      material:(NSData *)material
                      textures:(ModelTextures *)textures
                        camera:(CameraTextureRenderer *)camera
                   environment:(Texture *)environment {
    self = [super init];
    if (self) {
        _engine = engine;
        _material = Material::Builder().package(material.bytes, material.length).build(*engine);
        _textures = textures;
        _camera = camera;
        _environment = environment;
    }
    return self;
}

- (void)attachParts:(GlbTranslucentParts *)parts toAsset:(FilamentAsset *)asset {
    RenderableManager &rm = _engine->getRenderableManager();

    for (const TranslucentPart &part : parts.parts) {
        MaterialInstance *instance = [self instanceForPart:part];
        MaterialInstance *templeInstance = nullptr;

        for (const std::string &node : part.nodes) {
            const bool isTemple = node.find("Temple") != std::string::npos;
            if (isTemple && !templeInstance) {
                templeInstance = MaterialInstance::duplicate(instance);
                templeInstance->setParameter("isTemple", true);
                _instances.push_back(templeInstance);
            }
            RenderableManager::Instance ri = rm.getInstance(asset->getFirstEntityByName(node.c_str()));
            rm.setMaterialInstanceAt(ri, 0, isTemple ? templeInstance : instance);
            rm.setPriority(ri, kPriority);
        }
    }
    [self updateWithHeadTransform:mat4f()];
}

- (MaterialInstance *)instanceForPart:(const TranslucentPart &)part {
    const TextureSampler mapSampler(TextureSampler::MinFilter::LINEAR_MIPMAP_LINEAR,
                                    TextureSampler::MagFilter::LINEAR,
                                    TextureSampler::WrapMode::REPEAT);
    const TextureSampler roomSampler(TextureSampler::MinFilter::LINEAR_MIPMAP_LINEAR,
                                     TextureSampler::MagFilter::LINEAR);

    MaterialInstance *instance = _material->createInstance();
    _instances.push_back(instance);

    // Same as gltfio.
    instance->setDoubleSided(part.doubleSided);
    instance->setCullingMode(part.doubleSided ? MaterialInstance::CullingMode::NONE
                                              : MaterialInstance::CullingMode::BACK);

    const auto setMap = [&](const char *name, NSData *image, BOOL isColor) {
        instance->setParameter(name, [_textures textureFromImage:image isColor:isColor], mapSampler);
    };
    instance->setParameter("baseColorFactor", part.baseColor);
    setMap("baseColorMap", part.baseColorImage, YES);
    instance->setParameter("metallicFactor", part.metallic);
    instance->setParameter("roughnessFactor", part.roughness);
    setMap("metallicRoughnessMap", part.metallicRoughnessImage, NO);
    instance->setParameter("normalScale", part.normalScale);
    setMap("normalMap", part.normalImage, NO);
    instance->setParameter("transmissionFactor", part.transmission);
    setMap("transmissionMap", part.transmissionImage, NO);
    instance->setParameter("specularFactor", part.specularFactor);
    setMap("specularMap", part.specularImage, NO);
    instance->setParameter("specularColorFactor", part.specularColor);
    setMap("specularColorMap", part.specularColorImage, YES);
    instance->setParameter("ior", part.ior);

    instance->setParameter("isTemple", false);
    instance->setParameter("room", _environment, roomSampler);
    instance->setParameter("roomLastLevel", (float)(_environment->getLevels() - 1));
    instance->setParameter("roomIntensity", kStaticIblIntensity);
    return instance;
}

- (void)updateWithHeadTransform:(const mat4f &)headTransform {
    Texture *cameraTexture = _camera.texture;
    const mat4f headFromWorld = inverse(headTransform);
    for (MaterialInstance *instance : _instances) {
        instance->setParameter("headFromWorld", headFromWorld);
        instance->setParameter("showsCamera", cameraTexture != nullptr);
        instance->setParameter("camera", cameraTexture ?: _textures.white, TextureSampler());
        instance->setParameter("cameraFromScreen", _camera.textureFromScreen);
    }
}

- (void)detach {
    for (MaterialInstance *instance : _instances) _engine->destroy(instance);
    _instances.clear();
}

- (void)destroy {
    [self detach];
    _engine->destroy(_material);
}

@end
