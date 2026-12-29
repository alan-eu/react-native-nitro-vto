#import <Foundation/Foundation.h>

#include <map>
#include <string>
#include <string_view>
#include <vector>

/**
 * Reads the JSON chunk of a glb, and locates its values so they can be edited as
 * text. A JSON library would escape the slashes of data URIs when writing them
 * back, which gltfio can't read.
 */
class GlbJson {
public:
    /// Byte range of a JSON value or key in the glb, surrounding whitespace excluded.
    struct Range {
        size_t begin = 0;
        size_t end = 0;
        bool empty() const { return begin >= end; }
    };

    explicit GlbJson(NSData *glb);

    NSData *glb() const { return _glb; }

    std::string_view text(Range range) const;

    /// Direct children of an object or array. Object children alternate key, value.
    std::vector<Range> children(Range container) const;

    /// Value of `key` in an object, empty when absent.
    Range member(Range object, std::string_view key) const;

    /// Value of `key` in the root object, empty when absent or when this isn't a glb.
    Range rootMember(std::string_view key) const;

    /// Entry of a root array such as "materials" that the JSON number `index`
    /// refers to, empty when there is none.
    Range rootEntry(std::string_view key, Range index) const;

    /// `range` as a number, or `fallback` when it is empty.
    double number(Range range, double fallback) const;

    /// Writes the numbers of an array over the first components of `out`.
    void numbers(Range array, float *out, size_t count) const;

    /// `range` as a string without its quotes, empty when `range` is empty.
    std::string string(Range range) const;

    /// Bytes of the image of the texture that the JSON number `index` refers to,
    /// nil when there is none in the glb.
    NSData *textureImage(Range index) const;

    /// A copy of the glb with text inserted in its JSON, by offset in this glb.
    NSData *inserting(const std::map<size_t, std::string> &insertions) const;

private:
    Range member(const std::vector<Range> &items, std::string_view key) const;

    NSData *_glb;
    const char *_bytes;
    size_t _jsonLength = 0;
    std::vector<Range> _rootItems;
};
