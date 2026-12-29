#import "GlbSolidParts.h"
#import "GlbJson.h"

#include <filament/Material.h>
#include <filament/MaterialInstance.h>
#include <gltfio/FilamentInstance.h>
#include <math/mat3.h>

#include <cstring>
#include <map>
#include <optional>
#include <string>

using namespace filament;
using Range = GlbJson::Range;

// What gltfio leaves out of a material because of the clearcoat.
struct DroppedSettings {
    bool specularTexture = false;
    bool specularColorTexture = false;
    std::optional<float> ior;
};

@implementation GlbSolidParts {
    std::map<std::string, DroppedSettings> _droppedByMaterial;
}

- (instancetype)initWithGlb:(NSData *)glb {
    self = [super init];
    if (self) {
        const GlbJson json(glb);
        std::map<size_t, std::string> insertions;

        const Range materials = json.rootMember("materials");
        for (const Range &material : materials.empty() ? std::vector<Range>() : json.children(materials)) {
            const Range alphaMode = json.member(material, "alphaMode");
            if (!alphaMode.empty() && json.string(alphaMode) != "OPAQUE") continue;

            const Range extensions = json.member(material, "extensions");
            const Range specular = json.member(extensions, "KHR_materials_specular");
            if (specular.empty()) continue;
            if (!json.member(extensions, "KHR_materials_transmission").empty()) continue;
            if (!json.member(extensions, "KHR_materials_clearcoat").empty()) continue;

            insertions[extensions.begin + 1] = "\"KHR_materials_clearcoat\":{},";

            DroppedSettings &dropped = _droppedByMaterial[json.string(json.member(material, "name"))];
            dropped.specularTexture = !json.member(specular, "specularTexture").empty();
            dropped.specularColorTexture = !json.member(specular, "specularColorTexture").empty();
            const Range ior = json.member(json.member(extensions, "KHR_materials_ior"), "ior");
            if (!ior.empty()) dropped.ior = (float)json.number(ior, 0.0);
        }
        _glb = json.inserting(insertions);
    }
    return self;
}

- (void)restoreDroppedSettingsInAsset:(gltfio::FilamentAsset *)asset {
    gltfio::FilamentInstance *instance = asset->getInstance();
    for (size_t i = 0; i < instance->getMaterialInstanceCount(); i++) {
        MaterialInstance *material = instance->getMaterialInstances()[i];
        if (strcmp(material->getMaterial()->getName(), "specular_ubershader") != 0) continue;

        const auto found = _droppedByMaterial.find(material->getName());
        if (found == _droppedByMaterial.end()) continue;
        const DroppedSettings &dropped = found->second;
        if (dropped.specularTexture) {
            material->setParameter("specularIndex", 0);
            material->setParameter("specularUvMatrix", math::mat3f());
        }
        if (dropped.specularColorTexture) {
            material->setParameter("specularColorIndex", 0);
            material->setParameter("specularColorUvMatrix", math::mat3f());
        }
        if (dropped.ior) material->setParameter("ior", *dropped.ior);
    }
}

@end
