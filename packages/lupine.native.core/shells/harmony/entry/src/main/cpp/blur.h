#pragma once
// A blur for shadows. On its own: drawing_mask_filter.h and the headers of ArkUI both have an enumerator NORMAL.
#include <native_drawing/drawing_types.h>

namespace lupine {

OH_Drawing_Filter* createBlur(float sigma); // free it with destroyBlur
void destroyBlur(OH_Drawing_Filter* filter);

} // namespace lupine
