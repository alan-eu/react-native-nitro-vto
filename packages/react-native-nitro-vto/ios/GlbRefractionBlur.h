#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * Narrows the blur of what is seen through translucent parts (ADR 0025).
 *
 * Filament blurs by roughness alone, as if everything behind a part were far
 * away, but skin is right behind the frame. It also blurs less as the index of
 * refraction nears 1, so this lowers the index. That would dim reflections too,
 * and a brighter specular color makes up for it exactly.
 */
@interface GlbRefractionBlur : NSObject

/// Returns `glb` itself when there is nothing to change or it can't be parsed.
+ (NSData *)matchSkinDistance:(NSData *)glb;

@end

NS_ASSUME_NONNULL_END
