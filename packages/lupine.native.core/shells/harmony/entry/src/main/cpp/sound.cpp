#include "sound.h"

#include <multimedia/player_framework/native_avbuffer.h>
#include <multimedia/player_framework/native_avcodec_audiocodec.h>
#include <multimedia/player_framework/native_avcodec_base.h>
#include <multimedia/player_framework/native_avdemuxer.h>
#include <multimedia/player_framework/native_avformat.h>
#include <multimedia/player_framework/native_avsource.h>

#include <chrono>
#include <condition_variable>
#include <cstring>
#include <deque>
#include <fcntl.h>
#include <mutex>
#include <sys/stat.h>
#include <unistd.h>

namespace lupine {

namespace {

// what the codec says on its threads
struct Decoding {
  std::mutex mutex;
  std::condition_variable changed;
  std::deque<std::pair<uint32_t, OH_AVBuffer*>> inputs, outputs;
  int rate = 0, channels = 0;
  bool failed = false;
};

void onError(OH_AVCodec*, int32_t, void* user) {
  auto* d = static_cast<Decoding*>(user);
  std::lock_guard<std::mutex> lock(d->mutex);
  d->failed = true;
  d->changed.notify_all();
}

void onStreamChanged(OH_AVCodec*, OH_AVFormat* format, void* user) {
  auto* d = static_cast<Decoding*>(user);
  std::lock_guard<std::mutex> lock(d->mutex);
  int32_t v = 0;
  if (OH_AVFormat_GetIntValue(format, OH_MD_KEY_AUD_SAMPLE_RATE, &v) && v > 0) d->rate = v;
  if (OH_AVFormat_GetIntValue(format, OH_MD_KEY_AUD_CHANNEL_COUNT, &v) && v > 0) d->channels = v;
}

void onInput(OH_AVCodec*, uint32_t index, OH_AVBuffer* buffer, void* user) {
  auto* d = static_cast<Decoding*>(user);
  std::lock_guard<std::mutex> lock(d->mutex);
  d->inputs.emplace_back(index, buffer);
  d->changed.notify_all();
}

void onOutput(OH_AVCodec*, uint32_t index, OH_AVBuffer* buffer, void* user) {
  auto* d = static_cast<Decoding*>(user);
  std::lock_guard<std::mutex> lock(d->mutex);
  d->outputs.emplace_back(index, buffer);
  d->changed.notify_all();
}

} // namespace

bool decodeSoundFile(const std::string& file, Sound& sound) {
  const int fd = ::open(file.c_str(), O_RDONLY);
  if (fd < 0) return false;
  struct stat st = {};
  fstat(fd, &st);
  OH_AVSource* source = OH_AVSource_CreateWithFD(fd, 0, st.st_size);
  OH_AVDemuxer* demuxer = nullptr;
  OH_AVCodec* codec = nullptr;
  OH_AVFormat* format = nullptr;
  Decoding d;
  int track = -1;
  bool ok = false;
  if (source) {
    OH_AVFormat* all = OH_AVSource_GetSourceFormat(source);
    int32_t tracks = 0;
    if (all) OH_AVFormat_GetIntValue(all, OH_MD_KEY_TRACK_COUNT, &tracks);
    if (all) OH_AVFormat_Destroy(all);
    for (int i = 0; i < tracks && track < 0; i++) {
      OH_AVFormat* f = OH_AVSource_GetTrackFormat(source, static_cast<uint32_t>(i));
      int32_t type = -1;
      const char* mime = nullptr;
      if (f && OH_AVFormat_GetIntValue(f, OH_MD_KEY_TRACK_TYPE, &type) && type == MEDIA_TYPE_AUD && OH_AVFormat_GetStringValue(f, OH_MD_KEY_CODEC_MIME, &mime) && mime) {
        codec = OH_AudioCodec_CreateByMime(mime, false);
        if (codec) {
          track = i;
          format = f;
          continue;
        }
      }
      if (f) OH_AVFormat_Destroy(f);
    }
  }
  if (codec) {
    OH_AVFormat_GetIntValue(format, OH_MD_KEY_AUD_SAMPLE_RATE, &d.rate);
    OH_AVFormat_GetIntValue(format, OH_MD_KEY_AUD_CHANNEL_COUNT, &d.channels);
    OH_AVFormat_SetIntValue(format, OH_MD_KEY_AUDIO_SAMPLE_FORMAT, SAMPLE_S16LE);
    demuxer = OH_AVDemuxer_CreateWithSource(source);
    OH_AVCodecCallback callbacks = {onError, onStreamChanged, onInput, onOutput};
    ok = demuxer && OH_AVDemuxer_SelectTrackByID(demuxer, static_cast<uint32_t>(track)) == AV_ERR_OK &&
         OH_AudioCodec_RegisterCallback(codec, callbacks, &d) == AV_ERR_OK && OH_AudioCodec_Configure(codec, format) == AV_ERR_OK &&
         OH_AudioCodec_Prepare(codec) == AV_ERR_OK && OH_AudioCodec_Start(codec) == AV_ERR_OK;
  }
  std::vector<int16_t> pcm;
  bool fed = false, done = false;
  while (ok && !done) {
    std::unique_lock<std::mutex> lock(d.mutex);
    if (!d.changed.wait_for(lock, std::chrono::seconds(5), [&] { return d.failed || !d.outputs.empty() || (!fed && !d.inputs.empty()); })) ok = false;
    if (!ok || d.failed) {
      ok = false;
      break;
    }
    if (!d.outputs.empty()) {
      auto [index, buffer] = d.outputs.front();
      d.outputs.pop_front();
      lock.unlock();
      OH_AVCodecBufferAttr attr = {};
      OH_AVBuffer_GetBufferAttr(buffer, &attr);
      if (attr.size > 0) {
        const auto* from = reinterpret_cast<const int16_t*>(OH_AVBuffer_GetAddr(buffer) + attr.offset);
        pcm.insert(pcm.end(), from, from + attr.size / 2);
      }
      OH_AudioCodec_FreeOutputBuffer(codec, index);
      if (attr.flags & AVCODEC_BUFFER_FLAGS_EOS) done = true;
      continue;
    }
    auto [index, buffer] = d.inputs.front();
    d.inputs.pop_front();
    lock.unlock();
    OH_AVCodecBufferAttr attr = {};
    if (OH_AVDemuxer_ReadSampleBuffer(demuxer, static_cast<uint32_t>(track), buffer) != AV_ERR_OK) attr.flags = AVCODEC_BUFFER_FLAGS_EOS;
    else OH_AVBuffer_GetBufferAttr(buffer, &attr);
    if (attr.flags & AVCODEC_BUFFER_FLAGS_EOS) {
      fed = true;
      attr.size = 0;
      attr.flags = AVCODEC_BUFFER_FLAGS_EOS;
      OH_AVBuffer_SetBufferAttr(buffer, &attr);
    }
    OH_AudioCodec_PushInputBuffer(codec, index);
  }
  if (codec) {
    OH_AudioCodec_Stop(codec);
    OH_AudioCodec_Destroy(codec);
  }
  if (format) OH_AVFormat_Destroy(format);
  if (demuxer) OH_AVDemuxer_Destroy(demuxer);
  if (source) OH_AVSource_Destroy(source);
  ::close(fd);
  if (!ok || d.rate <= 0 || d.channels <= 0 || pcm.empty()) return false;
  sound.rate = d.rate;
  sound.channels = d.channels;
  sound.samples.resize(pcm.size());
  for (size_t i = 0; i < pcm.size(); i++) sound.samples[i] = pcm[i] / 32768.f;
  return true;
}

} // namespace lupine
