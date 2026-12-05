// The view 'camera.view', see src/device.ts: pictures of the camera, painted by the host.
#include "device.h"

#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <wincodec.h>

#include <algorithm>
#include <atomic>
#include <mutex>
#include <stdexcept>
#include <thread>
#include "module_view.h"

namespace lupine {

namespace {

const DWORD kVideo = static_cast<DWORD>(MF_SOURCE_READER_FIRST_VIDEO_STREAM), kAudio = static_cast<DWORD>(MF_SOURCE_READER_FIRST_AUDIO_STREAM);

// the first camera or microphone
ComPtr<IMFSourceReader> openDevice(REFGUID kind, const char* what) {
  ComPtr<IMFAttributes> filter, options;
  MFCreateAttributes(&filter, 1);
  filter->SetGUID(MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE, kind);
  IMFActivate** devices = nullptr;
  UINT32 count = 0;
  ComPtr<IMFMediaSource> source;
  HRESULT result = MFEnumDeviceSources(filter.Get(), &devices, &count);
  if (SUCCEEDED(result) && !count) throw std::runtime_error(std::string("no ") + what);
  if (SUCCEEDED(result)) result = devices[0]->ActivateObject(IID_PPV_ARGS(&source));
  for (UINT32 i = 0; i < count; i++) devices[i]->Release();
  CoTaskMemFree(devices);
  check(result, what);
  MFCreateAttributes(&options, 1);
  options->SetUINT32(MF_SOURCE_READER_ENABLE_VIDEO_PROCESSING, TRUE); // any format -> RGB
  ComPtr<IMFSourceReader> reader;
  check(MFCreateSourceReaderFromMediaSource(source.Get(), options.Get(), &reader), what);
  return reader;
}

// the largest picture up to 720p, as RGB
ComPtr<IMFMediaType> choosePicture(IMFSourceReader* reader) {
  ComPtr<IMFMediaType> best, type, rgb;
  UINT32 w = 0, h = 0, bestW = 0, bestH = 0;
  for (DWORD i = 0; SUCCEEDED(reader->GetNativeMediaType(kVideo, i, type.ReleaseAndGetAddressOf())); i++) {
    MFGetAttributeSize(type.Get(), MF_MT_FRAME_SIZE, &w, &h);
    UINT32 frames = 0, seconds = 1;
    MFGetAttributeRatio(type.Get(), MF_MT_FRAME_RATE, &frames, &seconds);
    if (best && (w > 1280 || h > 720 || frames < 20 * seconds || w * h <= bestW * bestH)) continue;
    best = type;
    bestW = w;
    bestH = h;
  }
  if (!best) throw std::runtime_error("no camera");
  reader->SetCurrentMediaType(kVideo, nullptr, best.Get());
  MFCreateMediaType(&rgb);
  rgb->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
  rgb->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_RGB32);
  MFSetAttributeSize(rgb.Get(), MF_MT_FRAME_SIZE, bestW, bestH);
  check(reader->SetCurrentMediaType(kVideo, nullptr, rgb.Get()), "camera");
  check(reader->GetCurrentMediaType(kVideo, &type), "camera");
  return type;
}

void writeJpeg(const Bitmap& picture, const std::wstring& file) {
  ComPtr<IWICImagingFactory> factory;
  ComPtr<IWICBitmap> bitmap;
  ComPtr<IWICBitmapSource> source;
  ComPtr<IWICStream> stream;
  ComPtr<IWICBitmapEncoder> encoder;
  ComPtr<IWICBitmapFrameEncode> frame;
  const UINT w = static_cast<UINT>(picture.width), h = static_cast<UINT>(picture.height);
  WICPixelFormatGUID format = GUID_WICPixelFormat24bppBGR;
  check(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&factory)), "JPEG");
  check(factory->CreateBitmapFromMemory(w, h, GUID_WICPixelFormat32bppBGR, w * 4, w * h * 4, reinterpret_cast<BYTE*>(const_cast<uint32_t*>(picture.pixels.data())), &bitmap), "JPEG");
  check(WICConvertBitmapSource(format, bitmap.Get(), &source), "JPEG");
  check(factory->CreateStream(&stream), "JPEG");
  if (FAILED(stream->InitializeFromFilename(file.c_str(), GENERIC_WRITE))) throw std::runtime_error("cannot write " + toUtf8(file));
  check(factory->CreateEncoder(GUID_ContainerFormatJpeg, nullptr, &encoder), "JPEG");
  encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache);
  check(encoder->CreateNewFrame(&frame, nullptr), "JPEG");
  frame->Initialize(nullptr);
  frame->SetSize(w, h);
  frame->SetPixelFormat(&format);
  check(frame->WriteSource(source.Get(), nullptr), "JPEG");
  frame->Commit();
  encoder->Commit();
}

