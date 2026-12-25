// The Android host: forwards to LupineHost.kt.
#include <android/asset_manager_jni.h>
#include <android/bitmap.h>
#include <android/log.h>
#include <android/looper.h>
#include <fcntl.h>
#include <jni.h>
#include <lupine/runtime.h>
#include <media/NdkMediaCodec.h>
#include <media/NdkMediaExtractor.h>
#include <sys/eventfd.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <bit>
#include <cstring>
#include <mutex>
#include <vector>

using namespace lupine;

namespace {

// NewStringUTF and GetStringUTFChars use "modified UTF-8", which breaks emoji, so convert through UTF-16.
std::u16string toUtf16(const std::string& s) {
  std::u16string out;
  out.reserve(s.size());
  for (size_t i = 0; i < s.size();) {
    const unsigned char c = s[i];
    const int n = c < 0x80 ? 1 : c < 0xe0 ? 2 : c < 0xf0 ? 3 : 4;
    uint32_t cp = n == 1 ? c : c & (0xff >> (n + 1));
    for (int k = 1; k < n && i + k < s.size(); k++) cp = cp << 6 | (s[i + k] & 0x3f);
    i += n;
    if (cp >= 0x10000) {
      cp -= 0x10000;
      out += static_cast<char16_t>(0xd800 + (cp >> 10));
      out += static_cast<char16_t>(0xdc00 + (cp & 0x3ff));
    } else {
      out += static_cast<char16_t>(cp);
    }
  }
  return out;
}

std::string fromJava(JNIEnv* env, jstring text) {
  if (!text) return {};
  const jsize length = env->GetStringLength(text);
  const jchar* chars = env->GetStringChars(text, nullptr);
  std::string out;
  for (jsize i = 0; i < length; i++) {
    uint32_t cp = chars[i];
    if (cp >= 0xd800 && cp < 0xdc00 && i + 1 < length && chars[i + 1] >= 0xdc00 && chars[i + 1] < 0xe000)
      cp = 0x10000 + ((cp - 0xd800) << 10) + (chars[++i] - 0xdc00);
    if (cp < 0x80) {
      out += static_cast<char>(cp);
    } else if (cp < 0x800) {
      out += {static_cast<char>(0xc0 | cp >> 6), static_cast<char>(0x80 | (cp & 63))};
    } else if (cp < 0x10000) {
      out += {static_cast<char>(0xe0 | cp >> 12), static_cast<char>(0x80 | (cp >> 6 & 63)), static_cast<char>(0x80 | (cp & 63))};
    } else {
      out += {static_cast<char>(0xf0 | cp >> 18), static_cast<char>(0x80 | (cp >> 12 & 63)),
              static_cast<char>(0x80 | (cp >> 6 & 63)), static_cast<char>(0x80 | (cp & 63))};
    }
  }
  env->ReleaseStringChars(text, chars);
  return out;
}

// how a Value is passed to and from Kotlin
enum Kind { Null = 0, Bool = 1, Number = 2, String = 3, Color = 4 };

class JavaString {
 public:
  JavaString(JNIEnv* env, const std::string& s) : env_(env) {
    const std::u16string u = toUtf16(s);
    ref_ = env->NewString(reinterpret_cast<const jchar*>(u.data()), static_cast<jsize>(u.size()));
  }
  ~JavaString() { env_->DeleteLocalRef(ref_); }
  jstring get() const { return ref_; }

