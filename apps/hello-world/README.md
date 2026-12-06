# hello-world

The smallest app of lupine.web: a counter, made in the browser only (without the router of lupine.web the server sends `index.html` as it is; the templates (`apps/lupine-template-*`) have pages that the server renders first). 7.1 KB compressed; `node apps/native-bench/scripts/web.mjs` measures it and builds it into `dist/hello-world` (open its `index.html`).

| Part | Where |
| --- | --- |
| the page | `web/src/index.tsx`, `web/src/index.html` |
| the app for the server | `lupine.json`: no `apiEntryPoint`, so lupine-build gives it one that serves its files |

In the server of the repository: `hello-world` in `APPS` of `.env`, `npm run dev`, then `http://hello-world.app.localhost:<HTTP_PORT>/`.

For a project of your own use `npx create-lupine`.
