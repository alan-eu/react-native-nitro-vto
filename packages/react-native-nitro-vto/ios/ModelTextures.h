#import <Foundation/Foundation.h>

#include <filament/Engine.h>
#include <filament/Texture.h>
#include <gltfio/TextureProvider.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * Textures that our own materials need from the glb of the current model. The
 * ones that gltfio loads aren't accessible.
 */
@interface ModelTextures : NSObject

- (instancetype)initWithEngine:(filament::Engine *)engine
               textureProvider:(filament::gltfio::TextureProvider *)textureProvider;

/// Stands for the maps that a material doesn't have.
@property (nonatomic, readonly) filament::Texture *white;

/// Texture for a PNG or JPEG image, `white` when there is none. It is ready to
/// bind, but its content only comes with `upload`.
- (filament::Texture *)textureFromImage:(nullable NSData *)image isColor:(BOOL)isColor;

/// Waits for the images, which decode in parallel, and uploads them.
- (void)upload;

/// Destroys the textures made since the last call. Nothing may use them anymore.
- (void)clear;

- (void)destroy;

@end

NS_ASSUME_NONNULL_END
