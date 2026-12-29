#import "GlbRefractionBlur.h"
#import "GlbJson.h"

using Range = GlbJson::Range;

namespace {

// What materials use when they don't author an index of refraction.
constexpr float kDefaultIor = 1.5f;

// Gives the blur that a frame's roughness causes on skin 15 mm behind it.
// Mirrored on Android in GlbRefractionBlur.kt.
constexpr float kSkinDistanceIor = 1.15f;

// Share of the light that is reflected when looking straight at the surface.
constexpr float reflectance(float ior) {
    const float ratio = (ior - 1.0f) / (ior + 1.0f);
    return ratio * ratio;
}

constexpr float kSpecularScale = reflectance(kDefaultIor) / reflectance(kSkinDistanceIor);

// Whether the authoring tool marks the frame as milky. gltfio doesn't know that
// setting, and less blur would make these frames look even clearer.
bool isMilky(const GlbJson &json) {
    const Range extras = json.member(json.rootMember("asset"), "extras");
    const Range generations = json.member(extras, "generations");
    if (generations.empty()) return false;
    for (const Range &generation : json.children(generations)) {
        const Range info = json.member(generation, "additionalInfo");
        if (json.string(json.member(info, "diffuseTransmission")) == "true") return true;
    }
    return false;
}

std::string scaledSpecularColor(const GlbJson &json, Range authored) {
    float color[3] = {1.0f, 1.0f, 1.0f};
    json.numbers(authored, color, 3);
    return [NSString stringWithFormat:@"[%.9g,%.9g,%.9g]", color[0] * kSpecularScale,
                                      color[1] * kSpecularScale, color[2] * kSpecularScale].UTF8String;
}

}  // namespace

@implementation GlbRefractionBlur

+ (NSData *)matchSkinDistance:(NSData *)glb {
    const GlbJson json(glb);
    const Range materials = json.rootMember("materials");
    if (materials.empty() || isMilky(json)) return glb;

    std::map<size_t, std::string> insertions;
    for (const Range &material : json.children(materials)) {
        const Range extensions = json.member(material, "extensions");
        if (json.member(extensions, "KHR_materials_transmission").empty()) continue;
        if (!json.member(extensions, "KHR_materials_ior").empty()) continue;

        std::string added = [NSString stringWithFormat:@"\"KHR_materials_ior\":{\"ior\":%g},",
                                                       kSkinDistanceIor].UTF8String;
        const Range specular = json.member(extensions, "KHR_materials_specular");
        const Range color = json.member(specular, "specularColorFactor");
        const std::string scaled = scaledSpecularColor(json, color);
        if (specular.empty()) {
            added += "\"KHR_materials_specular\":{\"specularColorFactor\":" + scaled + "},";
        } else if (color.empty()) {
            const std::string separator = json.children(specular).empty() ? "" : ",";
            insertions[specular.begin + 1] = "\"specularColorFactor\":" + scaled + separator;
        } else {
            // Leaves the authored value under a name that gltfio ignores.
            insertions[color.begin] = scaled + ",\"authoredSpecularColorFactor\":";
        }
        insertions[extensions.begin + 1] = added;
    }
    return json.inserting(insertions);
}

@end