 private:
  JNIEnv* env_;
  jstring ref_;
};

// the pixels of a bitmap as RGBA, not premultiplied
void copyStraight(const AndroidBitmapInfo& info, const void* data, uint8_t* out) {
  // a division for each part of a half-transparent pixel is slow: multiplied with 2^32 / alpha instead, the same results
  static const auto inverse = [] {
    std::array<uint64_t, 256> all{};
    for (uint64_t a = 1; a < 256; a++) all[a] = (uint64_t{1} << 32) / a + 1;
    return all;
  }();
  // the flags came with API 30; before, all bitmaps that apps make are premultiplied
  const bool straight = (info.flags & ANDROID_BITMAP_FLAGS_ALPHA_MASK) == ANDROID_BITMAP_FLAGS_ALPHA_UNPREMUL;
  const size_t row = static_cast<size_t>(info.width) * 4;
  for (uint32_t y = 0; y < info.height; y++) {
    auto* q = out + row * y;
    std::memcpy(q, static_cast<const uint8_t*>(data) + static_cast<size_t>(info.stride) * y, row);
    if (straight) continue;
    for (uint32_t x = 0; x < info.width; x++, q += 4) {
      const uint32_t a = q[3];
      if (a == 255 || a == 0) continue;
      const uint64_t k = inverse[a];
      for (int i = 0; i < 3; i++) q[i] = static_cast<uint8_t>(std::min<uint64_t>(255, ((q[i] * 255u + a / 2) * k) >> 32));
    }
  }
}

class AndroidHost : public Host {
 public:
  AndroidHost(JNIEnv* env, jobject host) : env_(env), host_(env->NewGlobalRef(host)) {
    jclass cls = env->GetObjectClass(host);
    createView_ = env->GetMethodID(cls, "createView", "(ILjava/lang/String;)V");
    destroyView_ = env->GetMethodID(cls, "destroyView", "(I)V");
    insertView_ = env->GetMethodID(cls, "insertView", "(III)V");
    detachView_ = env->GetMethodID(cls, "detachView", "(II)V");
    setProp_ = env->GetMethodID(cls, "setProp", "(ILjava/lang/String;ILjava/lang/String;D)V");
    setPadding_ = env->GetMethodID(cls, "setPadding", "(IFFFF)V");
    listen_ = env->GetMethodID(cls, "listen", "(ILjava/lang/String;)V");
    setFrame_ = env->GetMethodID(cls, "setFrame", "(IFFFF)V");
    setContentSize_ = env->GetMethodID(cls, "setContentSize", "(IFF)V");
    measure_ = env->GetMethodID(cls, "measure", "(IFF)J");
    setTimer_ = env->GetMethodID(cls, "setTimer", "(ID)V");
    setTranslate_ = env->GetMethodID(cls, "setTranslate", "(IFF)V");
    language_ = env->GetMethodID(cls, "language", "()Ljava/lang/String;");
    getItem_ = env->GetMethodID(cls, "getItem", "(Ljava/lang/String;)Ljava/lang/String;");
    setItem_ = env->GetMethodID(cls, "setItem", "(Ljava/lang/String;Ljava/lang/String;)V");
    command_ = env->GetMethodID(cls, "command", "(ILjava/lang/String;Ljava/lang/String;D)V");
    draw_ = env->GetMethodID(cls, "draw", "(I[FLjava/lang/String;)V");
    call_ = env->GetMethodID(cls, "call", "(ILjava/lang/String;[Ljava/lang/Object;)V");
    callSync_ = env->GetMethodID(cls, "callSync", "(Ljava/lang/String;[Ljava/lang/Object;)Ljava/lang/Object;");
    requestFrame_ = env->GetMethodID(cls, "requestFrame", "()V");
    fontsChanged_ = env->GetMethodID(cls, "fontsChanged", "()V");
    auto global = [&](const char* name) { return static_cast<jclass>(env->NewGlobalRef(env->FindClass(name))); };
    object_ = global("java/lang/Object");
    boolean_ = global("java/lang/Boolean");
    number_ = global("java/lang/Number");
    double_ = global("java/lang/Double");
    string_ = global("java/lang/String");
    bytes_ = global("[B");
    bitmap_ = global("android/graphics/Bitmap");
    booleanOf_ = env->GetStaticMethodID(boolean_, "valueOf", "(Z)Ljava/lang/Boolean;");
    doubleOf_ = env->GetStaticMethodID(double_, "valueOf", "(D)Ljava/lang/Double;");
    auto text = [&](const char* method) { return take(static_cast<jstring>(env->CallObjectMethod(host, env->GetMethodID(cls, method, "()Ljava/lang/String;")))); };
    documents_ = text("documents");
    cache_ = text("cache");
    assets_ = AAssetManager_fromJava(env, env->NewGlobalRef(env->CallObjectMethod(host, env->GetMethodID(cls, "assets", "()Landroid/content/res/AssetManager;"))));
    // tasks of other threads
    wake_ = eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
    ALooper_addFd(ALooper_forThread(), wake_, ALOOPER_POLL_CALLBACK, ALOOPER_EVENT_INPUT, [](int, int, void* self) {
      static_cast<AndroidHost*>(self)->runTasks();
      return 1;
    }, this);
#if LUPINE_TESTING
    test_ = env->GetMethodID(cls, "test", "(ILjava/lang/String;Ljava/lang/String;D)Ljava/lang/Object;");
#endif
  }

