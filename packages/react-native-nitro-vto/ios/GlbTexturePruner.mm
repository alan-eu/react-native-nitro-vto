#import "GlbTexturePruner.h"
#import "GlbJson.h"

#include <algorithm>
#include <charconv>
#include <cstring>
#include <map>

using Range = GlbJson::Range;

namespace {

// Every "index" value below `value`. Within materials, only texture references
// have one.
void collectTextureIndices(const GlbJson &json, Range value, std::vector<Range> &out) {
    const char type = json.text(value).front();
    if (type != '{' && type != '[') return;

    const std::vector<Range> items = json.children(value);
    for (size_t i = 0; i < items.size(); i++) {
        const bool isKey = type == '{' && i % 2 == 0;
        if (isKey) continue;
        if (type == '{' && json.text(items[i - 1]) == "\"index\"") {
            out.push_back(items[i]);
        } else {
            collectTextureIndices(json, items[i], out);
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
    const GlbJson json(glb);
    const Range textures = json.rootMember("textures");
    const Range materials = json.rootMember("materials");
    if (textures.empty() || materials.empty()) return glb;

    const std::vector<Range> entries = json.children(textures);
    std::vector<Range> references;
    collectTextureIndices(json, materials, references);

    // Old index -> new index, in ascending order.
    std::map<size_t, size_t> kept;
    std::vector<size_t> referenced;
    for (const Range &reference : references) {
        size_t index = 0;
        const std::string_view text = json.text(reference);
        const char *end = text.data() + text.size();
        const auto parsed = std::from_chars(text.data(), end, index);
        if (parsed.ptr != end || index >= entries.size()) return glb;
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
        array += json.text(entries[oldIndex]);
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
