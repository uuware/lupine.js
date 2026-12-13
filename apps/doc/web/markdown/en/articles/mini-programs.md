---
title: "No Download, Just Tap: Lupine.js Apps Now Run as WeChat and Douyin Mini Programs and Mini Games"
description: "WeChat has 1.4 billion monthly users, and mini programs gave the world Pinduoduo, Jump Jump and Sheep a Sheep. Lupine.js now builds WeChat mini programs, Douyin mini programs and WeChat mini games from the same TypeScript code as your phone and desktop apps. Why mini programs matter, how we did it, and what went wrong on the way."
---

# No Download, Just Tap: Lupine.js Apps Now Run as WeChat and Douyin Mini Programs and Mini Games

![One code base, now inside WeChat and Douyin](/lupine.js/assets/doc/mini-programs/platforms.png)

You've built a great app. A friend asks, "What's it called? I'll get it." And that's usually where it ends: open the app store, search, wait for the download, sign up. Many people give up somewhere along the way.

Mini programs skip all of that. Someone shares a card in a group chat, you **tap it, and you're in**. When you're done you just leave, and next time it's one swipe away inside WeChat.

[Lupine.js](https://github.com/uuware/lupine.js) is an open-source framework that builds iOS, Android, HarmonyOS, macOS, Windows and web apps from one TypeScript code base. Now **the same code also becomes a WeChat mini program, a Douyin mini program or a WeChat mini game**.

## A few numbers first

![Mini programs in numbers](/lupine.js/assets/doc/mini-programs/numbers.png)

- **1.449 billion**: monthly active users of Weixin and WeChat (Tencent, Q3 2026).
- **973 million** people use WeChat mini programs every month, and Douyin's mini programs have **273 million** (QuestMobile, March 2026, as quoted in the press).
- **500 million+** people play WeChat mini games every month. In 2025, nearly 70 mini games had more than a million players a day, and over 300 made more than ¥10 million in a quarter (WeChat Open Class PRO, January 2026).
- **8 in 10** of the 400,000+ mini game developers are teams of fewer than 30 people.

That last number is the interesting one: mini programs aren't just for big companies. **Small teams do well here too.**

## Mini programs made a few big stories

![Mini programs made a few big stories](/lupine.js/assets/doc/mini-programs/stories.png)

- **January 2017**: WeChat launches mini programs. Allen Zhang, WeChat's creator, described them as apps you "use and leave".
- **End of 2017**: the first mini game, "Jump Jump", arrives with a WeChat update, and almost overnight everybody is playing it. For many people it was the first time they learned you could play games inside WeChat.
- **Pinduoduo** grew through sharing in WeChat: one person starts a group deal and shares it with friends, who share it with theirs. Founded in 2015, it went public in July 2018, less than three years later.
- **September 2022**: "Sheep a Sheep" suddenly goes viral. Its second level stumped almost everyone, and its servers struggled to keep up.
- **Today**, ordering coffee, ordering food by scanning a code at the table, paying for parking, buying movie tickets: many people use mini programs every day without noticing.

The magic of mini programs is that **sharing is the way in**. You don't have to convince anyone to download anything; one card in a chat is enough.

## But one more mini program means one more code base

Mini programs have their own way of doing things: WXML for the UI, WXSS for the styles, APIs that start with `wx.`, and Douyin uses yet another set of file types. The main package is limited to 2 MB. A team that already has iOS, Android and web versions usually has to start another project and write the app again.

Tools such as Taro and uni-app let you **write mini programs the way you write web pages**. Lupine.js comes from the other side: you're already using it to write **native apps**, and now **the same code plus one command** gives you a mini program.

![The same app, now in WeChat](/lupine.js/assets/doc/mini-programs/wechat.png)

Above is the responsive-starter template from `npx create-lupine`: notes, finances, settings, a side menu, dark mode. It runs in the WeChat developer tools **without a single line changed**, and all 115 of its automated tests pass in WeChat.

## Three targets

| | WeChat mini program | Douyin mini program | WeChat mini game |
| --- | --- | --- | --- |
| UI | WeChat's own components (Skyline renderer) | the same project with Douyin's file types | no components: the whole app is drawn on a canvas |
| Good for | most apps | most apps | games built mostly on canvas and 3D |
| Command | `weapp` | `douyin` | `minigame` |

![One page, three places](/lupine.js/assets/doc/mini-programs/three.png)

This is the same text page of our test gallery in three places: on the left, **WeChat on a real Huawei phone**; in the middle, the Douyin developer tools; on the right, a WeChat mini game. Rich text, Chinese and Japanese, emoji and alignment look the same in all three.

## How it works

![How it works](/lupine.js/assets/doc/mini-programs/how.png)

A mini program has two parts: a "logic layer" that runs JavaScript and a "view layer" that shows the page. They talk through `setData`.

- The Lupine.js runtime runs in the logic layer, and your app runs just as it does on a phone.
- When the UI changes, only **the part that changed** is sent to the view layer, which shows it with **WeChat's own components**: text, inputs, scrolling and canvases are WeChat's native ones, so the app feels like a mini program.
- A mini game has no components, so it draws everything itself, like the Windows version: the Yoga layout engine is compiled to WebAssembly, and the whole UI is drawn on one canvas.

**What if 2 MB isn't enough?** Big files such as images and audio can be moved to your own server automatically and downloaded the first time they're used. Big libraries such as three.js can go into subpackages that load on first use. That's how our demo app loads three.js in WeChat, and **on a real phone it renders 300 3D meshes at 60 frames per second**.

## Things that went wrong on the way

**1. The triangle was there on the computer and gone on the phone.**
Our test gallery has a spinning, colorful triangle. It looked fine in the developer tools, but on the phone's WeChat there was nothing. It took a while to find the cause: **time**. We gave the animation the time in milliseconds since 1970, about 1.7 trillion, and the rotation takes its sine and cosine. The computer's graphics card could handle that; the phone's couldn't. Counting from the app's start instead brought the triangle back.

**2. Every icon was blank, with no error.**
On the phone, all vector icons disappeared. Skyline's canvas has a rule: a path built on one canvas and drawn on another draws nothing, and there's no error. We now record each step of a path ourselves and replay it on the canvas that draws it.

**3. WeChat opened the previous version first.**
After our tests pushed a new build to the phone, WeChat sometimes opened the **old build** from its cache first and the new one a little later, so test results came from old and new versions in turn. Test builds now carry a build number, and the test runner tells old ones to stop.

**4. Douyin "ate" our files.**
When packaging, Douyin silently drops some file types (`.json`, `.txt` and others), so the app went to read a file and it wasn't there. The build now renames those files, and the app still reads them by their original names.

**5. No `globalThis` in Douyin.**
Douyin wraps every file in its own function, where the standard `globalThis` is `undefined`, and many libraries fail as soon as they start. We restore it at the top of each file.

## What works today

- **UI**: Lupine.js's basic controls, styles, animations, gestures, Canvas, WebGL 2 (on phones), and the component library lupine.native.components.
- **System features**: network requests and WebSockets, storage, picking and taking photos, picking files, location, clipboard, vibration, sound playback and recording, video, WebAssembly and more.
- **Sharing**: a mini program can't open the share sheet by itself, so `share()` sets what the "···" menu in the top-right corner will share; when someone opens a shared card, the app receives the link. Mini games can share directly.
- **Not possible**: text to speech, volume control, app store reviews and system notifications; mini programs registered by individuals can't use the web view. These calls explain why they fail instead of failing silently.
- **Tests**:
  - In WeChat on a Huawei phone, 109 of the gallery's 113 tests pass. The rest are string sorting and normalization, which the JavaScript engine of WeChat on Android doesn't fully support, and custom fonts on canvases. All 93 three.js tests pass.
  - In the WeChat developer tools, all 115 tests of the template app pass, and the mini game passes 138 of 144 (the rest need features the simulator doesn't have).
  - In the Douyin developer tools' simulator, the gallery passes 88 of 102.

## How to use it

```bash
npx lupine-native weapp --app=apps/my-app --appid=<your mini program AppID> --open
npx lupine-native douyin --app=apps/my-app --appid=<your Douyin AppID> --open
npx lupine-native minigame --app=apps/my-app --appid=<your mini game AppID> --open
```

`--open` opens the project in the developer tools; `--preview` makes a QR code to scan with WeChat on your phone. All the settings are in the docs: [Mini programs and mini games](https://uuware.github.io/lupine.js/en/native/mini-programs).

## Finally

There are 1.4 billion people in WeChat, and mini programs are the closest door to them. If you already build apps with Lupine.js, one more command takes your app through that door. If you don't yet, try `npx create-lupine@latest`.

- Source: [github.com/uuware/lupine.js](https://github.com/uuware/lupine.js)
- Docs: [uuware.github.io/lupine.js](https://uuware.github.io/lupine.js/en/native/overview)

**One more thing:** for reasons beyond our control, Douyin mini programs haven't been tested on a real phone yet, only in the simulator of the Douyin developer tools. WeChat mini games have so far been tested only in the WeChat developer tools. If you try one on a real phone with Douyin, please tell us how it went on GitHub.

Sources: Tencent's Q3 2026 results; WeChat Open Class PRO, January 2026; QuestMobile, March 2026 (as quoted in the press).
