// What Hermes asks about languages when it is linked into the program.
#include <hermes/unicode.h>

#include <algorithm>
#include <string>
#include <windows.h>

namespace {

size_t give(const wchar_t* text, size_t length, char16_t* out, size_t size) {
  if (length <= size) std::copy(text, text + length, reinterpret_cast<wchar_t*>(out));
  return length;
}
const wchar_t* wide(const char16_t* text) { return reinterpret_cast<const wchar_t*>(text); }

// ICU is part of Windows since 10 1903; it knows that ß has two letters in upper case
using Case = int32_t (*)(char16_t* out, int32_t size, const char16_t* text, int32_t length, const char* locale, int* error);
Case icu(const char* name) {
  static HMODULE library = LoadLibraryExW(L"icu.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
  return library ? reinterpret_cast<Case>(reinterpret_cast<void*>(GetProcAddress(library, name))) : nullptr;
}

} // namespace

extern "C" int lupine_unicode_compare(const char16_t* a, size_t aLength, const char16_t* b, size_t bLength) {
  // an empty text may have no address
  const int r = CompareStringEx(LOCALE_NAME_USER_DEFAULT, 0, aLength ? wide(a) : L"", static_cast<int>(aLength), bLength ? wide(b) : L"", static_cast<int>(bLength), nullptr, nullptr, 0);
  return r ? r - CSTR_EQUAL : 0;
}

extern "C" size_t lupine_unicode_date(double ms, int date, int time, char16_t* out, size_t size) {
  ULARGE_INTEGER ticks; // 100 ns since 1601
  ticks.QuadPart = static_cast<ULONGLONG>((ms + 11644473600000.0) * 10000);
  const FILETIME file = {ticks.LowPart, ticks.HighPart};
  SYSTEMTIME utc, local;
  if (ms < -11644473600000.0 || !FileTimeToSystemTime(&file, &utc) || !SystemTimeToTzSpecificLocalTime(nullptr, &utc, &local)) return give(L"Invalid Date", 12, out, size);
  wchar_t day[128] = L"", hour[128] = L"";
  if (date) GetDateFormatEx(LOCALE_NAME_USER_DEFAULT, DATE_SHORTDATE, &local, nullptr, day, 128, nullptr);
  if (time) GetTimeFormatEx(LOCALE_NAME_USER_DEFAULT, 0, &local, nullptr, hour, 128);
  const std::wstring text = std::wstring(day) + (date && time ? L" " : L"") + hour;
  return give(text.c_str(), text.size(), out, size);
}

extern "C" size_t lupine_unicode_case(const char16_t* text, size_t length, int upper, int locale, char16_t* out, size_t size) {
  if (!length) return 0;
  static const Case toUpper = icu("u_strToUpper"), toLower = icu("u_strToLower");
  if (const Case fn = upper ? toUpper : toLower) {
    int error = 0;
    const int32_t n = fn(out, static_cast<int32_t>(size), text, static_cast<int32_t>(length), locale ? nullptr : "", &error);
    if (error <= 0 || error == 15) return static_cast<size_t>(n); // 15: the result is longer
  }
  const DWORD flags = (upper ? LCMAP_UPPERCASE : LCMAP_LOWERCASE) | LCMAP_LINGUISTIC_CASING;
  const int n = LCMapStringEx(locale ? LOCALE_NAME_USER_DEFAULT : LOCALE_NAME_INVARIANT, flags, wide(text), static_cast<int>(length), reinterpret_cast<wchar_t*>(out), static_cast<int>(size), nullptr, nullptr, 0);
  return n > 0 ? n : give(wide(text), length, out, size);
}

extern "C" size_t lupine_unicode_normalize(const char16_t* text, size_t length, int form, char16_t* out, size_t size) {
  if (!length) return 0;
  const NORM_FORM forms[] = {NormalizationC, NormalizationD, NormalizationKC, NormalizationKD};
  std::wstring result(length * 3 + 64, 0);
  int n;
  // a guess is returned, negative, when it is too small
  while ((n = NormalizeString(forms[form & 3], wide(text), static_cast<int>(length), result.data(), static_cast<int>(result.size()))) <= 0) {
    if (GetLastError() != ERROR_INSUFFICIENT_BUFFER) return give(wide(text), length, out, size);
    result.resize(std::max(static_cast<size_t>(-n), result.size() * 2));
  }
  return give(result.c_str(), n, out, size);
}
