#import <Foundation/Foundation.h>

#include <math/vec3.h>

#include <string>
#include <vector>

/// How a model authors a tinted lens. An image multiplies the value it is named
/// after.
struct TintedLens {
    std::vector<std::string> nodes;
    filament::math::float3 tint{1.0f};
    NSData *tintImage = nil;
    float transmission = 0.0f;
    NSData *transmissionImage = nil;
    float roughness = 1.0f;
    float specularFactor = 1.0f;
    filament::math::float3 specularColor{1.0f};
    NSData *specularColorImage = nil;
};

/**
 * Finds the tinted lenses of a glb and gives each a second copy of its geometry,
 * because TintedLensRenderer draws them twice.
 *
 * Clear lenses are left alone: they blend at a low alpha, which already shows
 * what is behind them.
 */
@interface GlbTintedLenses : NSObject

- (instancetype)initWithGlb:(NSData *)glb;

/// The glb to give to gltfio.
@property (nonatomic, readonly) NSData *glb;

- (const std::vector<TintedLens> &)lenses;

@end
