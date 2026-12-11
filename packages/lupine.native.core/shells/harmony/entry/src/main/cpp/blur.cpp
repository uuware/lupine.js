#include "blur.h"

#include <native_drawing/drawing_filter.h>
#include <native_drawing/drawing_mask_filter.h>

namespace lupine {

OH_Drawing_Filter* createBlur(float sigma) {
  OH_Drawing_Filter* filter = OH_Drawing_FilterCreate();
  OH_Drawing_MaskFilter* mask = OH_Drawing_MaskFilterCreateBlur(NORMAL, sigma, true);
  OH_Drawing_FilterSetMaskFilter(filter, mask);
  OH_Drawing_MaskFilterDestroy(mask); // the filter keeps its own
  return filter;
}

void destroyBlur(OH_Drawing_Filter* filter) { OH_Drawing_FilterDestroy(filter); }

} // namespace lupine