  const char* platform() const override { return "android"; }
  void createView(int node, const std::string& type) override { call(createView_, node, JavaString(env_, type).get()); }
  void destroyView(int node) override { call(destroyView_, node); }
  void insertView(int parent, int child, int index) override { call(insertView_, parent, child, index); }
  void detachView(int parent, int child) override { call(detachView_, parent, child); }
  void listen(int node, const std::string& event) override { call(listen_, node, JavaString(env_, event).get()); }
  void setPadding(int node, const Insets& p) override { call(setPadding_, node, p.left, p.top, p.right, p.bottom); }
  void setFrame(int node, const Rect& r) override { call(setFrame_, node, r.x, r.y, r.width, r.height); }
  void setContentSize(int node, const Size& s) override { call(setContentSize_, node, s.width, s.height); }
  void setTimer(int timer, double ms) override { call(setTimer_, timer, ms); }
  void setTranslate(int node, float x, float y) override { call(setTranslate_, node, x, y); }
  void requestFrame() override { call(requestFrame_); }
  void fontsChanged() override { call(fontsChanged_); }

  void command(int node, const std::string& name, const Value& value) override {
    JavaString key(env_, name), text(env_, toString(value));
    call(command_, node, key.get(), text.get(), toNumber(value));
  }

  void draw(int node, Bytes commands, const std::string& texts) override {
    const jsize n = commands ? static_cast<jsize>(commands->size() / sizeof(float)) : 0;
    jfloatArray data = env_->NewFloatArray(n);
    if (n) env_->SetFloatArrayRegion(data, 0, n, reinterpret_cast<const jfloat*>(commands->data()));
    JavaString text(env_, texts);
    env_->CallVoidMethod(host_, draw_, node, data, text.get());
    env_->DeleteLocalRef(data);
    failed();
  }

  Value callSync(const std::string& name, const Args& args) override {
    JavaString key(env_, name);
    jobjectArray list = toJava(args);
    jobject result = env_->CallObjectMethod(host_, callSync_, key.get(), list);
    env_->DeleteLocalRef(list);
    failed();
    return toValue(env_, result);
  }

  void call(int id, const std::string& name, const Args& args) override {
    JavaString key(env_, name);
    jobjectArray list = toJava(args);
    env_->CallVoidMethod(host_, call_, id, key.get(), list);
    env_->DeleteLocalRef(list);
    failed();
  }

  void post(std::function<void()> task) override {
    {
      std::lock_guard<std::mutex> lock(mutex_);
      tasks_.push_back(std::move(task));
    }
    const uint64_t one = 1;
    write(wake_, &one, sizeof one);
  }

  std::string directory(const std::string& kind) override { return kind == "cache" ? cache_ : documents_; }

  bool readAsset(const std::string& name, std::vector<uint8_t>& data) override {
    AAsset* asset = AAssetManager_open(assets_, name.c_str(), AASSET_MODE_STREAMING);
    if (!asset) return false;
    data.resize(static_cast<size_t>(AAsset_getLength64(asset)));
    size_t done = 0;
    while (done < data.size()) {
      const int n = AAsset_read(asset, data.data() + done, data.size() - done);
      if (n <= 0) break;
      done += static_cast<size_t>(n);
    }
    AAsset_close(asset);
    return done == data.size();
  }

  std::shared_ptr<const uint8_t> mapAsset(const std::string& name, size_t& size) override {
    AAsset* asset = AAssetManager_open(assets_, name.c_str(), AASSET_MODE_BUFFER);
    if (!asset) return nullptr;
    size = static_cast<size_t>(AAsset_getLength64(asset));
    return {static_cast<const uint8_t*>(AAsset_getBuffer(asset)), [asset](const uint8_t*) { AAsset_close(asset); }};
  }

