#import <Foundation/Foundation.h>
#import "CameraTextureRenderer.h"
#import "GlbTranslucentParts.h"
#import "ModelTextures.h"

#include <filament/Engine.h>
#include <filament/Texture.h>
#include <gltfio/FilamentAsset.h>
#include <math/mat4.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * Bends the light that goes through translucent parts (ADR 0026).
 *
 * gltfio's material shows what is straight behind each point, so a crystal rim
 * looks like a flat sheet of tinted glass. A real one is a thick bar: it bends
 * light by large angles, and picks it up from the side of the face or from the
 * room.
 */
@interface TranslucentPartRenderer : NSObject

/// `environment` is the reflection cubemap of the scene.
- (instancetype)initWithEngine:(filament::Engine *)engine
                      material:(NSData *)material
                      textures:(ModelTextures *)textures
                        camera:(CameraTextureRenderer *)camera
                   environment:(filament::Texture *)environment;

/// Takes over the translucent parts of `asset`, created from the glb of `parts`.
- (void)attachParts:(GlbTranslucentParts *)parts toAsset:(filament::gltfio::FilamentAsset *)asset;

/// Call on every frame. The head's origin is at the nose bridge, with y up and z
/// out of the face.
- (void)updateWithHeadTransform:(const filament::math::mat4f &)headTransform;

/// Releases what the last attached asset used. Call after destroying the asset.
- (void)detach;

- (void)destroy;

@end

NS_ASSUME_NONNULL_END
