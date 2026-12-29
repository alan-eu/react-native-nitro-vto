#import <Foundation/Foundation.h>

namespace filament {
    class ColorGrading;
    class Engine;
}

NS_ASSUME_NONNULL_BEGIN

/**
 * The view's tone curve: Khronos PBR Neutral without its shadow toe (ADR 0023).
 *
 * Colors come out unchanged up to kCompressionStart, so the camera feed and dark
 * frames keep their shadows. Brighter highlights roll off instead of clipping.
 *
 * Mirrored on Android in NeutralColorGrading.kt, keep the two in sync.
 */
@interface NeutralColorGrading : NSObject

+ (filament::ColorGrading *)buildWithEngine:(filament::Engine *)engine;

@end

NS_ASSUME_NONNULL_END
