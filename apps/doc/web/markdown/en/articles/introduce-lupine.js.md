---
title: Introducing lupine.js
description: "A 7 KB web framework with server-side rendering, a Node.js server with its own admin console, a documentation engine, editors, 200+ components, and native apps for iOS, Android, HarmonyOS, macOS, Windows and mini programs: one TypeScript code base, one way of thinking. A tour of what is in the box."
---

# Lupine.js: your website, your server and your apps, from one TypeScript code base

![Lupine.js: one TypeScript code base for the site, the server and the apps](/lupine.js/assets/doc/intro/cover.png)

Count the code bases behind a typical product. There is the website, probably Next.js. There is the API, Express or NestJS. Then an admin panel, often a separate React app, a mobile app in React Native or Flutter, a desktop app in Electron, and a documentation site in yet another tool. That makes six projects, six build pipelines and six sets of dependencies to keep up to date, and they all describe the same product.

**Lupine.js** began as a refusal to do that. It is a set of small TypeScript packages that share one idea, *signals and TSX, no virtual DOM*, and use it everywhere:

- web pages rendered on the server, in a first page of **7.1 KB** compressed;
- a **Node.js server** that hosts several sites at once, with databases, WebSockets and an **admin console** built in;
- **native apps** for iOS, Android, HarmonyOS, macOS and Windows: real platform controls, no web view, **4 to 6 MB** per release build;
- **WeChat and Douyin mini programs** from the same app code;
- documentation sites, rich text, image and PDF editors, and **200+ components**.

It is not a demo either. Our own products are built with it: a music app with its website and admin console, and some forty games and tools, each on iOS, Android, macOS, Windows and the web.

![Lupine.js in numbers](/lupine.js/assets/doc/intro/glance.png)

