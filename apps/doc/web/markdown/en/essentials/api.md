---
title: Back end
---

# Back end

## A request

1. **The app**: the domain selects it (`APPS` and `DOMAINS:name` in `.env`).
2. **The module**: `apiModule` of the app.
3. **Routes**: `ApiRouter` tries them in order; a handler that returns `true` ends the request.
4. **Static files and SSR**: otherwise it is up to `StaticServer`, which sends a file or lets [SSR](ssr) make a page.

`lupine-build` reads `lupine.json` of each app:

- `webEntryPoints`: the front ends. `"format": "esm"` makes a bundle that exports, to be loaded with `import(url)` (a large library, for example; default `iife`). An entry without `html` is only a script.
- `apiEntryPoint`: the back end. Without it the app gets an API that serves its files and renders its pages.
- `copyFiles`: files that are copied after the build. `"{node_modules}/three/build/three.module.min.js"` takes a file of an npm package from where it is installed.
- `nativeApp` (default `app`): the folder of a native app (lupine.native) that the front end imports, so that the page and the app are one bundle. The build then takes the settings of lupine.native.core: `.web.tsx` before `.tsx` (the front end of every site does that, also without `nativeApp`), the loaders of files (sounds, videos, fonts, `.wasm`) and the constants, and `lupine-native --app=my-app` finds the app. `nativeOut` (default `dist/native`, from the project folder) is where lupine-native builds the native apps.

All front ends get the constants `process.env.NODE_ENV` (`NODE_ENV` of the env file), `APP_VARIANT` (`''`), `APP_VERSION` and `APP_BUILD` (`version` and `lupineNative.build` of the package.json of the native app, otherwise of `web/package.json`).

## Both ends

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

More in [API module](../lupine.api/api) and [server](../lupine.api/app).
