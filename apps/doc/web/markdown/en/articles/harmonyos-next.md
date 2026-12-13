---
title: "100 Million Phones That Can't Install an APK: Lupine.js Now Runs on HarmonyOS NEXT"
description: "Since HarmonyOS 5, Huawei's phones in China no longer run Android APKs, and there are already more than 100 million of them. Lupine.js now builds iOS, Android, HarmonyOS, macOS, Windows and web apps from the same TypeScript code. What HarmonyOS NEXT is, how we did it, and what went wrong on the way."
---

# 100 Million Phones That Can't Install an APK: Lupine.js Now Runs on HarmonyOS NEXT

![One code base, now also on HarmonyOS NEXT](/lupine.js/assets/doc/harmony/platforms.png)

Picture this: a friend in China has just bought a new Huawei phone and wants to try your app. It isn't in their app store. They download the APK from your website. It won't install.

This isn't a corner case. Starting with HarmonyOS 5, the Huawei phones sold in China (often called "HarmonyOS NEXT") no longer carry an Android compatibility layer, so **Android APKs simply don't run**. There are already more than **100 million** of these devices.

[Lupine.js](https://github.com/uuware/lupine.js) is an open-source framework that builds iOS, Android, macOS, Windows and web apps from one TypeScript code base. **HarmonyOS NEXT has now joined the list**, and not as a web page wrapped in an app: it uses HarmonyOS's own native UI.

## A few numbers first

![HarmonyOS in numbers](/lupine.js/assets/doc/harmony/numbers.png)

- **103 million** phones, tablets and PCs running HarmonyOS 5, 6 or 7, as of December 2, 2026 (Huawei's figure, not counting watches, appliances and other IoT devices).
- **769 days** from the HarmonyOS NEXT public beta in October 2024 to the 100-million mark.
- **22%** of the smartphones sold in China in Q3 2026 ran HarmonyOS: second after Android and ahead of iOS (Counterpoint Research). It had already overtaken iOS in Q1.
- **460,000+ apps and services, 12 million+ registered developers** (Huawei, November 2026).

Put simply: more than one in five new phones in China runs HarmonyOS. If your users are in China, HarmonyOS is no longer a platform for "later".

## Why APKs stopped working

![When Android APKs stopped installing](/lupine.js/assets/doc/harmony/apk.png)

Earlier versions of HarmonyOS (2, 3 and 4) contained an Android compatibility layer, so Android apps installed as usual. In August 2023 Huawei announced HarmonyOS NEXT: no Android inside, only native HarmonyOS apps. The public beta started in October 2024, and the release became HarmonyOS 5.

On HarmonyOS NEXT an app package is a `.hap`, not an `.apk`. The official way to write one is the ArkTS language with the ArkUI framework.

For developers this means **one more platform to build for**. A big company can hire another team. A small team or a solo developer already maintains iOS, Android and the web, and now has a fourth.

(Huawei phones sold outside China still run the Android-based EMUI and install APKs. Everything here is about HarmonyOS NEXT in China.)

## Lupine.js: one more platform, not one more code base

The idea behind Lupine.js is simple: write the UI and the logic once, in TypeScript, and on every platform drive **that platform's own native controls**.

- UIKit on iOS, Android views on Android, AppKit on macOS, Direct2D drawing on Windows, and the DOM on the web (with server-side rendering).
- Now also **ArkUI on HarmonyOS**.
- It can also produce WeChat and Douyin mini programs and WeChat mini games.

An existing Lupine.js app needs no code changes: one more command gives you the HarmonyOS version.

## How it works: not a web page in a box

![How it works](/lupine.js/assets/doc/harmony/how.png)

Many cross-platform tools put a browser (a WebView) inside the app and run a web page in it. That's easy, but slower, heavier, and it never quite feels native.

Lupine.js does something else:

1. Your code is bundled into one JavaScript file.
2. The app contains a small C++ runtime with a JavaScript engine (QuickJS on HarmonyOS) and a layout engine (Yoga). This part is shared by all platforms.
3. On HarmonyOS, the runtime uses ArkUI's C API to **create native HarmonyOS UI nodes directly**: text, inputs, lists, images, gestures. Every element on the screen is a real ArkUI node, just like in an app written in ArkTS.
4. Only a few things must be done in ArkTS (system permission dialogs, the photo and file pickers, sharing, the web view, SDKs such as WeChat and Alipay). We've written that part already, so app developers never touch it.

For what it's worth, big projects such as Taro, React Native for HarmonyOS and ByteDance's Lynx take the same road on HarmonyOS, creating ArkUI nodes through the C API, because it's the fastest.

## Things that went wrong on the way

A few stories from the port, in case they help anyone else bringing an app to HarmonyOS.

**1. No HarmonyOS phone, and no emulator.**
Our development machine is an Intel Mac, and DevEco Studio's emulator says plainly that it doesn't support it. The way out was Huawei's cloud debugging: real phones in a data center, operated from the browser, where you can upload a package, read logs and take screenshots. You get 360 free minutes a day, about 20 minutes per session. Our automated tests ran on a Mate 90 Pro and an Enjoy 100 Pro in the cloud.

**2. Every test passed, but a real finger did nothing.**
We registered a click event on a control and also added our own tap gesture to it. HarmonyOS let the click win, so the tap gesture never fired. Our tests had sent events directly, bypassing real touches, so they never noticed. Once the test script sent real taps and swipes on the cloud phone, the bug showed up at once. Lesson: **test gestures with real touches**.

**3. A keyboard's terms-of-use page froze the app.**
A cloud phone starts fresh every session. The first time the keyboard opened, the system's Celia keyboard showed its user agreement first, covering the whole app. At that moment we were taking a screenshot of the UI with an API that waits synchronously for the next frame. With the window covered, the next frame never came, the main thread waited forever, and the system killed the app as frozen. We switched to a window screenshot that doesn't wait while the window isn't in front.

**4. Where did the logs go?**
On the cloud phones, ordinary (INFO) log lines from a release-signed app are filtered out. Test output has to be logged at WARN to be seen.

**5. Photos came out sideways.**
HarmonyOS's image decoder has an option to rotate a photo by its orientation tag. In our tests the tag was read, but the picture wasn't rotated. We now rotate the pixels ourselves after decoding.

**6. Signing is stricter than you'd think.**
The cloud phones only install release-signed packages; debug signing is tied to a device's UDID, and each cloud session gets a different device. So even the tests use release signing, just with a separate test bundle name.

## What works today

- **UI**: all of Lupine.js's basic controls, styles, animations, gestures, custom fonts, Canvas and OpenGL. The component library lupine.native.components is built on these controls; its full test suite on HarmonyOS is still in progress.
- **System features**: taking and picking photos, picking files, location, notifications, vibration, biometrics, sharing, printing, web views, video, sound playback and recording, secure storage and more.
- **Plugins**: WeChat (sign-in, sharing, payment), Alipay, Huawei in-app purchases, PDF, ONNX (on-device AI models). AdMob ads and Google and Apple sign-in aren't available on HarmonyOS.
- **Versions**: HarmonyOS 5.0.3 (API 15) and later, built with the newest SDK; features that need a newer version are checked at run time.
- **Tests**: all 153 automated tests pass on real phones in the cloud. The package also declares tablets and HarmonyOS PCs (2in1), but so far it's been tested mainly on phones. Real WeChat and Alipay sign-in and payment, and in-app purchases, need a Huawei account and a physical phone; on the cloud phones we tested only the integration.

## How to use it

Add HarmonyOS settings to your app's `package.json` (DevEco Studio generates the signing file):

```json
"lupineNative": {
  "name": "MyApp",
  "title": "My App",
  "id": "com.example.myapp",
  "harmony": { "signing": "harmony-sign-config.json5" }
}
```

Then one command:

```bash
npx lupine-native harmony --app=my-app --release
```

Upload the resulting `.hap` to Huawei's AppGallery Connect to publish it. With the same code, `ios`, `android`, `macos`, `windows` or `web` give you the other platforms.

## Finally

Many people still don't know that HarmonyOS NEXT is on more than 100 million devices, and that none of them can install an APK. If you're building an app for users in China and don't want to write it once per platform, give Lupine.js a try.

- Source: [github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
- Docs: [uuware.github.io/lupine.js](https://uuware.github.io/lupine.js/en/native/overview)
- Live component demos: [demo page](https://uuware.github.io/lupine.js/demo)

Start a new project with `npx create-lupine@latest`. Questions and feature requests are welcome as GitHub issues.

Sources: device, app and developer counts are Huawei's published figures; market shares are from Counterpoint Research's 2026 quarterly reports.
