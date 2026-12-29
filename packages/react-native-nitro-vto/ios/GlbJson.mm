#import "GlbJson.h"

#include <algorithm>
#include <charconv>
#include <cstdlib>
#include <cstring>

namespace {

// glb layout: 12-byte header (magic, version, total length), then the JSON
// chunk's length, type and content, then the binary chunk's.
constexpr size_t kTotalLengthOffset = 8;
constexpr size_t kJsonLengthOffset = 12;
constexpr size_t kJsonOffset = 20;
constexpr size_t kChunkHeaderSize = 8;

uint32_t readUint32(const char *bytes) {
    uint32_t value = 0;
    std::memcpy(&value, bytes, sizeof(value));
    return value;
}

GlbJson::Range trimmed(const char *bytes, GlbJson::Range r) {
    auto isSpace = [](char c) { return c == ' ' || c == '\n' || c == '\r' || c == '\t'; };
    while (!r.empty() && isSpace(bytes[r.begin])) r.begin++;
    while (!r.empty() && isSpace(bytes[r.end - 1])) r.end--;
    return r;
}

}  // namespace

GlbJson::GlbJson(NSData *glb) : _glb(glb), _bytes((const char *)glb.bytes) {
    if (glb.length < kJsonOffset || std::memcmp(_bytes, "glTF", 4) != 0) return;
    const size_t length = readUint32(_bytes + kJsonLengthOffset);
    if (length > glb.length - kJsonOffset) return;

    _jsonLength = length;
    const Range root = trimmed(_bytes, {kJsonOffset, kJsonOffset + length});
    if (!root.empty()) _rootItems = children(root);
}

std::string_view GlbJson::text(Range range) const {
    return range.empty() ? std::string_view()
                         : std::string_view(_bytes + range.begin, range.end - range.begin);
}

std::vector<GlbJson::Range> GlbJson::children(Range container) const {
    std::vector<Range> result;
    size_t start = container.begin + 1;
    int depth = 0;
    bool inString = false;
    for (size_t i = start; i < container.end; i++) {
        const char c = _bytes[i];
        if (inString) {
            if (c == '\\') i++;
            else if (c == '"') inString = false;
            continue;
        }
        const bool opens = c == '{' || c == '[';
        const bool closes = c == '}' || c == ']';
        if (c == '"') {
            inString = true;
        } else if (opens) {
            depth++;
        } else if (depth > 0) {
            if (closes) depth--;
        } else if (closes || c == ',' || c == ':') {
            const Range child = trimmed(_bytes, {start, i});
            if (!child.empty()) result.push_back(child);
            if (closes) break;
            start = i + 1;
        }
    }
    return result;
}

GlbJson::Range GlbJson::member(const std::vector<Range> &items, std::string_view key) const {
    for (size_t i = 0; i + 1 < items.size(); i += 2) {
        const std::string_view name = text(items[i]);
        if (name.size() == key.size() + 2 && name.substr(1, key.size()) == key) return items[i + 1];
    }
    return {};
}

GlbJson::Range GlbJson::member(Range object, std::string_view key) const {
    return object.empty() ? Range() : member(children(object), key);
}

GlbJson::Range GlbJson::rootMember(std::string_view key) const {
    return member(_rootItems, key);
}

GlbJson::Range GlbJson::rootEntry(std::string_view key, Range index) const {
    const Range array = rootMember(key);
    if (array.empty() || index.empty()) return {};
    size_t position = 0;
    const std::string_view digits = text(index);
    const char *end = digits.data() + digits.size();
    if (std::from_chars(digits.data(), end, position).ptr != end) return {};
    const std::vector<Range> entries = children(array);
    return position < entries.size() ? entries[position] : Range();
}

double GlbJson::number(Range range, double fallback) const {
    return range.empty() ? fallback : std::strtod(std::string(text(range)).c_str(), nullptr);
}

void GlbJson::numbers(Range array, float *out, size_t count) const {
    if (array.empty()) return;
    const std::vector<Range> items = children(array);
    for (size_t i = 0; i < std::min(count, items.size()); i++) {
        out[i] = (float)number(items[i], out[i]);
    }
}

std::string GlbJson::string(Range range) const {
    const std::string_view quoted = text(range);
    return quoted.size() < 2 ? std::string() : std::string(quoted.substr(1, quoted.size() - 2));
}

NSData *GlbJson::textureImage(Range index) const {
    const Range image = rootEntry("images", member(rootEntry("textures", index), "source"));

    const std::string_view uri = text(member(image, "uri"));
    const size_t comma = uri.find(',');
    if (uri.substr(0, 6) == "\"data:" && comma != std::string_view::npos) {
        const std::string_view base64 = uri.substr(comma + 1, uri.size() - comma - 2);
        NSData *encoded = [NSData dataWithBytesNoCopy:(void *)base64.data()
                                               length:base64.size()
                                         freeWhenDone:NO];
        return [[NSData alloc] initWithBase64EncodedData:encoded options:0];
    }

    const Range view = rootEntry("bufferViews", member(image, "bufferView"));
    const size_t offset = kJsonOffset + _jsonLength + kChunkHeaderSize
            + (size_t)number(member(view, "byteOffset"), 0);
    const size_t length = (size_t)number(member(view, "byteLength"), 0);
    if (length == 0 || offset > _glb.length || length > _glb.length - offset) return nil;
    return [_glb subdataWithRange:NSMakeRange(offset, length)];
}

NSData *GlbJson::inserting(const std::map<size_t, std::string> &insertions) const {
    if (insertions.empty()) return _glb;

    NSMutableData *result = [NSMutableData dataWithCapacity:_glb.length + 4096];
    size_t copied = 0;
    size_t inserted = 0;
    for (const auto &[offset, addition] : insertions) {
        [result appendBytes:_bytes + copied length:offset - copied];
        [result appendBytes:addition.data() length:addition.size()];
        copied = offset;
        inserted += addition.size();
    }
    // Chunks are 4-byte aligned; JSON is padded with spaces.
    const size_t jsonEnd = kJsonOffset + _jsonLength;
    const std::string padding((4 - inserted % 4) % 4, ' ');
    [result appendBytes:_bytes + copied length:jsonEnd - copied];
    [result appendBytes:padding.data() length:padding.size()];
    [result appendBytes:_bytes + jsonEnd length:_glb.length - jsonEnd];

    const uint32_t jsonLength = (uint32_t)(_jsonLength + inserted + padding.size());
    const uint32_t totalLength = (uint32_t)result.length;
    [result replaceBytesInRange:NSMakeRange(kJsonLengthOffset, 4) withBytes:&jsonLength];
    [result replaceBytesInRange:NSMakeRange(kTotalLengthOffset, 4) withBytes:&totalLength];
    return result;
}
