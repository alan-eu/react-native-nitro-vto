#import <Foundation/Foundation.h>

#include <gltfio/FilamentAsset.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * Keeps solid parts out of the refraction pass, so they show through translucent
 * ones (ADR 0024).
 *
 * gltfio takes the first of its shaders that supports what a material declares.
 * For an opaque material with KHR_materials_specular that is the transmission
 * shader, which draws in the refraction pass even with nothing to transmit. An
 * empty KHR_materials_clearcoat doesn't change the look, but only the shader made
 * for specular, which draws in the opaque pass, supports both.
 */
@interface GlbSolidParts : NSObject

- (instancetype)initWithGlb:(NSData *)glb;

/// The glb to give to gltfio.
@property (nonatomic, readonly) NSData *glb;

/// gltfio ignores the specular textures and the index of refraction of materials
/// with a clearcoat. Sets them back, once `asset` is created from `glb`.
- (void)restoreDroppedSettingsInAsset:(filament::gltfio::FilamentAsset *)asset;

@end

NS_ASSUME_NONNULL_END