  bool decodeSound(const std::string& file, Sound& sound) override {
    const int fd = open(file.c_str(), O_RDONLY);
    if (fd < 0) return false;
    AMediaExtractor* in = AMediaExtractor_new();
    AMediaCodec* codec = nullptr;
    AMediaFormat* format = nullptr;
    bool ok = AMediaExtractor_setDataSourceFd(in, fd, 0, lseek64(fd, 0, SEEK_END)) == AMEDIA_OK;
    for (size_t i = 0; ok && !codec && i < AMediaExtractor_getTrackCount(in); i++) {
      format = AMediaExtractor_getTrackFormat(in, i);
      const char* mime = nullptr;
      if (AMediaFormat_getString(format, AMEDIAFORMAT_KEY_MIME, &mime) && !std::strncmp(mime, "audio/", 6)) {
        AMediaExtractor_selectTrack(in, i);
        codec = AMediaCodec_createDecoderByType(mime);
      } else {
        AMediaFormat_delete(format);
        format = nullptr;
      }
    }
    ok = codec && AMediaCodec_configure(codec, format, nullptr, nullptr, 0) == AMEDIA_OK && AMediaCodec_start(codec) == AMEDIA_OK;
    for (bool fed = false; ok;) {
      const ssize_t free = fed ? -1 : AMediaCodec_dequeueInputBuffer(codec, 5000);
      if (free >= 0) {
        size_t size = 0;
        uint8_t* to = AMediaCodec_getInputBuffer(codec, free, &size);
        const ssize_t n = AMediaExtractor_readSampleData(in, to, size);
        fed = n < 0;
        AMediaCodec_queueInputBuffer(codec, free, 0, fed ? 0 : n, AMediaExtractor_getSampleTime(in), fed ? AMEDIACODEC_BUFFER_FLAG_END_OF_STREAM : 0);
        AMediaExtractor_advance(in);
      }
      AMediaCodecBufferInfo info;
      const ssize_t ready = AMediaCodec_dequeueOutputBuffer(codec, &info, 5000);
      if (ready >= 0) {
        size_t size = 0;
        auto* from = reinterpret_cast<const int16_t*>(AMediaCodec_getOutputBuffer(codec, ready, &size) + info.offset);
        for (int i = 0; i < info.size / 2; i++) sound.samples.push_back(from[i] / 32768.0f);
        AMediaCodec_releaseOutputBuffer(codec, ready, false);
        if (info.flags & AMEDIACODEC_BUFFER_FLAG_END_OF_STREAM) break;
      } else if (ready == AMEDIACODEC_INFO_OUTPUT_FORMAT_CHANGED) {
        AMediaFormat* out = AMediaCodec_getOutputFormat(codec);
        AMediaFormat_getInt32(out, AMEDIAFORMAT_KEY_SAMPLE_RATE, &sound.rate);
        AMediaFormat_getInt32(out, AMEDIAFORMAT_KEY_CHANNEL_COUNT, &sound.channels);
        AMediaFormat_delete(out);
      } else if (ready != AMEDIACODEC_INFO_TRY_AGAIN_LATER && ready != AMEDIACODEC_INFO_OUTPUT_BUFFERS_CHANGED) {
        ok = false;
      }
    }
    if (codec) AMediaCodec_delete(codec);
    if (format) AMediaFormat_delete(format);
    AMediaExtractor_delete(in);
    close(fd);
    return ok && sound.rate > 0;
  }

