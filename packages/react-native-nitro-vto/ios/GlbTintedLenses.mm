#import "GlbTintedLenses.h"
#import "GlbJson.h"

#include <algorithm>

using Range = GlbJson::Range;

namespace {

// Writes the numbers of a JSON array over the first components of `out`.
void readNumbers(const GlbJson &json, Range array, float *out, size_t count) {
    if (array.empty()) return;
    const std::vector<Range> items = json.children(array);
    for (size_t i = 0; i < std::min(count, items.size()); i++) {
        out[i] = (float)json.number(items[i], out[i]);
    }
}

// Image of a material's reference to a texture, nil when there is none.
NSData *readImage(const GlbJson &json, Range reference) {
    return json.textureImage(json.member(reference, "index"));
}

}  // namespace

@implementation GlbTintedLenses {
    std::vector<TintedLens> _lenses;
}

- (instancetype)initWithGlb:(NSData *)glb {
    self = [super init];
    if (self) {
        const GlbJson json(glb);
        std::map<size_t, std::string> insertions;
        // By offset of the material, which both lenses usually share.
        std::map<size_t, TintedLens> lensByMaterial;

        const Range nodes = json.rootMember("nodes");
        for (const Range &node : nodes.empty() ? std::vector<Range>() : json.children(nodes)) {
            const std::string name = json.string(json.member(node, "name"));
            if (name != "LensL_geometry" && name != "LensR_geometry") continue;

            const Range mesh = json.rootEntry("meshes", json.member(node, "mesh"));
            const Range primitives = json.member(mesh, "primitives");
            if (primitives.empty()) continue;
            const std::vector<Range> parts = json.children(primitives);
            if (parts.size() != 1) continue;

            const Range material = json.rootEntry("materials", json.member(parts[0], "material"));
            if (!lensByMaterial.count(material.begin)) {
                TintedLens lens;
                if (![self readMaterial:material ofJson:json into:lens]) continue;
                lensByMaterial[material.begin] = lens;
            }

            insertions[parts[0].end] = "," + std::string(json.text(parts[0]));
            lensByMaterial[material.begin].nodes.push_back(name);
        }
        for (const auto &[material, lens] : lensByMaterial) _lenses.push_back(lens);
        _glb = json.inserting(insertions);
    }
    return self;
}

- (const std::vector<TintedLens> &)lenses {
    return _lenses;
}

// NO when the material isn't a tinted lens.
- (BOOL)readMaterial:(Range)material ofJson:(const GlbJson &)json into:(TintedLens &)lens {
    const Range extensions = json.member(material, "extensions");
    const Range transmission = json.member(extensions, "KHR_materials_transmission");
    if (transmission.empty()) return NO;

    const Range pbr = json.member(material, "pbrMetallicRoughness");
    float baseColor[4] = {1.0f, 1.0f, 1.0f, 1.0f};
    readNumbers(json, json.member(pbr, "baseColorFactor"), baseColor, 4);
    if (baseColor[3] < 0.99f) return NO;
    lens.tint = {baseColor[0], baseColor[1], baseColor[2]};

    lens.tintImage = readImage(json, json.member(pbr, "baseColorTexture"));
    lens.transmission = (float)json.number(json.member(transmission, "transmissionFactor"), 0.0);
    lens.transmissionImage = readImage(json, json.member(transmission, "transmissionTexture"));
    lens.roughness = (float)json.number(json.member(pbr, "roughnessFactor"), 1.0);

    const Range specular = json.member(extensions, "KHR_materials_specular");
    lens.specularFactor = (float)json.number(json.member(specular, "specularFactor"), 1.0);
    readNumbers(json, json.member(specular, "specularColorFactor"), &lens.specularColor[0], 3);
    lens.specularColorImage = readImage(json, json.member(specular, "specularColorTexture"));
    return YES;
}

@end
