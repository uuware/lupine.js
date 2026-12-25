#include "video.h"

#include <ace/xcomponent/native_interface_xcomponent.h>
#include <multimedia/player_framework/avplayer.h>
#include <multimedia/player_framework/avmedia_source.h>
#include <multimedia/player_framework/avplayer_base.h>
#include <multimedia/player_framework/native_avformat.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <dlfcn.h>
#include <fcntl.h>
#include <map>
#include <sys/stat.h>
#include <unistd.h>

namespace lupine {

namespace {

// the players that are alive, by key: what comes late from the player's threads finds nothing after the view has gone
std::map<int, VideoPlayer*>& players() {
  static std::map<int, VideoPlayer*> all;
  return all;
}
std::map<OH_NativeXComponent*, int>& surfaces() {
  static std::map<OH_NativeXComponent*, int> all;
  return all;
}
int nextKey = 1;
// the post of the host, for the player's threads (there is one host)
VideoPlayer::Post postAny;

void later(int key, std::function<void(VideoPlayer&)> task) {
  if (!postAny) return;
  postAny([key, task] {
    auto it = players().find(key);
    if (it != players().end()) task(*it->second);
  });
}

int keyOf(void* userData) { return static_cast<int>(reinterpret_cast<intptr_t>(userData)); }

void infoCallback(OH_AVPlayer*, AVPlayerOnInfoType type, OH_AVFormat* body, void* userData) {
  const int key = keyOf(userData);
  int32_t value = 0, value2 = 0;
  switch (type) {
    case AV_INFO_TYPE_STATE_CHANGE:
      OH_AVFormat_GetIntValue(body, OH_PLAYER_STATE, &value);
      later(key, [value](VideoPlayer& p) { p.onState(value); });
      return;
    case AV_INFO_TYPE_RESOLUTION_CHANGE:
      OH_AVFormat_GetIntValue(body, OH_PLAYER_VIDEO_WIDTH, &value);
      OH_AVFormat_GetIntValue(body, OH_PLAYER_VIDEO_HEIGHT, &value2);
      break;
    case AV_INFO_TYPE_BUFFERING_UPDATE:
      OH_AVFormat_GetIntValue(body, OH_PLAYER_BUFFERING_TYPE, &value);
      break;
    case AV_INFO_TYPE_POSITION_UPDATE:
      OH_AVFormat_GetIntValue(body, OH_PLAYER_CURRENT_POSITION, &value);
      break;
    case AV_INFO_TYPE_DURATION_UPDATE:
    case AV_INFO_TYPE_SEEKDONE:
    case AV_INFO_TYPE_EOS:
      break;
    default:
      return;
  }
  later(key, [type, value, value2](VideoPlayer& p) { p.onInfo(type, value, value2); });
}

void errorCallback(OH_AVPlayer*, int32_t code, const char* message, void* userData) {
  std::string text = message ? message : "";
  later(keyOf(userData), [code, text](VideoPlayer& p) { p.onError(code, text); });
}

void onSurfaceCreated(OH_NativeXComponent* component, void* window) {
  // the XComponent calls on the UI thread
  auto it = surfaces().find(component);
  if (it == surfaces().end()) return;
  auto p = players().find(it->second);
  if (p != players().end()) p->second->onSurface(static_cast<NativeWindow*>(window));
}

void onSurfaceDestroyed(OH_NativeXComponent* component, void*) {
  auto it = surfaces().find(component);
  if (it == surfaces().end()) return;
  auto p = players().find(it->second);
  if (p != players().end()) p->second->onSurface(nullptr);
}

void onSurfaceChanged(OH_NativeXComponent*, void*) {}
void onTouch(OH_NativeXComponent*, void*) {}

OH_NativeXComponent_Callback callbacks = {onSurfaceCreated, onSurfaceChanged, onSurfaceDestroyed, onTouch};

long long nowMs() {
  return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();
}

std::string seconds(int ms) {
  char text[32];
  std::snprintf(text, sizeof text, "%.3f", ms / 1000.0);
  return text;
}

} // namespace

VideoPlayer::VideoPlayer(ArkUI_NativeNodeAPI_1* api, ArkUI_NodeHandle box, NativeResourceManager* resources, Post post, Emit emit)
    : api_(api), box_(box), resources_(resources), post_(std::move(post)), emit_(std::move(emit)), key_(nextKey++) {
  if (!postAny) postAny = post_;
  players()[key_] = this;
  ArkUI_NumberValue clip[] = {{.i32 = 1}};
  ArkUI_AttributeItem clipItem = {clip, 1};
  api_->setAttribute(box_, NODE_CLIP, &clipItem);
  surface_ = api_->createNode(ARKUI_NODE_XCOMPONENT);
  const std::string name = "lupine-video-" + std::to_string(key_);
  ArkUI_AttributeItem id = {nullptr, 0, name.c_str()};
  api_->setAttribute(surface_, NODE_XCOMPONENT_ID, &id);
  ArkUI_NumberValue type[] = {{.i32 = ARKUI_XCOMPONENT_TYPE_SURFACE}};
  ArkUI_AttributeItem typeItem = {type, 1};
  api_->setAttribute(surface_, NODE_XCOMPONENT_TYPE, &typeItem);
  ArkUI_NumberValue through[] = {{.i32 = ARKUI_HIT_TEST_MODE_TRANSPARENT}};
  ArkUI_AttributeItem throughItem = {through, 1};
  api_->setAttribute(surface_, NODE_HIT_TEST_BEHAVIOR, &throughItem);
  component_ = OH_NativeXComponent_GetNativeXComponent(surface_);
  if (component_) {
    surfaces()[component_] = key_;
    OH_NativeXComponent_RegisterCallback(component_, &callbacks);
  }
  api_->addChild(box_, surface_);
}

VideoPlayer::~VideoPlayer() {
  close();
  players().erase(key_);
  if (component_) surfaces().erase(component_);
  api_->removeChild(box_, surface_);
  api_->disposeNode(surface_);
}

// "Name: value" lines with the requests of the player: since API 23, found at run time (the app also starts on older ones)
static OH_AVErrCode withHeaders(OH_AVPlayer* player, const std::string& url, const std::string& headers) {
  using Create = OH_AVHttpHeader* (*)();
  using Add = OH_AVErrCode (*)(OH_AVHttpHeader*, const char*, const char*);
  using Source = OH_AVMediaSource* (*)(const char*, OH_AVHttpHeader*);
  using Set = OH_AVErrCode (*)(OH_AVPlayer*, OH_AVMediaSource*);
  using EndHeader = OH_AVErrCode (*)(OH_AVHttpHeader*);
  using EndSource = OH_AVErrCode (*)(OH_AVMediaSource*);
  static void* sources = dlopen("libavmedia_source.so", RTLD_NOW);
  static void* players = dlopen("libavplayer.so", RTLD_NOW);
  static const auto create = sources ? reinterpret_cast<Create>(dlsym(sources, "OH_AVHttpHeader_Create")) : nullptr;
  static const auto add = sources ? reinterpret_cast<Add>(dlsym(sources, "OH_AVHttpHeader_AddRecord")) : nullptr;
  static const auto source = sources ? reinterpret_cast<Source>(dlsym(sources, "OH_AVMediaSource_CreateWithUrl")) : nullptr;
  static const auto endHeader = sources ? reinterpret_cast<EndHeader>(dlsym(sources, "OH_AVHttpHeader_Destroy")) : nullptr;
  static const auto endSource = sources ? reinterpret_cast<EndSource>(dlsym(sources, "OH_AVMediaSource_Destroy")) : nullptr;
  static const auto set = players ? reinterpret_cast<Set>(dlsym(players, "OH_AVPlayer_SetMediaSource")) : nullptr;
  if (!create || !add || !source || !endHeader || !endSource || !set) return AV_ERR_UNSUPPORT;
  OH_AVHttpHeader* list = create();
  if (!list) return AV_ERR_NO_MEMORY;
  for (size_t at = 0; at < headers.size();) {
    const size_t end = std::min(headers.find('\n', at), headers.size());
    const std::string line = headers.substr(at, end - at);
    const size_t colon = line.find(':');
    if (colon != std::string::npos) add(list, line.substr(0, colon).c_str(), line.substr(std::min(line.find_first_not_of(' ', colon + 1), line.size())).c_str());
    at = end + 1;
  }
  OH_AVMediaSource* from = source(url.c_str(), list);
  const OH_AVErrCode result = from ? set(player, from) : AV_ERR_INVALID_VAL;
  if (from) endSource(from);
  endHeader(list);
  return result;
}

void VideoPlayer::setSource(const std::string& src, const std::string& headers) {
  if (src == src_ && headers == headers_) return;
  src_ = src;
  headers_ = headers;
  close();
  if (!src_.empty()) open();
}

void VideoPlayer::open() {
  player_ = OH_AVPlayer_Create();
  if (!player_) return fail("can't make a player");
  void* key = reinterpret_cast<void*>(static_cast<intptr_t>(key_));
  OH_AVPlayer_SetOnInfoCallback(player_, infoCallback, key);
  OH_AVPlayer_SetOnErrorCallback(player_, errorCallback, key);
  OH_AVErrCode set = AV_ERR_OK;
  if (src_.compare(0, 7, "asset:/") == 0) {
    RawFile* file = OH_ResourceManager_OpenRawFile(resources_, src_.substr(7).c_str());
    if (!file) return fail("no such file: " + src_);
    const bool got = OH_ResourceManager_GetRawFileDescriptorData(file, &asset_);
    OH_ResourceManager_CloseRawFile(file);
    if (!got) return fail("can't open " + src_);
    set = OH_AVPlayer_SetFDSource(player_, asset_.fd, asset_.start, asset_.length);
  } else if (src_.compare(0, 7, "http://") == 0 || src_.compare(0, 8, "https://") == 0) {
    set = headers_.empty() ? OH_AVPlayer_SetURLSource(player_, src_.c_str()) : withHeaders(player_, src_, headers_);
  } else {
    const std::string path = src_.compare(0, 7, "file://") == 0 ? src_.substr(7) : src_;
    fd_ = ::open(path.c_str(), O_RDONLY);
    struct stat st = {};
    if (fd_ < 0 || fstat(fd_, &st) != 0) return fail("no such file: " + path);
    set = OH_AVPlayer_SetFDSource(player_, fd_, 0, st.st_size);
  }
  if (set != AV_ERR_OK) fail("can't open " + src_ + " (" + std::to_string(set) + ")");
}

void VideoPlayer::close() {
  if (player_) OH_AVPlayer_ReleaseSync(player_);
  player_ = nullptr;
  if (fd_ >= 0) ::close(fd_);
  fd_ = -1;
  if (asset_.fd >= 0) OH_ResourceManager_ReleaseRawFileDescriptorData(&asset_);
  asset_ = {-1, 0, 0};
  initialized_ = prepared_ = surfaceSet_ = false;
  videoWidth_ = videoHeight_ = duration_ = 0;
}

// it has a file and a surface: get it ready (it says when)
void VideoPlayer::start() {
  if (!player_ || !initialized_ || !window_ || surfaceSet_) return;
  surfaceSet_ = true;
  OH_AVPlayer_SetVideoSurface(player_, reinterpret_cast<OHNativeWindow*>(window_));
  const OH_AVErrCode prepared = OH_AVPlayer_Prepare(player_);
  if (prepared != AV_ERR_OK) fail("can't prepare the video (" + std::to_string(prepared) + ")");
}

void VideoPlayer::onSurface(NativeWindow* window) {
  window_ = window;
  start();
}

void VideoPlayer::onState(int state) {
  if (!player_) return;
  if (state == AV_INITIALIZED) {
    initialized_ = true;
    start();
  } else if (state == AV_PREPARED && !prepared_) {
    prepared_ = true;
    int32_t w = 0, h = 0, d = 0;
    OH_AVPlayer_GetVideoWidth(player_, &w);
    OH_AVPlayer_GetVideoHeight(player_, &h);
    OH_AVPlayer_GetDuration(player_, &d);
    videoWidth_ = w;
    videoHeight_ = h;
    duration_ = d > 0 ? d : 0;
    place();
    OH_AVPlayer_SetLooping(player_, loop_);
    OH_AVPlayer_SetVolume(player_, muted_ ? 0 : 1, muted_ ? 0 : 1);
    emit_("load", std::to_string(videoWidth_) + "," + std::to_string(videoHeight_) + "," + seconds(duration_));
    if (!paused_) OH_AVPlayer_Play(player_);
  } else if (state == AV_COMPLETED) {
    if (!loop_) {
      progress();
      emit_("end", "");
    }
  } else if (state == AV_ERROR) {
    // onError says why
  }
}

void VideoPlayer::onInfo(int type, int value, int value2) {
  if (!player_) return;
  if (type == AV_INFO_TYPE_RESOLUTION_CHANGE && value > 0 && value2 > 0) {
    videoWidth_ = value;
    videoHeight_ = value2;
    place();
  } else if (type == AV_INFO_TYPE_BUFFERING_UPDATE) {
    if (value == AVPLAYER_BUFFERING_START) emit_("buffering", "1");
    else if (value == AVPLAYER_BUFFERING_END) emit_("buffering", "0");
  } else if (type == AV_INFO_TYPE_POSITION_UPDATE) {
    // a few times a second is enough
    if (nowMs() - lastProgress_ >= 250) progress();
  } else if (type == AV_INFO_TYPE_DURATION_UPDATE) {
    int32_t d = 0;
    if (OH_AVPlayer_GetDuration(player_, &d) == AV_ERR_OK && d > 0) duration_ = d;
  } else if (type == AV_INFO_TYPE_SEEKDONE) {
    progress();
  }
}

void VideoPlayer::onError(int code, const std::string& message) {
  fail(message.empty() ? "the video can't be played (" + std::to_string(code) + ")" : message);
}

void VideoPlayer::fail(const std::string& message) { emit_("error", message); }

void VideoPlayer::progress() {
  if (!player_ || !prepared_) return;
  int32_t at = 0;
  OH_AVPlayer_GetCurrentTime(player_, &at);
  lastProgress_ = nowMs();
  emit_("progress", seconds(at) + "," + seconds(duration_));
}

void VideoPlayer::setPaused(bool paused) {
  if (paused == paused_) return;
  paused_ = paused;
  if (!player_ || !prepared_) return;
  if (paused_) OH_AVPlayer_Pause(player_);
  else OH_AVPlayer_Play(player_);
}

void VideoPlayer::setMuted(bool muted) {
  muted_ = muted;
  if (player_ && prepared_) OH_AVPlayer_SetVolume(player_, muted_ ? 0 : 1, muted_ ? 0 : 1);
}

void VideoPlayer::setLoop(bool loop) {
  loop_ = loop;
  if (player_ && prepared_) OH_AVPlayer_SetLooping(player_, loop_);
}

void VideoPlayer::setCover(bool cover) {
  cover_ = cover;
  place();
}

void VideoPlayer::setSize(float width, float height) {
  width_ = width;
  height_ = height;
  place();
}

void VideoPlayer::seek(double seconds) {
  if (player_ && prepared_) OH_AVPlayer_Seek(player_, static_cast<int32_t>(seconds * 1000), AV_SEEK_CLOSEST);
}

// the picture in the box: all of it (contain) or all of the box (cover), in the middle
void VideoPlayer::place() {
  float w = width_, h = height_;
  if (videoWidth_ > 0 && videoHeight_ > 0 && width_ > 0 && height_ > 0) {
    const float sx = width_ / videoWidth_, sy = height_ / videoHeight_;
    const float s = cover_ ? std::max(sx, sy) : std::min(sx, sy);
    w = videoWidth_ * s;
    h = videoHeight_ * s;
  }
  ArkUI_NumberValue size[] = {{.f32 = w}};
  ArkUI_AttributeItem sizeItem = {size, 1};
  api_->setAttribute(surface_, NODE_WIDTH, &sizeItem);
  size[0].f32 = h;
  api_->setAttribute(surface_, NODE_HEIGHT, &sizeItem);
  ArkUI_NumberValue at[] = {{.f32 = (width_ - w) / 2}, {.f32 = (height_ - h) / 2}};
  ArkUI_AttributeItem atItem = {at, 2};
  api_->setAttribute(surface_, NODE_POSITION, &atItem);
}

} // namespace lupine
