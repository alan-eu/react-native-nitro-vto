#import <Foundation/Foundation.h>
#import <ARKit/ARKit.h>

@class CameraTextureRenderer;
@class EnvironmentLightingRenderer;

namespace filament {
    class Engine;
    class Scene;
}

NS_ASSUME_NONNULL_BEGIN

/**
 * Renderer for glasses model with face tracking transform.
 * Handles GLTF loading and world-space positioning based on ARKit face mesh.
 */
@interface GlassesRenderer : NSObject

/// Callback for when model loading completes
@property (nonatomic, copy, nullable) void (^onModelLoaded)(NSString *url);

/// Callback fired the first time the newly loaded model's transform is driven
/// by a tracked face (i.e. the first frame the glasses actually become visible).
/// Re-armed on every successful load (initial load + switchModelWithUrl:). In
/// preview mode there is no face, so it fires on the first rendered frame.
@property (nonatomic, copy, nullable) void (^onGlassesDisplayed)(NSString *url);

/// Setup the glasses renderer with Filament engine and scene. The other
/// renderers provide what is seen through translucent parts.
- (void)setupWithEngine:(filament::Engine *)engine
                  scene:(filament::Scene *)scene
                 camera:(CameraTextureRenderer *)camera
            environment:(EnvironmentLightingRenderer *)environment
               modelUrl:(NSString *)modelUrl;

/// Update glasses transform based on detected face
- (void)updateTransformWithFace:(ARFaceAnchor *)face frame:(ARFrame *)frame;

/// Articulate the temples (swing left/right hinge nodes) so the temple tips
/// land at ±earHalfWidth (face-local meters). No-op if the loaded glb does
/// not expose the expected hinge node names (HingeL_temple / HingeR_temple).
- (void)updateTempleArticulationWithEarHalfWidth:(float)earHalfWidth;

/// Hide glasses by moving off-screen
- (void)hide;

/// Preview mode: park the loaded glasses at the world origin, where the orbit
/// camera frames them. No-op until the model has loaded.
- (void)setPreviewTransform;

/// Bounding sphere of the loaded model, for framing the preview camera.
/// `center` must point at 3 floats. Returns NO when no model is loaded.
- (BOOL)getModelBoundingSphere:(float *)center radius:(float *)radius;

/// Switch to a different glasses model
- (void)switchModelWithUrl:(NSString *)modelUrl;

/// Set forward offset for glasses positioning (in meters)
- (void)setForwardOffset:(float)offset;

/// Cleanup and destroy resources
- (void)destroy;

@end

NS_ASSUME_NONNULL_END
