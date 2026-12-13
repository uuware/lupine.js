---
title: 小程序和小游戏
---

# 小程序和小游戏

同一个应用也能在微信和抖音里运行：

| | `weapp` | `douyin` | `minigame` |
| --- | --- | --- | --- |
| 是什么 | 微信小程序 | 抖音小程序 | 微信小游戏 |
| 界面 | 小程序的组件（Skyline），由微信排版 | 同一个项目，换成抖音的文件类型 | lupine 自己画在一块画布上（和 Windows 一样） |
| 开发者工具 | 微信开发者工具 | 抖音开发者工具 | 微信开发者工具 |
| 主包 | 2 MB | 2 MB | 4 MB（再多放进分包） |

小程序用小程序的模板显示应用的节点，所以文字、输入框、滚动都是微信自己的。小游戏没有组件，像游戏一样把应用画出来，适合主要是画布和 GL 的应用。

## 构建

```bash
npx lupine-native weapp --app=apps/my-app --appid=wx0000000000000000 --open
npx lupine-native douyin --app=apps/my-app --appid=tt0000000000000000 --open
npx lupine-native minigame --app=apps/my-app --appid=wx0000000000000000 --open
```

项目在 `<nativeOut>/<package.json 的 name>/weapp`（`douyin`、`minigame`）。`--open` 在开发者工具里打开；微信开发者工具要打开服务端口（设置 → 安全设置 → 服务端口）。

- `--preview`（微信）：给手机微信扫的二维码。`--run`：直接推到登录开发者工具的那个微信的手机上。
- `--renderer=webview`：用旧的渲染器代替 Skyline，看看微信退回时应用是什么样子。
- `--vconsole`：手机上的控制台。
- `--release`：压缩，不带测试代码。

AppID 也可以写在 `package.json` 里，不过最好在命令行传，不放进代码仓库：

```json
"lupineNative": {
  "weapp": { "orientation": "portrait", "locationReason": "显示你所在地的天气" },
  "douyin": {},
  "minigame": {}
}
```

- `orientation`：`portrait`、`landscape` 或 `auto`（默认用应用的 `orientation`）。
- `locationReason`：微信给出位置之前显示的说明（最多 30 个字）。

## 放不下的资源

主包最多 2 MB。用 `--remote-assets=<地址>`（或 `lupineNative.weapp` / `.douyin` 的 `remoteAssets`），`assets/` 里最大的文件放到服务器上，直到包放得下；这些文件在 `<项目>-remote`。应用照常读它们：第一次下载到小程序的文件里存着；应用里已经没有的文件会删掉。

```bash
npx lupine-native weapp --app=apps/my-app --remote-assets=https://example.com/api/mini/v1/assets/my-app --upload-assets --token-file=../secrets/assets-token
```

`--upload-assets` 把服务器上还没有的文件传上去。key 是 `--token-file` 的第一行，或者 `LUPINE_ASSETS_TOKEN`；不要写在命令行里。服务器有四个地址，都在资源地址下面：

| | |
| --- | --- |
| `GET <地址>/<文件>` | 文件本身，谁都能取（缓存久一点，支持 Range） |
| `POST <地址>/list` | `{ accessToken }` → `{ status: 'ok', files: [{ name, size, sha256 }] }` |
| `POST <地址>/upload` | JSON `{ accessToken, name, index, total, size, sha256 }`、一个空行，然后是文件的一段（最多 500 KB）；最后一段传完文件就完整了 |
| `POST <地址>/remove` | `{ accessToken, names }` |

发布时在小程序后台把这个服务器加进 downloadFile 合法域名。

小游戏超过 4 MB 时，`assets/` 放进分包。

## 放不下的代码

只在部分页面用到的大库，可以做成微信小程序的分包：第一次用到时才加载，不算在主包的 2 MB 里。

```json
"lupineNative": {
  "weapp": { "subpackages": { "three": "src/three/package.weapp.ts" } }
}
```

```ts
// src/three/package.weapp.ts：分包导出的内容
export * from 'three';
```

