---
title: C++ 模块
---

# C++ 模块

一份 C++ 代码在四个原生平台上使用：计算、编解码、现有的 C/C++ 库。`package.json`：

```json
"lupineNative": { "modules": "native" }
```

`native/CMakeLists.txt` 生成静态库 `lupine_app_modules`：

```cmake
cmake_minimum_required(VERSION 3.22)
project(lupine_app_modules C CXX)
set(CMAKE_CXX_STANDARD 20)
add_library(lupine_app_modules STATIC module.cpp)
```

`native/module.cpp` 登记函数：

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
const text: string = native.callSync('calc.hello', 'Lupine'); // 在 UI 线程上
```

- `native.call` 在区域（名字的第一部分）自己的线程上运行，界面不会卡；`callSync` 立即返回，只用于很快的函数。
- 抛出的 `std::exception` 变成 Promise 的拒绝。
- `modules.emit("event", value)` 在 UI 线程发出事件，JS 用 `native.on('event', ...)` 接收。
- 网页上没有 C++：用 `addFunction` 提供同名的函数，可以是同一份代码编译的 wasm。
