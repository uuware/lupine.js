#pragma once
#include <quickjs.h>

#ifdef __cplusplus
extern "C" {
#endif

/** Frees the cycles among the next `max` objects. Returns how many there were. Not while JS runs. */
size_t JS_RunGCSlice(JSRuntime* rt, size_t max);
/** Bytes and blocks that the runtime has. */
size_t JS_GetMallocSize(JSRuntime* rt);
size_t JS_GetMallocCount(JSRuntime* rt);

#ifdef __cplusplus
}
#endif
