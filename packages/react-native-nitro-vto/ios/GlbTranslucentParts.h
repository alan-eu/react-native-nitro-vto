#import <Foundation/Foundation.h>

#include <math/vec3.h>

#include <string>
#include <vector>

/// How a model authors a translucent part. An image multiplies the value it is
/// named after.
struct TranslucentPart {
    std::vector<std::string> nodes;
    bool doubleSided = false;
    filament::math::float3 baseColor{1.0f};
    NSData *baseColorImage = nil;
    float metallic = 1.0f;
    float roughness = 1.0f;
    NSData *metallicRoughnessImage = nil;
    /// 0 when there is no normal map.
    float normalScale = 0.0f;
    NSData *normalImage = nil;
    float transmission = 0.0f;
    NSData *transmissionImage = nil;
    float specularFactor = 1.0f;
    NSData *specularImage = nil;
    filament::math::float3 specularColor{1.0f};
    NSData *specularColorImage = nil;
    float ior = 1.5f;
};

/// Finds the translucent parts of a glb: rims, temples and nose pads that let
/// light through. Lenses and parts that blend by alpha aren't.
@interface GlbTranslucentParts : NSObject

- (instancetype)initWithGlb:(NSData *)glb;

/// One per material.
- (const std::vector<TranslucentPart> &)parts;

@end