```ts
// src/three/load.weapp.ts（小程序）；其他平台的 load.ts 直接 import three
import { loadSubpackage } from 'lupine.native.core';

export const loadThree = () => loadSubpackage<typeof import('three')>('three');
```

入口单独打包成 `<名字>/index.js`。它不能 import 应用自己的模块：那样会多出一份，状态也是各自的。`loadSubpackage` 在其他平台和抖音里会失败。`apps/native-demo` 就是这样加载 three.js 的；在手机上 300 个网格的场景每秒 60 帧。

## WebAssembly

微信只能从包里的 `.wasm` 文件加载 WebAssembly，不能从字节加载。lupine-native 给应用一个这样做的 `WebAssembly`：`fetch('asset:/…')` 读取应用的文件，`WebAssembly.instantiateStreaming` 和 `WebAssembly.instantiate` 接受这个结果（或者 `asset:/` 地址）并加载该文件。wasm-bindgen 生成的胶水代码可以直接用：

```ts
// 一个 .weapp.ts 变体：和 web 上同一个 wasm
import init, { Detector } from './wasm/detector.js';
import file from './wasm/detector_bg.wasm'; // asset:/assets/detector_bg-….wasm

const ready = init({ module_or_path: file });
```

文件必须在包里，不能在资源服务器上。没有 worker：代码在应用的逻辑线程上运行。

## 测试

```bash
npx lupine-native test weapp --app=apps/my-app
npx lupine-native test weapp --app=apps/my-app --device --appid=wx0000000000000000
npx lupine-native test douyin --app=apps/my-app
npx lupine-native test minigame --app=apps/my-app --appid=wx0000000000000000
```

应用的测试（`__lupine.test`，见[测试](testing)）在开发者工具的模拟器里跑（微信：`npm i -D miniprogram-automator`）。`--device` 在登录开发者工具的那个账号的手机微信里跑：测试版把控制台发到这台电脑的 9431 端口。手机用 USB 连着、有 `adb` 时走 `adb reverse`，否则手机要能在局域网里连到电脑。`SHOT` 行是截图（安卓用 `adb`）。`--define=PART=gl,features` 只跑 demo 的几组。

模拟器缺一些手机上有的东西（视频、Skyline 画布、motion），发布前在手机上测一遍。

## 不一样的地方

- **`measure()` 不能马上量。** 排版在另一个线程：`measure()` 和 `onLayout` 比其他平台晚一点。
- **一个页面。** 应用在小程序的一个页面里用自己的路由；应用有 `onBack` 时，返回键和返回手势交给它（微信）；没有时微信关掉小程序，和安卓一样。
- **链接**：`openURL` 不能打开别的应用和网站，只复制链接。`tel:` 打电话（微信自己的对话框），`geo:<纬度>,<经度>?q=…(<名称>)` 打开小程序的地图（国内要 GCJ-02 坐标）。
- **分享**不能弹分享面板：`share()` 填好右上角菜单（···）要发的内容，提示用户去点。分享出去的链接打开应用时走 `onURL`。小游戏可以直接分享。
- **做不到**（调用报 "not available in a mini program"）：`speak`、音量、应用商店评分、通知、WebP 编码、`OfflineAudioContext`、个人主体的 web view。
- **文字**：安卓微信没有完整的 ICU，`normalize()` 和 `localeCompare()` 不按语言。手机上 Skyline 的画布不用 `loadFont` 加载的字体（组件里的文字用）。
- **WebGL**（手机上是 WebGL 2）没有多重采样和 `getUniform`，也不报着色器的错误；开发者工具的模拟器里没有 WebGL。Skyline 答错的 `getParameter`、`getVertexAttrib` 已经改正；另一个 GL 视图出现或改变大小时它有时会忘掉的绑定，会重新设好。
- **抖音**没有 Web Audio，包里会丢掉一些文件类型（`.json`、`.txt`、`.bin` 等）；lupine-native 会改名，应用还是用原来的名字读。
