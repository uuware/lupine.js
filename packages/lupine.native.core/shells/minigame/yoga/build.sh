#!/bin/sh
# Builds yoga.wasm (and yoga.js, the pure JS fallback) from cpp/third_party/yoga.
# Needs emscripten: either em++ on the PATH, or docker (emscripten/emsdk image).
set -e
here=$(cd "$(dirname "$0")" && pwd)
core=$(cd "$here/../../.." && pwd)
funcs=$(grep -ohE 'y\.YG[A-Za-z]+' "$here/../src/yoga.ts" | sort -u | sed 's/^y./_/' | paste -sd, -)
flags="-O3 -std=c++20 -fno-exceptions -fno-rtti -DNDEBUG -Wno-ignored-attributes -I cpp/third_party/yoga"
sources="$(cd "$core" && ls cpp/third_party/yoga/yoga/*.cpp cpp/third_party/yoga/yoga/*/*.cpp | paste -sd" " -) shells/minigame/yoga/yoga.cpp"
cmd="em++ $flags $sources --no-entry -sSTANDALONE_WASM -sALLOW_MEMORY_GROWTH -sINITIAL_MEMORY=1MB -sSTACK_SIZE=64KB \
 -sEXPORTED_FUNCTIONS=_malloc,_free,_lnSetMeasured,$funcs -sERROR_ON_UNDEFINED_SYMBOLS=0 -o shells/minigame/yoga/yoga.wasm"
if command -v em++ >/dev/null; then (cd "$core" && sh -c "$cmd")
else docker run --rm -v "$core":/src -w /src emscripten/emsdk sh -c "$cmd"; fi
ls -l "$here/yoga.wasm"
