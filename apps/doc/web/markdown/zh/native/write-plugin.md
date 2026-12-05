---
title: 写一个插件
---

# 写一个插件

JS 按名字调用原生函数：`native.call('区域.函数', ...)`。值可以是字符串、数字、布尔、`null` 和 `ArrayBuffer`；复杂的数据用 JSON。

## JS

```ts
// my-battery/src/index.ts
import { native, Platform } from 'lupine.native.core';

export const Battery = {
  available: () => Platform.OS === 'ios' || Platform.OS === 'android',
  level: (): Promise<number> => native.call('battery.level'), // 稍后回答
  charging: (): boolean => native.callSync('battery.charging'), // 立即
  onChange: (fn: (level: number) => void) => native.on('batteryLevel', fn), // 事件；返回取消函数
};
```

## package.json

```json
{
  "name": "my-battery",
  "version": "1.0.0",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "lupineNative": {
    "android": {
      "sources": "android/java",
      "modules": ["com.example.battery.BatteryModule"],
      "dependencies": ["com.example:sdk:1.0.0"],
      "manifest": "android/AndroidManifest.xml"
    },
    "ios": {
      "sources": "ios",
      "frameworks": ["UIKit"],
      "plist": { "MyKey": "{{key}}" }
    }
  }
}
```

| | |
| --- | --- |
| `android` | `sources`、`res`、`manifest`（合并）、`modules`（类名）、`dependencies`（Maven） |
| `ios` `macos` | `sources`、`frameworks`、`libraries`、`flags`、`xcframeworks`（`name url sha256 path embed resources`）、`urlSchemes`、`queriesSchemes`、`plist`、`entitlements` |

`{{选项}}`、`{{id}}`、`{{name}}` 会替换成应用的设置，源文件里也一样。

## Android (Kotlin)

```kotlin
package com.example.battery

import android.content.Context
import android.os.BatteryManager
import com.uuware.lupine.Module
import com.uuware.lupine.ModuleHost

class BatteryModule(host: ModuleHost) : Module(host) {
  override val area get() = "battery"
  private val manager get() = host.activity.getSystemService(Context.BATTERY_SERVICE) as BatteryManager

  override fun call(name: String, args: Array<Any?>, answer: (Boolean, Any?) -> Unit): Boolean {
    if (name != "level") return false
    answer(true, manager.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).toDouble())
    return true
  }
  override fun callSync(name: String, args: Array<Any?>): Any? = if (name == "charging") manager.isCharging else super.callSync(name, args)
}
```

全部在 UI 线程；耗时的工作自己开线程，再回到主线程 `answer`。`host.emit("batteryLevel", 80.0)` 发出事件；`host.startForResult`、`host.permission`、`onNewIntent`、`onResume` 可用。

## iOS, macOS (Objective-C++)

```objc
#import <apple/module.h>

@interface Battery : LNModule
@end

@implementation Battery
LN_MODULE
+ (NSString*)area { return @"battery"; }

- (BOOL)call:(NSString*)name args:(NSArray*)args done:(void (^)(id, NSString*))done {
  if (![name isEqualToString:@"level"]) return NO;
  UIDevice.currentDevice.batteryMonitoringEnabled = YES;
  done(@(UIDevice.currentDevice.batteryLevel * 100), nil); // 第二个参数：错误
  return YES;
}
- (id)callSync:(NSString*)name args:(NSArray*)args {
  if ([name isEqualToString:@"charging"]) return @(UIDevice.currentDevice.batteryState == UIDeviceBatteryStateCharging);
  return [super callSync:name args:args];
}
@end
```

`[self.host emit:payload:]` 发出事件，`openURL:` 处理返回应用的链接，`LNText(args, 0)`、`LNArg` 取参数。

## 原生视图

类型名带一个点。Apple：`viewTypes` 和 `viewOfType:emit:`；Android：`viewTypes` 和 `createView`。

```tsx
import { MaybeSignal, nativeView, Style, ViewStyle } from 'lupine.native.core';

interface MapProps {
  latitude: MaybeSignal<number>;
  longitude: MaybeSignal<number>;
  onMove?: (text: string) => void;
  style?: Style<ViewStyle>;
}
export const Map = nativeView<MapProps>('my.map');

const Page = () => <Map latitude={52.5} longitude={13.4} style={{ flex: 1 }} onMove={(text) => console.log(text)} />;
```

## 网页与 Windows

网页上在入口文件里登记：

```ts dom
// src/index.web.tsx
import { addFunction, addView } from 'lupine.native.core/web';

addFunction('battery.level', async () => Math.round((await (navigator as any).getBattery()).level * 100));
addView('my.map', () => {
  const el = document.createElement('div');
  return { el, setProp: (name, value) => el.setAttribute(`data-${name}`, String(value)) };
});
```

Windows 没有按插件加载的代码；用应用的 [C++ 模块](cpp-modules)。
