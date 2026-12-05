// Takes the place of the file of Hermes with this name (bin/hermes.js), which leaves these functions empty.
#include "hermes/Platform/Unicode/PlatformUnicode.h"

#if HERMES_PLATFORM_UNICODE == HERMES_PLATFORM_UNICODE_LITE

#include "lupine_unicode.h"

namespace hermes {
namespace platform_unicode {

namespace {
template <typename F>
void fill(llvh::SmallVectorImpl<char16_t>& buf, F&& f) {
  llvh::SmallVector<char16_t, 64> out(64);
  size_t n = f(out.data(), out.size());
  if (n > out.size()) {
    out.resize(n);
    n = f(out.data(), out.size());
  }
  buf.assign(out.begin(), out.begin() + n);
}
} // namespace

int localeCompare(llvh::ArrayRef<char16_t> left, llvh::ArrayRef<char16_t> right) {
  return lupine_unicode_compare(left.data(), left.size(), right.data(), right.size());
}

void dateFormat(double unixtimeMs, bool formatDate, bool formatTime, llvh::SmallVectorImpl<char16_t>& buf) {
  fill(buf, [&](char16_t* out, size_t size) { return lupine_unicode_date(unixtimeMs, formatDate, formatTime, out, size); });
}

void convertToCase(llvh::SmallVectorImpl<char16_t>& buf, CaseConversion targetCase, bool useCurrentLocale) {
  const llvh::SmallVector<char16_t, 64> text(buf.begin(), buf.end());
  fill(buf, [&](char16_t* out, size_t size) { return lupine_unicode_case(text.data(), text.size(), targetCase == CaseConversion::ToUpper, useCurrentLocale, out, size); });
}

void normalize(llvh::SmallVectorImpl<char16_t>& buf, NormalizationForm form) {
  const llvh::SmallVector<char16_t, 64> text(buf.begin(), buf.end());
  fill(buf, [&](char16_t* out, size_t size) { return lupine_unicode_normalize(text.data(), text.size(), static_cast<int>(form), out, size); });
}

} // namespace platform_unicode
} // namespace hermes

#endif // HERMES_PLATFORM_UNICODE_LITE
