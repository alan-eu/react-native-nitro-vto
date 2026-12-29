#import "GlbTranslucentParts.h"
#import "GlbJson.h"

using Range = GlbJson::Range;

namespace {

// Image of a material's reference to a texture, nil when there is none.
NSData *readImage(const GlbJson &json, Range reference) {
    return json.textureImage(json.member(reference, "index"));
}

}  // namespace

@implementation GlbTranslucentParts {
    std::vector<TranslucentPart> _parts;
}

- (instancetype)initWithGlb:(NSData *)glb {
    self = [super init];
    if (self) {
        const GlbJson json(glb);
        // By offset of the material, which rims and temples usually share.
        std::map<size_t, TranslucentPart> partByMaterial;

        const Range nodes = json.rootMember("nodes");
        for (const Range &node : nodes.empty() ? std::vector<Range>() : json.children(nodes)) {
            const std::string name = json.string(json.member(node, "name"));
            if (name.empty() || name == "LensL_geometry" || name == "LensR_geometry") continue;

            const Range mesh = json.rootEntry("meshes", json.member(node, "mesh"));
            const Range primitives = json.member(mesh, "primitives");
            if (primitives.empty()) continue;
            const std::vector<Range> primitive = json.children(primitives);
            if (primitive.size() != 1) continue;

            const Range material = json.rootEntry("materials", json.member(primitive[0], "material"));
            if (!partByMaterial.count(material.begin)) {
                TranslucentPart part;
                if (![self readMaterial:material ofJson:json into:part]) continue;
                partByMaterial[material.begin] = part;
            }
            partByMaterial[material.begin].nodes.push_back(name);
        }
        for (const auto &[material, part] : partByMaterial) _parts.push_back(part);
    }
    return self;
}

- (const std::vector<TranslucentPart> &)parts {
    return _parts;
}

// NO when the material isn't translucent.
- (BOOL)readMaterial:(Range)material ofJson:(const GlbJson &)json into:(TranslucentPart &)part {
    const Range extensions = json.member(material, "extensions");
    const Range transmission = json.member(extensions, "KHR_materials_transmission");
    part.transmission = (float)json.number(json.member(transmission, "transmissionFactor"), 0.0);
    if (part.transmission <= 0.0f) return NO;
    if (json.string(json.member(material, "alphaMode")) == "BLEND") return NO;
    part.transmissionImage = readImage(json, json.member(transmission, "transmissionTexture"));
    part.doubleSided = json.text(json.member(material, "doubleSided")) == "true";

    const Range pbr = json.member(material, "pbrMetallicRoughness");
    json.numbers(json.member(pbr, "baseColorFactor"), &part.baseColor[0], 3);
    part.baseColorImage = readImage(json, json.member(pbr, "baseColorTexture"));
    part.metallic = (float)json.number(json.member(pbr, "metallicFactor"), 1.0);
    part.roughness = (float)json.number(json.member(pbr, "roughnessFactor"), 1.0);
    part.metallicRoughnessImage = readImage(json, json.member(pbr, "metallicRoughnessTexture"));

    const Range normal = json.member(material, "normalTexture");
    part.normalImage = readImage(json, normal);
    if (part.normalImage) part.normalScale = (float)json.number(json.member(normal, "scale"), 1.0);

    const Range specular = json.member(extensions, "KHR_materials_specular");
    part.specularFactor = (float)json.number(json.member(specular, "specularFactor"), 1.0);
    part.specularImage = readImage(json, json.member(specular, "specularTexture"));
    json.numbers(json.member(specular, "specularColorFactor"), &part.specularColor[0], 3);
    part.specularColorImage = readImage(json, json.member(specular, "specularColorTexture"));
    part.ior = (float)json.number(json.member(json.member(extensions, "KHR_materials_ior"), "ior"), 1.5);
    return YES;
}

@end
