// Sound on HarmonyOS: miniaudio has no backend for it, so this is one (its custom backend) on OHAudio. 16-bit samples:
// float ones come with API 17, and miniaudio converts.
#if defined(__OHOS__)
#include <ohaudio/native_audiocapturer.h>
#include <ohaudio/native_audiorenderer.h>
#include <ohaudio/native_audiostreambuilder.h>

#include <hilog/log.h>

#include <atomic>
#include <cstring>
#include <memory>
#include <mutex>
#include <unordered_map>

#include "miniaudio.h"

namespace {

struct Stream {
  OH_AudioRenderer* renderer = nullptr;
  OH_AudioCapturer* capturer = nullptr;
  ma_uint32 playChannels = 2, captureChannels = 1;
  // between start and stop: only then the system's callbacks go to miniaudio (a stop may wait for a callback)
  std::atomic<bool> running{false};
};

// miniaudio's devices have no room for a backend's own things
std::mutex mutex;
std::unordered_map<ma_device*, std::shared_ptr<Stream>> streams;

std::shared_ptr<Stream> streamOf(ma_device* device) {
  std::lock_guard<std::mutex> lock(mutex);
  auto it = streams.find(device);
  return it == streams.end() ? nullptr : it->second;
}

void note(const char* what, int result) {
#if LUPINE_TESTING
  OH_LOG_Print(LOG_APP, LOG_WARN, 0x4c50, "lupine", "lupine: audio %{public}s %{public}d", what, result);
#endif
}

OH_AudioData_Callback_Result write(OH_AudioRenderer*, void* user, void* data, int32_t size) {
  auto* device = static_cast<ma_device*>(user);
  auto s = streamOf(device);
  std::memset(data, 0, static_cast<size_t>(size));
  if (s && s->running) ma_device_handle_backend_data_callback(device, data, nullptr, static_cast<ma_uint32>(size) / (s->playChannels * 2));
  return AUDIO_DATA_CALLBACK_RESULT_VALID;
}

int32_t read(OH_AudioCapturer*, void* user, void* data, int32_t size) {
  auto* device = static_cast<ma_device*>(user);
  auto s = streamOf(device);
  if (s && s->running) ma_device_handle_backend_data_callback(device, nullptr, data, static_cast<ma_uint32>(size) / (s->captureChannels * 2));
  return 0;
}
int32_t captureEvent(OH_AudioCapturer*, void*, OH_AudioStream_Event) { return 0; }
int32_t captureInterrupt(OH_AudioCapturer*, void*, OH_AudioInterrupt_ForceType, OH_AudioInterrupt_Hint) { return 0; }
int32_t captureError(OH_AudioCapturer*, void*, OH_AudioStream_Result) { return 0; }

ma_result failed(OH_AudioStream_Result r) { return r == AUDIOSTREAM_SUCCESS ? MA_SUCCESS : r == AUDIOSTREAM_ERROR_INVALID_PARAM ? MA_INVALID_ARGS : MA_FAILED_TO_OPEN_BACKEND_DEVICE; }

ma_result contextUninit(ma_context*) { return MA_SUCCESS; }

void describe(ma_device_type type, ma_device_info* info) {
  std::memset(info, 0, sizeof *info);
  std::strcpy(info->name, type == ma_device_type_playback ? "speaker" : "microphone");
  info->isDefault = MA_TRUE;
  info->nativeDataFormatCount = 1;
  info->nativeDataFormats[0].format = ma_format_s16;
  info->nativeDataFormats[0].channels = type == ma_device_type_playback ? 2 : 1;
  info->nativeDataFormats[0].sampleRate = 48000;
}

ma_result enumerate(ma_context* context, ma_enum_devices_callback_proc callback, void* user) {
  ma_device_info info;
  describe(ma_device_type_playback, &info);
  if (!callback(context, ma_device_type_playback, &info, user)) return MA_SUCCESS;
  describe(ma_device_type_capture, &info);
  callback(context, ma_device_type_capture, &info, user);
  return MA_SUCCESS;
}

ma_result deviceInfo(ma_context*, ma_device_type type, const ma_device_id*, ma_device_info* info) {
  describe(type, info);
  return MA_SUCCESS;
}

ma_result deviceUninit(ma_device* device) {
  std::shared_ptr<Stream> s;
  {
    std::lock_guard<std::mutex> lock(mutex);
    auto it = streams.find(device);
    if (it == streams.end()) return MA_SUCCESS;
    s = it->second;
    streams.erase(it);
  }
  s->running = false;
  if (s->renderer) OH_AudioRenderer_Release(s->renderer);
  if (s->capturer) OH_AudioCapturer_Release(s->capturer);
  return MA_SUCCESS;
}

ma_result deviceInit(ma_device* device, const ma_device_config* config, ma_device_descriptor* play, ma_device_descriptor* capture) {
  auto stream = std::make_shared<Stream>();
  Stream& s = *stream;
  const ma_device_type type = config->deviceType;
  if (type == ma_device_type_loopback) return MA_DEVICE_TYPE_NOT_SUPPORTED;
  if (type == ma_device_type_playback || type == ma_device_type_duplex) {
    const ma_uint32 rate = play->sampleRate ? play->sampleRate : 48000;
    s.playChannels = play->channels == 1 ? 1 : 2;
    OH_AudioStreamBuilder* b = nullptr;
    OH_AudioStream_Result r = OH_AudioStreamBuilder_Create(&b, AUDIOSTREAM_TYPE_RENDERER);
    if (r != AUDIOSTREAM_SUCCESS) return failed(r);
    OH_AudioStreamBuilder_SetSamplingRate(b, static_cast<int32_t>(rate));
    OH_AudioStreamBuilder_SetChannelCount(b, static_cast<int32_t>(s.playChannels));
    OH_AudioStreamBuilder_SetSampleFormat(b, AUDIOSTREAM_SAMPLE_S16LE);
    OH_AudioStreamBuilder_SetEncodingType(b, AUDIOSTREAM_ENCODING_TYPE_RAW);
    // with the sounds of other apps, as games do
    OH_AudioStreamBuilder_SetRendererInfo(b, AUDIOSTREAM_USAGE_GAME);
    OH_AudioStreamBuilder_SetRendererWriteDataCallback(b, write, device);
    r = OH_AudioStreamBuilder_GenerateRenderer(b, &s.renderer);
    OH_AudioStreamBuilder_Destroy(b);
    if (r != AUDIOSTREAM_SUCCESS) return failed(r);
    int32_t actual = static_cast<int32_t>(rate), frames = 0;
    OH_AudioRenderer_GetSamplingRate(s.renderer, &actual);
    OH_AudioRenderer_GetFrameSizeInCallback(s.renderer, &frames);
    play->format = ma_format_s16;
    play->channels = s.playChannels;
    play->sampleRate = static_cast<ma_uint32>(actual);
    ma_channel_map_init_standard(ma_standard_channel_map_default, play->channelMap, MA_MAX_CHANNELS, play->channels);
    play->periodSizeInFrames = frames > 0 ? static_cast<ma_uint32>(frames) : (play->periodSizeInFrames ? play->periodSizeInFrames : 480);
    play->periodCount = 2;
  }
  if (type == ma_device_type_capture || type == ma_device_type_duplex) {
    const ma_uint32 rate = capture->sampleRate ? capture->sampleRate : 48000;
    s.captureChannels = capture->channels == 2 ? 2 : 1;
    OH_AudioStreamBuilder* b = nullptr;
    OH_AudioStream_Result r = OH_AudioStreamBuilder_Create(&b, AUDIOSTREAM_TYPE_CAPTURER);
    if (r != AUDIOSTREAM_SUCCESS) return failed(r);
    OH_AudioStreamBuilder_SetSamplingRate(b, static_cast<int32_t>(rate));
    OH_AudioStreamBuilder_SetChannelCount(b, static_cast<int32_t>(s.captureChannels));
    OH_AudioStreamBuilder_SetSampleFormat(b, AUDIOSTREAM_SAMPLE_S16LE);
    OH_AudioStreamBuilder_SetEncodingType(b, AUDIOSTREAM_ENCODING_TYPE_RAW);
    OH_AudioStreamBuilder_SetCapturerInfo(b, AUDIOSTREAM_SOURCE_TYPE_MIC);
    OH_AudioCapturer_Callbacks callbacks = {};
    callbacks.OH_AudioCapturer_OnReadData = read;
    callbacks.OH_AudioCapturer_OnStreamEvent = captureEvent;
    callbacks.OH_AudioCapturer_OnInterruptEvent = captureInterrupt;
    callbacks.OH_AudioCapturer_OnError = captureError;
    OH_AudioStreamBuilder_SetCapturerCallback(b, callbacks, device);
    r = OH_AudioStreamBuilder_GenerateCapturer(b, &s.capturer);
    OH_AudioStreamBuilder_Destroy(b);
    if (r != AUDIOSTREAM_SUCCESS) {
      if (s.renderer) OH_AudioRenderer_Release(s.renderer);
      return failed(r);
    }
    int32_t actual = static_cast<int32_t>(rate), frames = 0;
    OH_AudioCapturer_GetSamplingRate(s.capturer, &actual);
    OH_AudioCapturer_GetFrameSizeInCallback(s.capturer, &frames);
    capture->format = ma_format_s16;
    capture->channels = s.captureChannels;
    capture->sampleRate = static_cast<ma_uint32>(actual);
    ma_channel_map_init_standard(ma_standard_channel_map_default, capture->channelMap, MA_MAX_CHANNELS, capture->channels);
    capture->periodSizeInFrames = frames > 0 ? static_cast<ma_uint32>(frames) : (capture->periodSizeInFrames ? capture->periodSizeInFrames : 480);
    capture->periodCount = 2;
  }
  std::lock_guard<std::mutex> lock(mutex);
  streams[device] = stream;
  return MA_SUCCESS;
}

ma_result deviceStart(ma_device* device) {
  auto s = streamOf(device);
  if (!s) return MA_INVALID_OPERATION;
  s->running = true;
  if (s->capturer) {
    const int r = OH_AudioCapturer_Start(s->capturer);
    note("capture start", r);
    if (r != AUDIOSTREAM_SUCCESS) return s->running = false, MA_FAILED_TO_START_BACKEND_DEVICE;
  }
  if (s->renderer) {
    const int r = OH_AudioRenderer_Start(s->renderer);
    note("start", r);
    if (r != AUDIOSTREAM_SUCCESS) return s->running = false, MA_FAILED_TO_START_BACKEND_DEVICE;
  }
  return MA_SUCCESS;
}

ma_result deviceStop(ma_device* device) {
  auto s = streamOf(device);
  if (!s) return MA_SUCCESS;
  s->running = false;
  note("stopping", 0);
  if (s->renderer) note("stop", OH_AudioRenderer_Stop(s->renderer));
  if (s->capturer) note("capture stop", OH_AudioCapturer_Stop(s->capturer));
  return MA_SUCCESS;
}

} // namespace

ma_result lupineOhosAudio(ma_context*, const ma_context_config*, ma_backend_callbacks* callbacks) {
  callbacks->onContextInit = lupineOhosAudio;
  callbacks->onContextUninit = contextUninit;
  callbacks->onContextEnumerateDevices = enumerate;
  callbacks->onContextGetDeviceInfo = deviceInfo;
  callbacks->onDeviceInit = deviceInit;
  callbacks->onDeviceUninit = deviceUninit;
  callbacks->onDeviceStart = deviceStart;
  callbacks->onDeviceStop = deviceStop;
  // the system calls for the sound (no loop of miniaudio's own)
  callbacks->onDeviceRead = nullptr;
  callbacks->onDeviceWrite = nullptr;
  callbacks->onDeviceDataLoop = nullptr;
  return MA_SUCCESS;
}
#endif
