---
title: C++ modules
---

# C++ modules

One piece of C++ for the four native platforms: computations, codecs, existing C and C++ libraries. In `package.json`:

```json
"lupineNative": { "modules": "native" }
```

`native/CMakeLists.txt` builds the static library `lupine_app_modules`:

```cmake
cmake_minimum_required(VERSION 3.22)
project(lupine_app_modules C CXX)
set(CMAKE_CXX_STANDARD 20)
add_library(lupine_app_modules STATIC module.cpp)
```

`native/module.cpp` registers functions:

```cpp
#include <lupine/modules.h>
#include <numeric>

using namespace lupine;

void lupineRegisterModules(Modules& modules) {
  // native.call('calc.sum', buffer): runs on a thread of the area "calc", one after the other
  modules.add("calc.sum", [](const Args& args) -> Value {
    const auto& bytes = toBytes(args.at(0));
    const float* data = reinterpret_cast<const float*>(bytes.data());
    return std::accumulate(data, data + bytes.size() / sizeof(float), 0.0);
  });
  modules.add("calc.hello", [](const Args& args) -> Value { return "Hello " + toString(args.at(0)); });
}
```

```ts
import { native } from 'lupine.native.core';

const sum: number = await native.call('calc.sum', new Float32Array([1, 2, 3]).buffer);
const text: string = native.callSync('calc.hello', 'Lupine'); // on the UI thread
```

- `native.call` runs on a thread of its area (the first part of the name), so the app goes on; `callSync` answers at once and is for fast functions only.
- A `std::exception` rejects the promise.
- `modules.emit("event", value)` sends an event on the UI thread; JS gets it by `native.on('event', ...)`.
- There is no C++ on the web: offer functions of the same names by `addFunction`, perhaps the same code as wasm.