  Value toValue(JNIEnv* env, jobject o) {
    if (!o) return {};
    Value value;
    if (env->IsInstanceOf(o, boolean_)) value = env->CallBooleanMethod(o, env->GetMethodID(boolean_, "booleanValue", "()Z")) == JNI_TRUE;
    else if (env->IsInstanceOf(o, number_)) value = env->CallDoubleMethod(o, env->GetMethodID(number_, "doubleValue", "()D"));
    else if (env->IsInstanceOf(o, string_)) value = fromJava(env, static_cast<jstring>(o));
    else if (env->IsInstanceOf(o, bytes_)) {
      auto array = static_cast<jbyteArray>(o);
      std::vector<uint8_t> data(static_cast<size_t>(env->GetArrayLength(array)));
      env->GetByteArrayRegion(array, 0, static_cast<jsize>(data.size()), reinterpret_cast<jbyte*>(data.data()));
      value = makeBytes(std::move(data));
    } else if (env->IsInstanceOf(o, bitmap_)) {
      // its pixels, without a stop in Kotlin: 16 MB for a texture of 2048 x 2048
      AndroidBitmapInfo info{};
      void* pixels = nullptr;
      if (AndroidBitmap_getInfo(env, o, &info) != 0 || info.format != ANDROID_BITMAP_FORMAT_RGBA_8888 || AndroidBitmap_lockPixels(env, o, &pixels) != 0) throw std::runtime_error("can't read the pixels of the picture");
      std::vector<uint8_t> data(static_cast<size_t>(info.width) * info.height * 4);
      copyStraight(info, pixels, data.data());
      AndroidBitmap_unlockPixels(env, o);
      value = makeBytes(std::move(data));
    }
    env->DeleteLocalRef(o);
    return value;
  }

  std::string language() override {
    auto text = static_cast<jstring>(env_->CallObjectMethod(host_, language_));
    return failed() ? std::string("en") : take(text);
  }
  Value getItem(const std::string& key) override {
    auto text = static_cast<jstring>(env_->CallObjectMethod(host_, getItem_, JavaString(env_, key).get()));
    if (failed() || !text) return {};
    return take(text);
  }
  void setItem(const std::string& key, const Value& value) override {
    JavaString k(env_, key), v(env_, toString(value));
    call(setItem_, k.get(), isNull(value) ? static_cast<jstring>(nullptr) : v.get());
  }

  void setProp(int node, const std::string& name, const Value& value) override {
    JavaString key(env_, name);
    uint32_t argb;
    if (auto* s = std::get_if<std::string>(&value)) {
      const bool isColor = name == "color" || name == "backgroundColor" || name == "borderColor" || name == "tintColor" || name == "placeholderColor";
      if (isColor) {
        const bool ok = parseColor(*s, argb);
        call(setProp_, node, key.get(), ok ? Color : Null, static_cast<jstring>(nullptr), ok ? static_cast<double>(static_cast<int32_t>(argb)) : 0.0);
      } else {
        call(setProp_, node, key.get(), String, JavaString(env_, *s).get(), 0.0);
      }
    } else if (auto* b = std::get_if<bool>(&value)) {
      call(setProp_, node, key.get(), Bool, static_cast<jstring>(nullptr), *b ? 1.0 : 0.0);
    } else if (auto* n = std::get_if<double>(&value)) {
      call(setProp_, node, key.get(), Number, static_cast<jstring>(nullptr), *n);
    } else {
      call(setProp_, node, key.get(), Null, static_cast<jstring>(nullptr), 0.0);
    }
  }

  Size measure(int node, float maxWidth, float maxHeight) override {
    const jlong packed = env_->CallLongMethod(host_, measure_, node, maxWidth, maxHeight);
    if (failed()) return {};
    return {std::bit_cast<float>(static_cast<uint32_t>(packed >> 32)), std::bit_cast<float>(static_cast<uint32_t>(packed))};
  }

  void log(int level, const std::string& message) override {
    static const int levels[] = {ANDROID_LOG_DEBUG, ANDROID_LOG_INFO, ANDROID_LOG_WARN, ANDROID_LOG_ERROR};
    __android_log_write(levels[std::min(std::max(level, 0), 3)], "lupine", message.c_str());
  }

#if LUPINE_TESTING
  Value test(int node, const std::string& action, const Value& arg) override {
    JavaString name(env_, action), text(env_, toString(arg));
    jobject result = env_->CallObjectMethod(host_, test_, node, name.get(), isNull(arg) || std::holds_alternative<double>(arg) ? nullptr : text.get(), toNumber(arg, NAN));
    if (failed()) return {};
    return toValue(env_, result);
  }
#endif

  std::unique_ptr<Runtime> runtime;