// An MP4 file of what the camera's thread passes to it, with the sound of the microphone if there is one.
class Movie {
 public:
  Movie(const std::wstring& file, IMFMediaType* picture) {
    ComPtr<IMFMediaType> out;
    UINT32 w = 0, h = 0, frames = 30, seconds = 1;
    MFGetAttributeSize(picture, MF_MT_FRAME_SIZE, &w, &h);
    MFGetAttributeRatio(picture, MF_MT_FRAME_RATE, &frames, &seconds);
    check(MFCreateSinkWriterFromURL(file.c_str(), nullptr, nullptr, &sink_), "recording");
    MFCreateMediaType(&out);
    out->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video);
    out->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_H264);
    out->SetUINT32(MF_MT_AVG_BITRATE, w * h * 4);
    out->SetUINT32(MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive);
    MFSetAttributeSize(out.Get(), MF_MT_FRAME_SIZE, w, h);
    MFSetAttributeRatio(out.Get(), MF_MT_FRAME_RATE, frames, seconds);
    MFSetAttributeRatio(out.Get(), MF_MT_PIXEL_ASPECT_RATIO, 1, 1);
    check(sink_->AddStream(out.Get(), &video_), "recording");
    check(sink_->SetInputMediaType(video_, picture, nullptr), "recording");
    try {
      addSound();
    } catch (const std::exception&) {
      sound_ = nullptr;
    }
    check(sink_->BeginWriting(), "recording");
    if (sound_) thread_ = std::thread([this] { listen(); });
  }
  void add(IMFSample* sample, LONGLONG time) {
    if (start_ < 0) start_ = time;
    sample->SetSampleTime(time - start_);
    sink_->WriteSample(video_, sample);
  }
  ~Movie() {
    stop_ = true;
    if (thread_.joinable()) thread_.join();
    if (sink_) sink_->Finalize();
  }

 private:
  void addSound() {
    ComPtr<IMFMediaType> pcm, in, out;
    sound_ = openDevice(MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_AUDCAP_GUID, "microphone");
    MFCreateMediaType(&pcm);
    pcm->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio);
    pcm->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_PCM);
    check(sound_->SetCurrentMediaType(kAudio, nullptr, pcm.Get()), "microphone");
    check(sound_->GetCurrentMediaType(kAudio, &in), "microphone");
    MFCreateMediaType(&out);
    out->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio);
    out->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_AAC);
    out->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE, 16);
    out->SetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND, MFGetAttributeUINT32(in.Get(), MF_MT_AUDIO_SAMPLES_PER_SECOND, 48000) == 44100 ? 44100 : 48000);
    out->SetUINT32(MF_MT_AUDIO_NUM_CHANNELS, std::min(2u, MFGetAttributeUINT32(in.Get(), MF_MT_AUDIO_NUM_CHANNELS, 2)));
    out->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 16000);
    check(sink_->AddStream(out.Get(), &audio_), "microphone");
    check(sink_->SetInputMediaType(audio_, in.Get(), nullptr), "microphone");
  }
  void listen() {
    Com com;
    LONGLONG start = -1, time = 0;
    while (!stop_) {
      DWORD flags = 0;
      ComPtr<IMFSample> sample;
      if (FAILED(sound_->ReadSample(kAudio, 0, nullptr, &flags, &time, &sample))) return;
      if (!sample) continue;
      if (start < 0) start = time;
      sample->SetSampleTime(time - start);
      sink_->WriteSample(audio_, sample.Get());
    }
  }
  ComPtr<IMFSinkWriter> sink_;
  ComPtr<IMFSourceReader> sound_;
  DWORD video_ = 0, audio_ = 0;
  LONGLONG start_ = -1;
  std::atomic<bool> stop_{false};
  std::thread thread_;
};

