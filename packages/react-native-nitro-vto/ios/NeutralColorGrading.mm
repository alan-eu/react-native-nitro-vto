#import "NeutralColorGrading.h"

#include <filament/ColorGrading.h>
#include <filament/Engine.h>
#include <filament/ToneMapper.h>
#include <math/mat3.h>
#include <math/scalar.h>
#include <math/vec3.h>
#include <utils/FixedCapacityVector.h>
#include <cmath>

using namespace filament;
using namespace filament::math;

// Linear value of the brightest channel above which highlights are compressed.
static const float kCompressionStart = 0.8f;

// How fast compressed highlights fade to white.
static const float kDesaturation = 0.15f;

// Entries per side of the lookup table.
static const uint8_t kLutSize = 33;

// Brightest scene value the table covers, just under the limit of Filament's own.
static const float kHdrMax = 58.0f;

// Range compression ahead of the table: values well below the knee stay nearly
// linear, so shadows get as many table entries as they would without it.
static const float kRangeKnee = 2.0f;

// Filament runs tone mappers in linear Rec.2020. Same matrices as its
// ColorSpaceUtils.h, written as columns.
static const mat3f kSrgbToRec2020{
    float3{0.6275074f, 0.0691077f, 0.0163965f},
    float3{0.3292777f, 0.9195045f, 0.0880243f},
    float3{0.0433038f, 0.0113591f, 0.8955135f},
};
static const mat3f kRec2020ToSrgb{
    float3{1.6602135f, -0.1245520f, -0.0181550f},
    float3{-0.5875643f, 1.1329461f, -0.1006048f},
    float3{-0.0728276f, -0.0083483f, 1.1188319f},
};

static float srgbDecode(float x) {
    return x <= 0.04045f ? x / 12.92f : std::pow((x + 0.055f) / 1.055f, 2.4f);
}

static float srgbEncode(float x) {
    return x <= 0.0031308f ? x * 12.92f : 1.055f * std::pow(x, 1.0f / 2.4f) - 0.055f;
}

// Maps [0, kHdrMax] to [0, 1].
static float compressRange(float x) {
    return (1.0f + kRangeKnee / kHdrMax) * x / (x + kRangeKnee);
}

static float expandRange(float y) {
    return kRangeKnee * y / (1.0f + kRangeKnee / kHdrMax - y);
}

static float3 toneMap(float3 color) {
    const float peak = max(color);
    if (peak <= kCompressionStart) return color;

    const float room = 1.0f - kCompressionStart;
    const float newPeak = 1.0f - room * room / (peak + room - kCompressionStart);
    const float whiteness = 1.0f - 1.0f / (kDesaturation * (peak - newPeak) + 1.0f);
    return mix(color * (newPeak / peak), float3{newPeak}, whiteness);
}

@implementation NeutralColorGrading

+ (ColorGrading *)buildWithEngine:(Engine *)engine {
    // A ToneMapper subclass doesn't link (Filament is built without RTTI) and
    // the Android API has no equivalent, so on both platforms the curve lives
    // in a lookup table. The table only accepts display colors in [0, 1]:
    // Filament's generic tone mapper first applies compressRange to fit
    // highlights in, and each entry undoes it.
    const GenericToneMapper rangeCompressor(1.0f, 1.0f, compressRange(1.0f), kHdrMax);

    const size_t size = kLutSize;
    utils::FixedCapacityVector<float3> lut(size * size * size);
    for (size_t i = 0; i < lut.size(); i++) {
        const size_t cell[3] = {i % size, i / size % size, i / (size * size)};
        float3 color;
        for (size_t c = 0; c < 3; c++) color[c] = srgbDecode(float(cell[c]) / float(size - 1));

        color = saturate(kSrgbToRec2020 * color);
        for (size_t c = 0; c < 3; c++) color[c] = expandRange(color[c]);

        color = saturate(kRec2020ToSrgb * toneMap(color));
        for (size_t c = 0; c < 3; c++) lut[i][c] = srgbEncode(color[c]);
    }

    return ColorGrading::Builder()
        .toneMapper(&rangeCompressor)
        .customLut(std::move(lut), kLutSize)
        .build(*engine);
}

@end
