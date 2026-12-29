#import "GlbTexturePruner.h"

#include <algorithm>
#include <charconv>
#include <cstring>
#include <map>
#include <string>
#include <string_view>
#include <vector>

namespace {

// glb layout: 12-byte header, then the JSON chunk's length, type and content.
constexpr size_t kJsonLengthOffset = 12;
constexpr size_t kJsonOffset = 20;

// A JSON value or key: half-open byte range, surrounding whitespace excluded.
struct Range {
    size_t begin = 0;
    size_t end = 0;
    bool empty() const { return begin >= end; }
};

std::string_view text(const char *glb, Range r) {
    return {glb + r.begin, r.end - r.begin};
}

Range trimmed(const char *glb, Range r) {
    auto isSpace = [](char c) { return c == ' ' || c == '\n' || c == '\r' || c == '\t'; };
    while (!r.empty() && isSpace(glb[r.begin])) r.begin++;
    while (!r.empty() && isSpace(glb[r.end - 1])) r.end--;
    return r;
}

// Direct children of a JSON object or array. Object children alternate key, value.
std::vector<Range> children(const char *glb, Range container) {
    std::vector<Range> result;
    size_t start = container.begin + 1;
    int depth = 0;
    bool inString = false;
    for (size_t i = start; i < container.end; i++) {
        const char c = glb[i];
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
            const Range child = trimmed(glb, {start, i});
            if (!child.empty()) result.push_back(child);
            if (closes) break;
            start = i + 1;
        }
    }
    return result;
}

// Value of `key` among the children of a JSON object, empty when absent.
Range member(const char *glb, const std::vector<Range> &items, std::string_view key) {
    for (size_t i = 0; i + 1 < items.size(); i += 2) {
        if (text(glb, items[i]) == key) return items[i + 1];
    }
    return {};
}

// Every "index" value below `value`. Within materials, only texture references
// have one.
void collectTextureIndices(const char *glb, Range value, std::vector<Range> &out) {
    const char type = glb[value.begin];
    if (type != '{' && type != '[') return;

    const std::vector<Range> items = children(glb, value);
    for (size_t i = 0; i < items.size(); i++) {
        const bool isKey = type == '{' && i % 2 == 0;
        if (isKey) continue;
        if (type == '{' && text(glb, items[i - 1]) == "\"index\"") {
            out.push_back(items[i]);
        } else {
            collectTextureIndices(glb, items[i], out);
        }
    }
}

// Replaces the content of `target`, which is at least as long as `content`.
void overwrite(char *glb, Range target, std::string_view content) {
    std::memmove(glb + target.begin, content.data(), content.size());
    std::fill(glb + target.begin + content.size(), glb + target.end, ' ');
}

}  // namespace

@implementation GlbTexturePruner

+ (NSData *)pruneUnusedTextures:(NSData *)glb {
    const char *source = (const char *)glb.bytes;
    if (glb.length < kJsonOffset || std::memcmp(source, "glTF", 4) != 0) return glb;

    uint32_t jsonLength = 0;
    std::memcpy(&jsonLength, source + kJsonLengthOffset, sizeof(jsonLength));
    if (jsonLength > glb.length - kJsonOffset) return glb;

    const Range root = trimmed(source, {kJsonOffset, kJsonOffset + jsonLength});
    if (root.empty()) return glb;
    const std::vector<Range> members = children(source, root);
    const Range textures = member(source, members, "\"textures\"");
    const Range materials = member(source, members, "\"materials\"");
    if (textures.empty() || materials.empty()) return glb;

    const std::vector<Range> entries = children(source, textures);
    std::vector<Range> references;
    collectTextureIndices(source, materials, references);

    // Old index -> new index, in ascending order.
    std::map<size_t, size_t> kept;
    std::vector<size_t> referenced;
    for (const Range &reference : references) {
        size_t index = 0;
        const auto parsed = std::from_chars(source + reference.begin, source + reference.end, index);
        if (parsed.ptr != source + reference.end || index >= entries.size()) return glb;
        referenced.push_back(index);
        kept[index] = 0;
    }
    if (kept.empty() || kept.size() == entries.size()) return glb;

    // Patch in place and pad with spaces: a new index is never longer than the
    // old one, and no other offset in the file moves.
    std::string array = "[";
    size_t next = 0;
    for (auto &[oldIndex, newIndex] : kept) {
        newIndex = next++;
        if (newIndex > 0) array += ',';
        array += text(source, entries[oldIndex]);
    }
    array += ']';

    NSMutableData *pruned = [glb mutableCopy];
    char *bytes = (char *)pruned.mutableBytes;
    overwrite(bytes, textures, array);
    for (size_t i = 0; i < references.size(); i++) {
        overwrite(bytes, references[i], std::to_string(kept[referenced[i]]));
    }
    return pruned;
}

@end
