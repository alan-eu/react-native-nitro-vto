#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * Removes the texture entries of a glb that no material references.
 *
 * gltfio uploads every entry in order, and reuses the upload when a later entry
 * points at the same image. An unreferenced entry is uploaded as linear data, so
 * a base color sharing its image misses the sRGB decode and renders too pale.
 */
@interface GlbTexturePruner : NSObject

/// Returns `glb` itself when there is nothing to remove or it can't be parsed.
+ (NSData *)pruneUnusedTextures:(NSData *)glb;

@end

NS_ASSUME_NONNULL_END
