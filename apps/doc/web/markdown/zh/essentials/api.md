---
title: 后端 API
---

# 后端 API

## 一次请求

1. **找到应用**：服务器按域名找到应用（`.env` 的 `APPS`、`DOMAINS:应用名`）。
2. **加载模块**：应用的 `apiModule`。
3. **路由**：`ApiRouter` 依次尝试，返回 `true` 的处理函数结束请求。
4. **静态文件与 SSR**：都没有匹配时由 `StaticServer` 处理——有文件就发送文件，没有就由 [SSR](ssr) 生成页面。

构建时 `lupine-build` 读取每个应用的 `lupine.json`：

- `webEntryPoints`：前端入口。`"format": "esm"` 生成可以 export 的 bundle，用 `import(url)` 加载（例如大的第三方库；默认 `iife`）。没有 `html` 的入口只是一个脚本。
- `apiEntryPoint`：后端入口。没有时应用会得到一个默认的 API，负责提供文件和服务器端渲染页面。
- `copyFiles`：编译后复制的文件。`"{node_modules}/three/build/three.module.min.js"` 从 npm 包的安装位置取文件。
- `nativeApp`（默认 `app`）：前端 import 的原生应用（lupine.native）所在的文件夹，页面和应用编译成一个 bundle。这时编译从 lupine.native.core 取设置：`.web.tsx` 优先于 `.tsx`（没有 `nativeApp` 的网站前端也是这样）、文件的 loader（声音、视频、字体、`.wasm`）和常量；`lupine-native --app=my-app` 也据此找到应用。`nativeOut`（默认 `dist/native`，相对项目目录）是 lupine-native 构建原生应用的目录。

所有前端都有这些常量：`process.env.NODE_ENV`（env 文件的 `NODE_ENV`）、`APP_VARIANT`（`''`）、`APP_VERSION` 和 `APP_BUILD`（原生应用 package.json 的 `version` 和 `lupineNative.build`，没有原生应用时取 `web/package.json`）。

## 前后端一起

```ts
// api/src/index.ts
import { ApiHelper, ApiModule, ApiRouter, IApiBase, StaticServer } from 'lupine.api';

class RootApi implements IApiBase {
  private router = new ApiRouter();
  constructor() {
    this.router.get('/api/health', async (req, res) => {
      ApiHelper.sendJson(req, res, { status: 'ok', uptime: process.uptime() });
      return true;
    });
    const staticServer = new StaticServer();
    this.router.use('*', staticServer.processRequest.bind(staticServer));
  }
  getRouter() {
    return this.router;
  }
}
export const apiModule = new ApiModule(new RootApi());
```

```tsx
// web/src/pages/health.tsx
import { PageProps } from 'lupine.web';

export const HealthPage = async (props: PageProps) => {
  const { json } = await props.renderPageFunctions.fetchData('/api/health');
  return <p>{`${json.status} ${json.uptime}`}</p>;
};
```

更多见 [API 模块](../lupine.api/api) 和 [服务器](../lupine.api/app)。
