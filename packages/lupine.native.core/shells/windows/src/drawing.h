#pragma once
#include <functional>
#include <string>
#include <unordered_map>
#include <vector>
#include "text.h"

namespace lupine {

// Pictures: for Image components (cached by source) and for canvases (by number). UI thread.
class Images {
 public:
  using Post = std::function<void(std::function<void()>)>;
  using Read = std::function<bool(const std::string& src, const std::string& headers, std::vector<uint8_t>& data, std::string& error)>;
  // read: any thread
  Images(Post post, Read read) : post_(std::move(post)), read_(std::move(read)) {}
  void load(const std::string& src, const std::string& headers, std::function<void(BitmapRef, const std::string& error)> done);
  int add(BitmapRef bitmap) {
    numbered_[next_] = std::move(bitmap);
    return next_++;
  }
  void remove(int id) { numbered_.erase(id); }
  BitmapRef get(int id) const {
    auto it = numbered_.find(id);
    return it == numbered_.end() ? nullptr : it->second;
  }

 private:
  Post post_;
  Read read_;
  std::unordered_map<std::string, BitmapRef> cache_;
  std::unordered_map<int, BitmapRef> numbered_;
  size_t cached_ = 0;
  int next_ = 1;
};

// any thread with COM
BitmapRef decodeImage(const std::vector<uint8_t>& data, int limit = 4096); // not larger on its longer side (0: as it is)
std::vector<uint8_t> encodePng(const Bitmap& bitmap);
// red, green, blue, alpha; not premultiplied
std::vector<uint8_t> toRgba(const Bitmap& bitmap);
BitmapRef fromRgba(const std::vector<uint8_t>& pixels, int width, int height, bool opaque = false);

// the commands of src/canvas.ts
void drawCommands(Painter& painter, const float* data, size_t n, const std::string& texts, const Images& images);

} // namespace lupine
