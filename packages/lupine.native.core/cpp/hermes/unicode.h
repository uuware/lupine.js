#pragma once
// What Hermes needs to know about languages, from the system (Windows, Android; on Apple Hermes asks it itself). Text is
// UTF-16. Those with `out` return the length of the result, which may be more than `size`: then nothing useful was written.
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

int lupine_unicode_compare(const char16_t* a, size_t aLength, const char16_t* b, size_t bLength); // -1, 0, 1
size_t lupine_unicode_date(double ms, int date, int time, char16_t* out, size_t size);
size_t lupine_unicode_case(const char16_t* text, size_t length, int upper, int locale, char16_t* out, size_t size);
size_t lupine_unicode_normalize(const char16_t* text, size_t length, int form, char16_t* out, size_t size); // 0 - 3: C, D, KC, KD

#ifdef __cplusplus
}
#endif