This article is a tour of the whole box. How the native side works (the engines, the shells, the benchmarks) is covered in [One codebase, five platforms](https://uuware.github.io/lupine.js/en/articles/lupine-native-5-platforms), so here it gets only a short stop.

## One idea, everywhere: a component runs once

Here is a whole feature: an API route and the page that shows its data.

```ts
// api/src/products.ts — on the server; this router is mounted at /api
import { apiCache, ApiHelper, ApiRouter } from 'lupine.api';

export const router = new ApiRouter();
router.get('/products/:id', async (req, res) => {
  const id = req.locals.urlParameters.get('id', '');
  const product = await apiCache.getDb().selectOneRow('products', undefined, { id });
  return ApiHelper.sendJson(req, res, product || {}, product ? 200 : 404);
});
```

```tsx
// web/src/pages/product.tsx — rendered on the server, then live in the browser
import { createSignal, PageProps, setTitle, CssProps } from 'lupine.web';

export const ProductPage = async (props: PageProps) => {
  const { json } = await props.renderPageFunctions.fetchData(`/api/products/${props.urlParameters['id']}`);
  setTitle(json.name);
  const [qty, setQty] = createSignal(1);

  const css: CssProps = {
    padding: '24px',
    '.price': { fontSize: '28px', fontWeight: 700 },
    '@media (max-width: 600px)': { padding: '12px' },
  };
  return (
    <article css={css}>
      <h1>{json.name}</h1>
      <div class='price'>{() => `$${(json.price * qty()).toFixed(2)}`}</div>
      <button onClick={() => setQty(qty() + 1)}>One more</button>
    </article>
  );
};
```

A few things are worth noticing:

- **The component function runs once.** `qty` is tied to the one text node that shows the price, so a click updates that node and nothing else. There is no diffing and no re-rendering of the component.
- **The server waits for the data.** On the server, `fetchData` calls the API inside the same process, without a network request, so the HTML that arrives already contains the product, its title and its styles. Search engines and slow phones get a finished page.
- **Styles live next to the markup.** The `css` object supports nesting, media queries and `&:hover`, and it is turned into a class on the server. There is no CSS library and no unstyled flash. The details are in [CSS-in-JS in lupine.js](https://uuware.github.io/lupine.js/en/articles/css-in-js-lupine.js).
- **No compiler of its own.** TSX is bundled by esbuild. Reactivity is explicit: write a function where something should follow a signal.

If you have used SolidJS, this will feel familiar. The difference is what comes around it: the server, the apps and everything else below. How Lupine's rendering on the server compares with Next.js and Angular is in [SSR compared](https://uuware.github.io/lupine.js/en/articles/ssr-comparison).

## The server: one Node.js process, many sites

`lupine.api` is the back end, and it is more than a router:

- **Several apps in one server.** Each request is matched to an app by its domain, and every app has its own API, files, data folder and database. One small VPS can serve your product site, your blog and your app's API together.
- **HTTPS per domain**, with certificates reloaded without a restart.
- **One worker per CPU core**, with a primary process that restarts a worker that dies.
- **Databases**: SQLite by default, or MySQL, MariaDB, SQL Server and Oracle, chosen per app in `.env`.
- **WebSocket rooms that span all workers**: `WsRooms.publish()` reaches everyone in a room, whichever worker holds their socket.
- **Sessions, login guards, rate limits and security headers** are there from the start.

And then there is the **admin console**, at `/admin` of every app:

![The admin console of lupine.api: dashboard, tables, SQL, release](/lupine.js/assets/doc/intro/admin.png)

From the browser you can look at your tables, run SQL, make and restore backups, read the logs, see the state of the server, manage access tokens, and **release a new version**: the console on your computer sends the new build to the server, and its workers load it without a restart. Your own admin pages plug into the same menu. For a small team this replaces a surprising amount of tooling.

## The apps: native controls, from the same TSX

Move from the browser to a phone and the code still looks the same: signals, TSX, the same components. Under it, `<View>` becomes a `UIView` on iOS, an Android view, an `NSView` on macOS, a box painted with Direct2D on Windows, or a `div` on the web. The JavaScript engine (Hermes or QuickJS) is built into the app, so a release build is **4 to 6 MB**, with nothing to install next to it.

![The templates on macOS, Windows, the web, iOS and Android](/lupine.js/assets/doc/intro/apps.png)

Two targets were added recently and deserve a mention:

- **HarmonyOS NEXT.** Huawei's newest phones no longer run Android apps, and there are already more than 100 million of them. Lupine builds a native HarmonyOS app from the same code ([the story](https://uuware.github.io/lupine.js/en/articles/harmonyos-next)).
- **Mini programs.** The same app opens as a WeChat mini program, a Douyin mini program or a WeChat mini game ([the story](https://uuware.github.io/lupine.js/en/articles/mini-programs)).

The details of the native side (why there is no bridge, the five shells, binary sizes and frame rates on real devices) are in [One codebase, five platforms](https://uuware.github.io/lupine.js/en/articles/lupine-native-5-platforms).

## 200+ components, on every platform

`lupine.native.components` is where most of the time goes when you build an app, and it is large. It has forms and validation, date and time pickers, sheets, dialogs and toasts, data tables, Kanban boards, Gantt charts, calendars, charts, chat bubbles, a signature pad and QR codes. Each one is written once in TSX and drawn with native controls on each platform. Each comes in light and dark themes, and it is tested on iOS, Android, macOS, Windows and the web.

![Some of the 200+ components](/lupine.js/assets/doc/intro/components.png)

They work in web pages too, so the same date picker serves your site and your app. Every component can be tried in the browser at [the demo page](https://uuware.github.io/lupine.js/demo), and the [components tour](https://uuware.github.io/lupine.js/en/articles/components-tour) shows them with the code that makes them.

## Editors and documentation, included

Some things only a browser does well, and `lupine.web.components` covers the heavy ones:

- **HEditor**, a rich text editor;
- **IEditor**, an image editor with crop, rotate, draw and text;
- **PEditor**, which reads and annotates PDF files in the page.

![The image editor and the PDF editor of lupine.web.components](/lupine.js/assets/doc/intro/editors.png)

Each one runs as a full app on its own: [Lupine Image Editor](https://uuware.github.io/lupine-image-editor/) and [Lupine PDF Editor](https://uuware.github.io/lupine-pdf-editor/).

**lupine.press** turns a folder of Markdown into a documentation site, with a home page, a sidebar, a table of contents, several languages, and light and dark themes. Because it is Lupine, the same Markdown also builds as an app for phones and desktops. The [lupine.js documentation](https://uuware.github.io/lupine.js/) itself is made with it.

## Working with it

A few things make day-to-day work pleasant:

- **Save a file and the browser reloads.** `npm run dev` rebuilds the site and the server and reloads the page.
- **Hot reload on a real phone.** `lupine-native dev` reloads the app on a real iPhone or Android phone **0.6 to 0.9 seconds** after you save, with QuickJS ([how and where the seconds go](https://uuware.github.io/lupine.js/en/articles/hot-reload)).
- **Tests that drive the real app.** `lupine-native test` taps, types and checks the native controls on each platform and takes screenshots. Almost every app screenshot in this article was taken by those tests.
- **Five targets from one Mac.** iOS, Android, macOS, Windows (cross-compiled, run with Wine or in a VM) and the web. Android and Windows can also be built in Docker.
- **Protect your code with one flag.** `--aot` compiles the whole app to machine code instead of shipping readable JavaScript ([what that protects, and the price](https://uuware.github.io/lupine.js/en/articles/js-machine-code)).

## Start from an app that already works

`create-lupine` gives you a project that already runs on every platform, with its server:

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev        # the site and its server: http://localhost:11080
npm run run-mac    # the app; also run-ios, run-android, run-exe
```

![The templates of create-lupine](/lupine.js/assets/doc/intro/templates.png)

- **fullstack-starter**: accounts, an API with a database, the admin console, and the app;
- **fullstack-note**: notes kept on the server, with sign-in, tabs and a side menu;
- **responsive-starter**: an app with tabs or a side menu, notes on the device, finance and small tools;
- **doc-starter**: documentation from Markdown, as a site, as GitHub Pages and as an app;
- **cv-starter**: your CV in several languages, as a site and an app.

Each template is also a GitHub repository with its pages live, so you can click through before you install anything. The [Lupine Notes and Tools](https://uuware.github.io/lupine-notes-and-tools/) app is a bigger example: notes, a diary, finance records and small tools, with the data on the device or in your own cloud storage.

## Is it for you?

Lupine.js is a small project with a small team, and it does not have React's ecosystem or its stack of answered questions. If you need a specific React library, or a large team that already knows Next.js, that matters.

It fits well when:

- you are one developer or a small team that has to ship a site, an API **and** apps, and cannot keep six stacks fresh;
- you care about size: a 7 KB page and a 5 MB app;
- you want the source of everything to be readable TypeScript you can step into, with no compiler magic and no hidden runtime;
- you want to reach Chinese platforms (HarmonyOS, WeChat, Douyin) without a second code base.

## Try it

- **GitHub**: [github.com/uuware/lupine.js](https://github.com/uuware/lupine.js). A star helps more than you would think.
- **Documentation**: [uuware.github.io/lupine.js](https://uuware.github.io/lupine.js/), starting with the [quick start](https://uuware.github.io/lupine.js/en/guide/quick-start).
- **Your first app**: `npx create-lupine@latest my-app`.

If you build something with it, or something annoys you, open an issue. We read every one of them.