 private:
  template <typename... A>
  void call(jmethodID method, A... args) {
    env_->CallVoidMethod(host_, method, args...);
    failed();
  }

  // A Kotlin exception must not stay pending while JS goes on.
  bool failed() {
    if (!env_->ExceptionCheck()) return false;
    env_->ExceptionDescribe();
    env_->ExceptionClear();
    throw std::runtime_error("exception in the Android host, see logcat");
  }

  std::string take(jstring text) {
    std::string result = fromJava(env_, text);
    env_->DeleteLocalRef(text);
    return result;
  }

  // null, Boolean, Double, String, byte[]
  jobjectArray toJava(const Args& args) {
    jobjectArray list = env_->NewObjectArray(static_cast<jsize>(args.size()), object_, nullptr);
    for (size_t i = 0; i < args.size(); i++) {
      jobject o = nullptr;
      if (auto* b = std::get_if<bool>(&args[i])) o = env_->CallStaticObjectMethod(boolean_, booleanOf_, static_cast<jboolean>(*b));
      else if (auto* n = std::get_if<double>(&args[i])) o = env_->CallStaticObjectMethod(double_, doubleOf_, *n);
      else if (auto* text = std::get_if<std::string>(&args[i])) {
        const std::u16string u = toUtf16(*text);
        o = env_->NewString(reinterpret_cast<const jchar*>(u.data()), static_cast<jsize>(u.size()));
      } else if (std::holds_alternative<Bytes>(args[i])) {
        const auto& data = toBytes(args[i]);
        auto array = env_->NewByteArray(static_cast<jsize>(data.size()));
        env_->SetByteArrayRegion(array, 0, static_cast<jsize>(data.size()), reinterpret_cast<const jbyte*>(data.data()));
        o = array;
      }
      env_->SetObjectArrayElement(list, static_cast<jsize>(i), o);
      if (o) env_->DeleteLocalRef(o);
    }
    return list;
  }

  void runTasks() {
    uint64_t count;
    read(wake_, &count, sizeof count);
    std::vector<std::function<void()>> list;
    {
      std::lock_guard<std::mutex> lock(mutex_);
      list.swap(tasks_);
    }
    for (auto& task : list) task();
  }

  JNIEnv* env_; // UI thread only
  jobject host_;
  jmethodID createView_, destroyView_, insertView_, detachView_, setProp_, setPadding_, listen_, setFrame_,
      setContentSize_, measure_, setTimer_, setTranslate_, language_, getItem_, setItem_, command_, draw_, call_, callSync_,
      requestFrame_, fontsChanged_, booleanOf_, doubleOf_, test_ = nullptr;
  jclass object_, boolean_, number_, double_, string_, bytes_, bitmap_;
  std::string documents_, cache_;
  AAssetManager* assets_;
  int wake_;
  std::mutex mutex_;
  std::vector<std::function<void()>> tasks_;
};

AndroidHost* at(jlong handle) { return reinterpret_cast<AndroidHost*>(handle); }

} // namespace

#define LUPINE_JNI(type, name) extern "C" JNIEXPORT type JNICALL Java_com_uuware_lupine_LupineHost_##name

