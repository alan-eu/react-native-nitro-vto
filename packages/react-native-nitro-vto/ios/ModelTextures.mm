#import "ModelTextures.h"

#include <vector>

using namespace filament;
using namespace filament::gltfio;

@implementation ModelTextures {
    Engine *_engine;
    TextureProvider *_textureProvider;
    std::vector<Texture *> _textures;
}

- (instancetype)initWithEngine:(Engine *)engine textureProvider:(TextureProvider *)textureProvider {
    self = [super init];
    if (self) {
        _engine = engine;
        _textureProvider = textureProvider;

        static const uint32_t kWhitePixel = 0xFFFFFFFF;
        _white = Texture::Builder().width(1).height(1).format(Texture::InternalFormat::RGBA8).build(*engine);
        _white->setImage(*engine, 0, Texture::PixelBufferDescriptor(
                &kWhitePixel, sizeof(kWhitePixel), Texture::Format::RGBA, Texture::Type::UBYTE));
    }
    return self;
}

- (Texture *)textureFromImage:(NSData *)image isColor:(BOOL)isColor {
    if (!image) return _white;
    // The provider also reads JPEG, whatever the type it is given.
    Texture *texture = _textureProvider->pushTexture(
            (const uint8_t *)image.bytes, image.length, "image/png",
            isColor ? TextureProvider::TextureFlags::sRGB : TextureProvider::TextureFlags::NONE);
    if (!texture) return _white;
    _textures.push_back(texture);
    return texture;
}

- (void)upload {
    _textureProvider->waitForCompletion();
    _textureProvider->updateQueue();
    while (_textureProvider->popTexture()) {}
}

- (void)clear {
    for (Texture *texture : _textures) _engine->destroy(texture);
    _textures.clear();
}

- (void)destroy {
    [self clear];
    _engine->destroy(_white);
}

@end
