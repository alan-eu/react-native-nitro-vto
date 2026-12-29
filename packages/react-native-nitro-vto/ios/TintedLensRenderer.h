#import <Foundation/Foundation.h>
#import "GlbTintedLenses.h"

#include <filament/Engine.h>
#include <gltfio/FilamentAsset.h>
#include <gltfio/TextureProvider.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * Draws tinted lenses over whatever is behind them (ADR 0024).
 *
 * gltfio's lens tints a copy of the screen taken before any translucent part is
 * drawn. The temples are missing from it, so they end up either hidden by the
 * lens or drawn over it without its tint. Here a lens is two draws that come
 * after every other part: one multiplies the screen by the tint, the other adds
 * the reflections.
 */
@interface TintedLensRenderer : NSObject

- (instancetype)initWithEngine:(filament::Engine *)engine
               textureProvider:(filament::gltfio::TextureProvider *)textureProvider
                  tintMaterial:(NSData *)tintMaterial
            reflectionMaterial:(NSData *)reflectionMaterial;

/// Takes over the tinted lenses of `asset`, created from the glb of `lenses`.
- (void)attachLenses:(GlbTintedLenses *)lenses toAsset:(filament::gltfio::FilamentAsset *)asset;

/// Releases what the last attached asset used. Call after destroying the asset.
- (void)detach;

- (void)destroy;

@end

NS_ASSUME_NONNULL_END
