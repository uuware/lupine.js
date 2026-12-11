// Yoga for the mini game shell, compiled to WebAssembly by build.sh.
// The Yoga C functions are exported as they are; this file only adds the
// measure callback, which asks JS (import env.measure) for the size of a node.
#include <yoga/Yoga.h>

#define IMPORT(name) __attribute__((import_module("env"), import_name(name)))
#define EXPORT extern "C" __attribute__((used, visibility("default")))

// JS measures the node and keeps the height for `measured`.
extern "C" IMPORT("measure") float lnMeasure(YGNodeConstRef node, float width, int widthMode, float height, int heightMode);
extern "C" IMPORT("measured") float lnMeasured();

static YGSize measure(YGNodeConstRef node, float width, YGMeasureMode widthMode, float height, YGMeasureMode heightMode) {
  const float w = lnMeasure(node, width, widthMode, height, heightMode);
  return {w, lnMeasured()};
}

EXPORT void lnSetMeasured(YGNodeRef node, int on) {
  YGNodeSetMeasureFunc(node, on ? measure : nullptr);
}
