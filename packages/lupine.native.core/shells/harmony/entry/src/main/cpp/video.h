#pragma once
// <Video>: an XComponent (a surface) for the picture, OH_AVPlayer for the file. The XComponent sits in the view's node and
// gets the size of the picture for 'contain' or 'cover'; the view clips it. Everything here runs on the UI thread: what
// the player says on its threads comes over post.
#include <arkui/native_node.h>
#include <rawfile/raw_file_manager.h>

#include <functional>
#include <string>

struct OH_AVPlayer;
struct OH_NativeXComponent;
struct NativeWindow;

namespace lupine {

class VideoPlayer {
 public:
  using Post = std::function<void(std::function<void()>)>;
  // load "width,height,seconds", progress "seconds,seconds", buffering "1" / "0", end, error message
  using Emit = std::function<void(const std::string& name, const std::string& payload)>;

  VideoPlayer(ArkUI_NativeNodeAPI_1* api, ArkUI_NodeHandle box, NativeResourceManager* resources, Post post, Emit emit);
  ~VideoPlayer();

  // asset:/name, http(s)://..., file://... or a path
  void setSource(const std::string& src, const std::string& headers = {}); // headers: "Name: value" lines
  void setPaused(bool paused);
  void setMuted(bool muted);
  void setLoop(bool loop);
  void setCover(bool cover);
  void setSize(float width, float height);
  void seek(double seconds);

  // the player's threads come here through post
  void onState(int state);
  void onInfo(int type, int value, int value2);
  void onError(int code, const std::string& message);
  void onSurface(NativeWindow* window);

 private:
  void open();
  void close();
  void start();
  void place();
  void progress();
  void fail(const std::string& message);

  ArkUI_NativeNodeAPI_1* api_;
  ArkUI_NodeHandle box_, surface_ = nullptr;
  NativeResourceManager* resources_;
  Post post_;
  Emit emit_;
  int key_;
  OH_AVPlayer* player_ = nullptr;
  OH_NativeXComponent* component_ = nullptr;
  NativeWindow* window_ = nullptr;
  std::string src_, headers_;
  int fd_ = -1;      // a file it opened
  RawFileDescriptor asset_ = {-1, 0, 0};
  bool initialized_ = false, prepared_ = false, surfaceSet_ = false;
  bool paused_ = false, muted_ = false, loop_ = false, cover_ = false;
  float width_ = 0, height_ = 0;
  int videoWidth_ = 0, videoHeight_ = 0, duration_ = 0;
  long long lastProgress_ = 0;
};

} // namespace lupine