// pixels between a bitmap (premultiplied) and RGBA (not premultiplied). In Kotlin this took 40 ms for a picture of 1024 x 640
// on a slow phone, where it isn't compiled yet when a game starts
LUPINE_JNI(jboolean, nativePixels)(JNIEnv* env, jclass, jobject bitmap, jbyteArray out, jint at) {
  AndroidBitmapInfo info{};
  void* data = nullptr;
  if (AndroidBitmap_getInfo(env, bitmap, &info) != 0 || info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return false;
  if (at < 0 || static_cast<uint64_t>(env->GetArrayLength(out)) < static_cast<uint64_t>(at) + static_cast<uint64_t>(info.width) * info.height * 4) return false;
  if (AndroidBitmap_lockPixels(env, bitmap, &data) != 0) return false; // on the graphics card
  auto* bytes = static_cast<uint8_t*>(env->GetPrimitiveArrayCritical(out, nullptr));
  if (bytes) {
    copyStraight(info, data, bytes + at);
    env->ReleasePrimitiveArrayCritical(out, bytes, 0);
  }
  AndroidBitmap_unlockPixels(env, bitmap);
  return bytes != nullptr;
}
LUPINE_JNI(jboolean, nativePicture)(JNIEnv* env, jclass, jobject bitmap, jbyteArray from) {
  AndroidBitmapInfo info{};
  void* data = nullptr;
  if (AndroidBitmap_getInfo(env, bitmap, &info) != 0 || info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return false;
  if (static_cast<uint64_t>(env->GetArrayLength(from)) < static_cast<uint64_t>(info.width) * info.height * 4) return false;
  if (AndroidBitmap_lockPixels(env, bitmap, &data) != 0) return false;
  auto* bytes = static_cast<const uint8_t*>(env->GetPrimitiveArrayCritical(from, nullptr));
  if (bytes) {
    for (uint32_t y = 0; y < info.height; y++) {
      const auto* p = bytes + static_cast<size_t>(info.width) * 4 * y;
      auto* q = static_cast<uint8_t*>(data) + static_cast<size_t>(info.stride) * y;
      std::memcpy(q, p, static_cast<size_t>(info.width) * 4);
      for (uint32_t x = 0; x < info.width; x++, q += 4) {
        const uint32_t a = q[3];
        if (a == 255) continue;
        for (int i = 0; i < 3; i++) q[i] = static_cast<uint8_t>((q[i] * a + 127) / 255);
      }
    }
    env->ReleasePrimitiveArrayCritical(from, const_cast<uint8_t*>(bytes), JNI_ABORT);
  }
  AndroidBitmap_unlockPixels(env, bitmap);
  return bytes != nullptr;
}

LUPINE_JNI(jlong, nativeCreate)(JNIEnv* env, jobject self, jfloat density) {
  auto* host = new AndroidHost(env, self);
  host->runtime = std::make_unique<Runtime>(*host, density);
  return reinterpret_cast<jlong>(host);
}

LUPINE_JNI(void, nativeRun)(JNIEnv* env, jobject, jlong handle, jbyteArray code, jstring url) {
  std::string data(env->GetArrayLength(code), '\0');
  env->GetByteArrayRegion(code, 0, static_cast<jsize>(data.size()), reinterpret_cast<jbyte*>(data.data()));
  at(handle)->runtime->run(std::move(data), fromJava(env, url));
}

LUPINE_JNI(void, nativeWindow)(JNIEnv*, jobject, jlong handle, jfloat width, jfloat height, jfloat top, jfloat right, jfloat bottom, jfloat left, jboolean dark) {
  at(handle)->runtime->setWindow({width, height, {top, right, bottom, left}, dark == JNI_TRUE});
}

LUPINE_JNI(void, nativeTimer)(JNIEnv*, jobject, jlong handle, jint timer) { at(handle)->runtime->fireTimer(timer); }

LUPINE_JNI(void, nativeFrame)(JNIEnv*, jobject, jlong handle, jdouble ms) { at(handle)->runtime->frame(ms); }

LUPINE_JNI(void, nativeAnswer)(JNIEnv* env, jobject, jlong handle, jint call, jboolean ok, jobject value) {
  at(handle)->runtime->answer(call, ok == JNI_TRUE, at(handle)->toValue(env, value));
}

LUPINE_JNI(jlong, nativeColor)(JNIEnv* env, jclass, jstring text) {
  uint32_t argb;
  return parseColor(fromJava(env, text), argb) ? static_cast<jlong>(argb) : INT64_MIN;
}

LUPINE_JNI(void, nativeBytes)(JNIEnv* env, jobject, jlong handle, jint node, jstring name, jbyteArray data) {
  at(handle)->runtime->dispatchEvent(node, fromJava(env, name), at(handle)->toValue(env, data));
}

LUPINE_JNI(void, nativeEvent)(JNIEnv* env, jobject, jlong handle, jint node, jstring name, jint kind, jstring text, jdouble number) {
  Value payload;
  if (kind == Bool) payload = number != 0;
  else if (kind == Number) payload = number;
  else if (kind == String) payload = fromJava(env, text);
  at(handle)->runtime->dispatchEvent(node, fromJava(env, name), payload);
}
