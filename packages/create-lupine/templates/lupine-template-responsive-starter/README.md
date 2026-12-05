# Responsive Starter

An app that feels like a phone app and works on desktops, too: notes kept on the device with search, editing, colors and drag to sort, finance, tools, a "Mine" page with settings (themes, languages, the menu), about and premium pages. One code base for iOS, Android, macOS, Windows and the web (lupine.native), and a web site that serves it with the pages rendered on the server. A template of `npx create-lupine` (`responsive-starter-tabs`, `responsive-starter-sidemenu`).

[Live demo](https://uuware.github.io/lupine-template-responsive-starter/) · [Repository](https://github.com/uuware/lupine-template-responsive-starter)

<!-- screenshots macos=3 windows=8 web=/ ios=3,14 android=8,11 -->
<table>
  <tr><th>macOS</th><th>Windows</th><th>Web</th></tr>
  <tr><td><a href="docs/macos-3-notes.png"><img src="docs/macos-3-notes.png" width="253" alt="macOS"></a></td><td><a href="docs/windows-8-finance.png"><img src="docs/windows-8-finance.png" width="253" alt="Windows"></a></td><td><a href="docs/web-1.png"><img src="docs/web-1.png" width="253" alt="Web"></a></td></tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr><td><a href="docs/ios-3-notes.png"><img src="docs/ios-3-notes.png" width="183" alt="iOS"></a></td><td><a href="docs/ios-14-drawer.png"><img src="docs/ios-14-drawer.png" width="183" alt="iOS"></a></td><td><a href="docs/android-8-finance.png"><img src="docs/android-8-finance.png" width="183" alt="Android"></a></td><td><a href="docs/android-11-dark.png"><img src="docs/android-11-dark.png" width="183" alt="Android"></a></td></tr>
</table>
<!-- /screenshots -->

| Folder | |
| --- | --- |
| `app/` | the app (`app/package.json`: `lupineNative`): `src/app.tsx` the frame and the routes, `src/pages` the pages, `src/shell` the menu, the data on the device (`store.ts`), the texts (`texts.ts`, `locales/`) |
| `web/` | the page of the site: imports the web version of the app (one bundle) and keeps it in the frame of its router; `web/src/lupine-template-responsive-starter/` is the copy for GitHub Pages (the app alone, `404.html` sends other addresses back to it) |
| `lupine.json` | what `npm run dev` builds; `"nativeApp": "app"` gives the build the settings of lupine.native |
| no `api/` | the server is the default one of lupine-build: the web files and the pages rendered on the server. For routes of your own add `api/src/index.ts` and `"apiEntryPoint"` in `lupine.json` (as in the fullstack templates) |

## Two layouts

`const DEFAULT_LAYOUT = 'tabs';` in `app/src/app.tsx`, and Settings > Menu on the device:

- `tabs`: a tab bar at the bottom on phones, a column on the left on wide windows.
- `sidemenu`: a menu button in the header and a drawer on phones, the same menu as a column on wide windows.

## Commands

In a project of create-lupine (and in the repository of this template) the same is in the scripts: `npm run run-mac`, `run-ios`, `run-android`, `run-exe`; `build-android` (the apk for the store), `bump` (the next version), `icons` (the icons of the site from the icon of the app), `release` (a folder for the server).

```bash
npm run native -- macos   --app=apps/lupine-template-responsive-starter --run
npm run native -- ios     --app=apps/lupine-template-responsive-starter --run
npm run native -- android --app=apps/lupine-template-responsive-starter --run
npm run native -- windows --app=apps/lupine-template-responsive-starter --run
npm run native -- web     --app=apps/lupine-template-responsive-starter --watch   # a static page, without the server
npm run native -- test macos --app=apps/lupine-template-responsive-starter        # its tests (app/src/index.test.tsx)
```

The builds go to `dist/native/<name of app/package.json>/<platform>` (`nativeOut` of `lupine.json`). Name and id of the app: `lupineNative` in `app/package.json`.

The site: `npm run dev` with `lupine-template-responsive-starter` in `APPS` of `.env`. The address bar follows the pages of the app (`/mine`, `/note/1`), and the back button of the browser goes back in it. The server renders the page of the address with the theme and the language of the cookies; the notes are in the browser, so they appear when the app starts there.

Texts: `t('notes.empty', 'No notes yet')` in the code, the other languages in `app/src/shell/locales`. Icons: `lupine.core/icons`, the app's own in `app/src/shell/icons.ts`.

See [Getting started](https://uuware.github.io/lupine.js/en/native/started). For a web site with sign-in and an admin area see `lupine-template-fullstack-starter`.
