// What Hermes asks about languages when it is part of this library: Unicode in Hermes.kt.
#include <hermes/unicode.h>
#include <jni.h>
#include <algorithm>

namespace {

JavaVM* vm = nullptr;
jclass unicode = nullptr;
jmethodID compare, date, toCase, normalize;

JNIEnv* env() {
  JNIEnv* e = nullptr;
  vm->GetEnv(reinterpret_cast<void**>(&e), JNI_VERSION_1_6); // JS runs on the main thread
  return e;
}

jstring java(JNIEnv* e, const char16_t* text, size_t length) { return e->NewString(reinterpret_cast<const jchar*>(text), static_cast<jsize>(length)); }

size_t give(JNIEnv* e, jobject object, char16_t* out, size_t size) {
  const auto text = static_cast<jstring>(object);
  if (e->ExceptionCheck()) e->ExceptionClear();
  if (!text) return 0;
  const size_t n = e->GetStringLength(text);
  if (n <= size) e->GetStringRegion(text, 0, static_cast<jsize>(n), reinterpret_cast<jchar*>(out));
  return n;
}

struct Frame {
  JNIEnv* e = env();
  Frame() { e->PushLocalFrame(4); }
  ~Frame() { e->PopLocalFrame(nullptr); }
};

} // namespace

extern "C" JNIEXPORT jint JNI_OnLoad(JavaVM* v, void*) {
  vm = v;
  JNIEnv* e = env();
  unicode = static_cast<jclass>(e->NewGlobalRef(e->FindClass("com/uuware/lupine/Unicode")));
  compare = e->GetStaticMethodID(unicode, "compare", "(Ljava/lang/String;Ljava/lang/String;)I");
  date = e->GetStaticMethodID(unicode, "date", "(DZZ)Ljava/lang/String;");
  toCase = e->GetStaticMethodID(unicode, "case", "(Ljava/lang/String;ZZ)Ljava/lang/String;");
  normalize = e->GetStaticMethodID(unicode, "normalize", "(Ljava/lang/String;I)Ljava/lang/String;");
  return JNI_VERSION_1_6;
}

extern "C" int lupine_unicode_compare(const char16_t* a, size_t aLength, const char16_t* b, size_t bLength) {
  Frame f;
  const jint r = f.e->CallStaticIntMethod(unicode, compare, java(f.e, a, aLength), java(f.e, b, bLength));
  return std::clamp<int>(r, -1, 1);
}

extern "C" size_t lupine_unicode_date(double ms, int withDate, int withTime, char16_t* out, size_t size) {
  Frame f;
  return give(f.e, f.e->CallStaticObjectMethod(unicode, date, ms, static_cast<jboolean>(withDate != 0), static_cast<jboolean>(withTime != 0)), out, size);
}

extern "C" size_t lupine_unicode_case(const char16_t* text, size_t length, int upper, int locale, char16_t* out, size_t size) {
  Frame f;
  return give(f.e, f.e->CallStaticObjectMethod(unicode, toCase, java(f.e, text, length), static_cast<jboolean>(upper != 0), static_cast<jboolean>(locale != 0)), out, size);
}

extern "C" size_t lupine_unicode_normalize(const char16_t* text, size_t length, int form, char16_t* out, size_t size) {
  Frame f;
  return give(f.e, f.e->CallStaticObjectMethod(unicode, normalize, java(f.e, text, length), static_cast<jint>(form)), out, size);
}
