---
title: The device
---

# The device

What a platform can't do is rejected (`... is not available on windows`): `catch` it where you need to. Permissions are in [`permissions`](config) of `package.json`.

## Information

```ts
import { appState, createEffect, deviceInfo, language, launchArgs, Platform } from 'lupine.native.core';

const { osVersion, model, manufacturer, appVersion, appId, isTablet, scale, timezone, uses24HourClock, fontScale } = deviceInfo();
console.log(Platform.OS, language(), launchArgs());
createEffect(() => console.log(appState())); // active or background, a signal
```

## Screen, haptics

```ts
import { brightness, haptics, keepAwake, lockOrientation, setAppearance, statusBar, vibrate, volume } from 'lupine.native.core';

haptics('success'); // light medium heavy success warning error selection
vibrate([100, 50, 100]);
keepAwake(true); // needs its keepAwake(false)
lockOrientation('landscape'); // portrait landscape any
statusBar('light'); // color of its texts; statusBar('light', 'light') also of Android's buttons at the bottom
setAppearance('dark'); // look of the system's controls
await brightness.set(0.8);
await brightness.set(null); // back to the system's
console.log(await brightness.get(), await volume());
```

## Permissions, settings, rating

```ts
import { openSettings, requestPermission, requestReview } from 'lupine.native.core';

if ((await requestPermission('camera')) === 'denied') await openSettings();
await requestReview(); // rating in the App Store
```

## Location

```tsx
import { createSignal, geolocation, onMount, Position, Text } from 'lupine.native.core';

const Where = () => {
  const [at, setAt] = createSignal<Position | null>(null);
  onMount(() => void geolocation.watch(setAt, { accuracy: 'high', onError: (message) => console.log(message) })); // stops with the component
  return <Text>{() => (at() ? `${at()!.latitude.toFixed(5)}, ${at()!.longitude.toFixed(5)} ± ${at()!.accuracy} m` : '…')}</Text>;
};

const once = () => geolocation.get({ accuracy: 'low' });
```

## Motion

```tsx
import { createSignal, onMotion, View } from 'lupine.native.core';

const Level = () => {
  const [tilt, setTilt] = createSignal(0);
  onMotion((m) => setTilt(m.orientation.gamma), { interval: 33, onError: (message) => console.log(message) });
  return <View style={{ width: 200, height: 4, backgroundColor: '#1677ff', rotate: tilt }} />;
};
```

`acceleration`, `accelerationIncludingGravity` (m/s²), `rotationRate` (degrees per second), `orientation` (degrees), as DeviceMotion and DeviceOrientation of browsers. Phones only.

## Biometrics

```ts
import { biometrics } from 'lupine.native.core';

if ((await biometrics.available()) !== 'none') {
  const ok = await biometrics.authenticate('To show your data');
  console.log(ok);
}
```