// The thread of a camera. It may live a little longer than the view.
class Camera {
 public:
  Camera(ModuleView::Host host, std::wstring folder, std::function<void(BitmapRef)> show) : host_(std::move(host)), folder_(std::move(folder)), show_(std::move(show)) {}
  std::atomic<bool> stop{false}, mirrored{false};
  std::atomic<int> width{0}, height{0}; // of the view
  void ask(const std::string& what, const std::string& call) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (over_) return send("answer", call + "\n0\nthere is no camera");
    asked_.push_back({what, call});
  }

  void run() {
    Com com;
    try {
      check(MFStartup(MF_VERSION, MFSTARTUP_LITE), "camera");
      const auto reader = openDevice(MF_DEVSOURCE_ATTRIBUTE_SOURCE_TYPE_VIDCAP_GUID, "camera");
      const auto type = choosePicture(reader.Get());
      for (bool first = true; !stop; first = false) {
        DWORD flags = 0;
        LONGLONG time = 0;
        ComPtr<IMFSample> sample;
        check(reader->ReadSample(kVideo, 0, nullptr, &flags, &time, &sample), "camera");
        if (flags & (MF_SOURCE_READERF_ERROR | MF_SOURCE_READERF_ENDOFSTREAM)) throw std::runtime_error("the camera was disconnected");
        if (!sample) continue;
        const BitmapRef frame = read(sample.Get(), type.Get());
        answer(*frame, type.Get());
        if (movie_) movie_->add(sample.Get(), time);
        host_.post([show = show_, picture = crop(*frame)] { show(picture); });
        if (first) send("ready", {});
      }
    } catch (const std::exception& e) {
      send("error", std::string(e.what()));
    }
    movie_ = nullptr;
    MFShutdown();
    std::lock_guard<std::mutex> lock(mutex_);
    over_ = true;
    for (auto& [what, call] : asked_) send("answer", call + "\n0\nthere is no camera");
  }

 private:
  void send(const char* event, Value payload) {
    host_.post([emit = host_.emit, event, payload] { emit(event, payload); });
  }

  static BitmapRef read(IMFSample* sample, IMFMediaType* type) {
    UINT32 w = 0, h = 0;
    MFGetAttributeSize(type, MF_MT_FRAME_SIZE, &w, &h);
    auto out = std::make_shared<Bitmap>(static_cast<int>(w), static_cast<int>(h));
    const bool upsideDown = static_cast<LONG>(MFGetAttributeUINT32(type, MF_MT_DEFAULT_STRIDE, w * 4)) < 0;
    ComPtr<IMFMediaBuffer> buffer;
    BYTE* data = nullptr;
    DWORD size = 0;
    check(sample->ConvertToContiguousBuffer(&buffer), "camera");
    check(buffer->Lock(&data, nullptr, &size), "camera");
    if (size >= w * h * 4)
      for (UINT32 y = 0; y < h; y++) {
        const auto* from = reinterpret_cast<const uint32_t*>(data) + static_cast<size_t>(upsideDown ? h - 1 - y : y) * w;
        uint32_t* to = &out->pixels[static_cast<size_t>(y) * w];
        for (UINT32 x = 0; x < w; x++) to[x] = from[x] | 0xff000000;
      }
    buffer->Unlock();
    return out;
  }

  // the part that has the shape of the view
  BitmapRef crop(const Bitmap& in) const {
    const int vw = width, vh = height;
    int w = in.width, h = in.height;
    if (vw > 0 && vh > 0) {
      if (static_cast<int64_t>(w) * vh > static_cast<int64_t>(h) * vw) w = std::max(1, h * vw / vh);
      else h = std::max(1, w * vh / vw);
    }
    auto out = std::make_shared<Bitmap>(w, h);
    const int left = (in.width - w) / 2, top = (in.height - h) / 2;
    for (int y = 0; y < h; y++) {
      const uint32_t* from = &in.pixels[static_cast<size_t>(top + y) * in.width + left];
      uint32_t* to = &out->pixels[static_cast<size_t>(y) * w];
      if (mirrored) std::reverse_copy(from, from + w, to);
      else std::copy(from, from + w, to);
    }
    return out;
  }

  void answer(const Bitmap& frame, IMFMediaType* type) {
    std::vector<std::pair<std::string, std::string>> list;
    {
      std::lock_guard<std::mutex> lock(mutex_);
      list.swap(asked_);
    }
    for (auto& [what, call] : list) {
      const std::wstring file = folder_ + L"\\camera-" + std::to_wstring(GetTickCount64()) + std::to_wstring(++files_);
      std::string path;
      try {
        if (what == "photo") {
          writeJpeg(frame, file + L".jpg");
          path = toUtf8(file + L".jpg");
        } else if (what == "startVideo") {
          if (movie_) throw std::runtime_error("already recording");
          movieFile_ = file + L".mp4";
          movie_ = std::make_unique<Movie>(movieFile_, type);
        } else {
          if (!movie_) throw std::runtime_error("not recording");
          movie_ = nullptr; // finishes the file
          path = toUtf8(movieFile_);
        }
        send("answer", call + "\n1\n" + path);
      } catch (const std::exception& e) {
        send("answer", call + "\n0\n" + e.what());
      }
    }
  }

  ModuleView::Host host_;
  std::wstring folder_, movieFile_;
  std::function<void(BitmapRef)> show_;
  std::unique_ptr<Movie> movie_;
  int files_ = 0;
  std::mutex mutex_;
  bool over_ = false;
  std::vector<std::pair<std::string, std::string>> asked_; // what, call
};

class CameraView : public ModuleView {
 public:
  CameraView(Host host, const std::wstring& folder) : host_(host), camera_(std::make_shared<Camera>(host, folder, [this](BitmapRef p) {
    picture = std::move(p);
    host_.redraw();
  })) {
    // the view has to be known to the host first
    host_.post([camera = camera_] { std::thread([camera] { camera->run(); }).detach(); });
  }
  ~CameraView() override { camera_->stop = true; }
  void setProp(const std::string& name, const Value& value) override {
    if (name == "facing") camera_->mirrored = toString(value) == "front";
  }
  void listen(const std::string& event) override {
    if (event == "barcode") host_.post([this] { host_.emit("error", std::string("barcodes are not available on windows")); });
  }
  void command(const std::string& name, const Value& value) override { camera_->ask(name, toString(value)); }
  void resize(int width, int height) override {
    camera_->width = width;
    camera_->height = height;
  }

 private:
  Host host_;
  std::shared_ptr<Camera> camera_;
};

} // namespace

void addCameraView(const std::string& folder) {
  addModuleView("camera.view", [folder = toWide(folder)](ModuleView::Host host) { return std::make_unique<CameraView>(std::move(host), folder); });
}

} // namespace lupine
