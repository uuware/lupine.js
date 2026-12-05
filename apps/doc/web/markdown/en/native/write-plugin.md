---
title: Writing a plugin
---

# Writing a plugin

JS calls native functions by name: `native.call('area.function', ...)`. Values are strings, numbers, booleans, `null` and `ArrayBuffer`; use JSON for more.

## JS

```ts
// my-battery/src/index.ts
import { native, Platform } from 'lupine.native.core';

export const Battery = {
  available: () => Platform.OS === 'ios' || Platform.OS === 'android',
  level: (): Promise<number> => native.call('battery.level'), // answered later
  charging: (): boolean => native.callSync('battery.charging'), // at once
  onChange: (fn: (level: number) => void) => native.on('batteryLevel', fn), // event; the result unsubscribes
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
| `android` | `sources`, `res`, `manifest` (merged), `modules` (classes), `dependencies` (Maven) |
| `ios` `macos` | `sources`, `frameworks`, `libraries`, `flags`, `xcframeworks` (`name url sha256 path embed resources`), `urlSchemes`, `queriesSchemes`, `plist`, `entitlements` |

`{{option}}`, `{{id}}` and `{{name}}` become the settings of the app, in source files too.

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

Everything runs on the UI thread: start a thread for long work, and come back to the main thread to `answer`. `host.emit("batteryLevel", 80.0)` sends an event; there are `host.startForResult`, `host.permission`, `onNewIntent`, `onResume`.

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
  done(@(UIDevice.currentDevice.batteryLevel * 100), nil); // second argument: an error
  return YES;
}
- (id)callSync:(NSString*)name args:(NSArray*)args {
  if ([name isEqualToString:@"charging"]) return @(UIDevice.currentDevice.batteryState == UIDeviceBatteryStateCharging);
  return [super callSync:name args:args];
}
@end
```

`[self.host emit:payload:]` sends events, `openURL:` gets links that come back to the app, `LNText(args, 0)` and `LNArg` read arguments.

## Native views

Their types have a dot in them. Apple: `viewTypes` and `viewOfType:emit:`; Android: `viewTypes` and `createView`.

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

## Web and Windows

On the web, register them in the entry file:

```ts dom
// src/index.web.tsx
import { addFunction, addView } from 'lupine.native.core/web';

addFunction('battery.level', async () => Math.round((await (navigator as any).getBattery()).level * 100));
addView('my.map', () => {
  const el = document.createElement('div');
  return { el, setProp: (name, value) => el.setAttribute(`data-${name}`, String(value)) };
});
```

Windows has no code of plugins; use a [C++ module](cpp-modules) of the app.
