---
title: 设备功能
---

# 设备功能

平台没有的功能会拒绝（`... is not available on windows`），所以在需要时 `catch`。权限写在 `package.json` 的 [`permissions`](config) 里。

## 信息

```ts
import { appState, createEffect, deviceInfo, language, launchArgs, Platform } from 'lupine.native.core';

const { osVersion, model, manufacturer, appVersion, appId, isTablet, scale, timezone, uses24HourClock, fontScale } = deviceInfo();
console.log(Platform.OS, language(), launchArgs());
createEffect(() => console.log(appState())); // active 或 background，是 signal
```

## 屏幕、触感

```ts
import { brightness, haptics, keepAwake, lockOrientation, setAppearance, statusBar, vibrate, volume } from 'lupine.native.core';

haptics('success'); // light medium heavy success warning error selection
vibrate([100, 50, 100]);
keepAwake(true); // 与 keepAwake(false) 成对
lockOrientation('landscape'); // portrait landscape any
statusBar('light'); // 状态栏文字的颜色；statusBar('light', 'light') 连同安卓底部导航按钮的颜色
setAppearance('dark'); // 系统控件的明暗
await brightness.set(0.8);
await brightness.set(null); // 恢复
console.log(await brightness.get(), await volume());
```

## 权限、设置、评分

```ts
import { openSettings, requestPermission, requestReview } from 'lupine.native.core';

if ((await requestPermission('camera')) === 'denied') await openSettings();
await requestReview(); // App Store 评分
```

## 定位

```tsx
import { createSignal, geolocation, onMount, Position, Text } from 'lupine.native.core';

const Where = () => {
  const [at, setAt] = createSignal<Position | null>(null);
  onMount(() => void geolocation.watch(setAt, { accuracy: 'high', onError: (message) => console.log(message) })); // 组件移除时停止
  return <Text>{() => (at() ? `${at()!.latitude.toFixed(5)}, ${at()!.longitude.toFixed(5)} ± ${at()!.accuracy} m` : '…')}</Text>;
};

const once = () => geolocation.get({ accuracy: 'low' });
```

## 运动传感器

```tsx
import { createSignal, onMotion, View } from 'lupine.native.core';

const Level = () => {
  const [tilt, setTilt] = createSignal(0);
  onMotion((m) => setTilt(m.orientation.gamma), { interval: 33, onError: (message) => console.log(message) });
  return <View style={{ width: 200, height: 4, backgroundColor: '#1677ff', rotate: tilt }} />;
};
```

`acceleration`、`accelerationIncludingGravity`（m/s²）、`rotationRate`（度/秒）、`orientation`（度），含义与浏览器的 DeviceMotion 和 DeviceOrientation 相同。只有手机。

## 生物识别

```ts
import { biometrics } from 'lupine.native.core';

if ((await biometrics.available()) !== 'none') {
  const ok = await biometrics.authenticate('查看你的数据');
  console.log(ok);
}
```
