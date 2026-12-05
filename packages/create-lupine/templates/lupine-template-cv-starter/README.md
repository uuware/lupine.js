# CV Starter

A CV written in Markdown, one code base for the web, iOS, Android, macOS and Windows: several languages (`app/markdown/en`, `app/markdown/zh`), light and dark themes, its parts in a sidebar. The server renders each page, and the same app can be published to GitHub Pages. A template of `npx create-lupine` (`cv-starter`).

[Live demo](https://uuware.github.io/lupine-template-cv-starter/) · [Repository](https://github.com/uuware/lupine-template-cv-starter)

<!-- screenshots macos=1 windows=2 web=/ ios=1,3 android=2,4 -->
<table>
  <tr><th>macOS</th><th>Windows</th><th>Web</th></tr>
  <tr><td><a href="docs/macos-1-cv.png"><img src="docs/macos-1-cv.png" width="253" alt="macOS"></a></td><td><a href="docs/windows-2-experience.png"><img src="docs/windows-2-experience.png" width="253" alt="Windows"></a></td><td><a href="docs/web-1.png"><img src="docs/web-1.png" width="253" alt="Web"></a></td></tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr><td><a href="docs/ios-1-cv.png"><img src="docs/ios-1-cv.png" width="183" alt="iOS"></a></td><td><a href="docs/ios-3-chinese.png"><img src="docs/ios-3-chinese.png" width="183" alt="iOS"></a></td><td><a href="docs/android-2-experience.png"><img src="docs/android-2-experience.png" width="183" alt="Android"></a></td><td><a href="docs/android-4-dark.png"><img src="docs/android-4-dark.png" width="183" alt="Android"></a></td></tr>
</table>
<!-- /screenshots -->

| Folder | |
| --- | --- |
| `app/markdown` | the CV. `index.md` lists the languages; `<lang>/index.md` is the first page and has the title and the `sidebar` of the other parts (`01-experience` ...) |
| `app/src` | the app: `PressApp` of `lupine.press/native` with the pages that the build makes of the markdown (`app/src/markdown-built`, don't edit) |
| `web/` | the page of the site, with the app in it; `web/src/lupine-template-cv-starter` is the page for GitHub Pages |
| `lupine.json` | what `npm run dev` builds; `"nativeApp": "app"` for the apps |
| no `api/` | the server is the default one of lupine-build: the web files and the pages rendered on the server. For routes of your own add `api/src/index.ts` and `"apiEntryPoint"` in `lupine.json` (as in the fullstack templates) |

In a project of create-lupine (and in the repository of this template) the same is in the scripts: `npm run run-mac`, `run-ios`, `run-android`, `run-exe`; `build-android` (the apk for the store), `bump` (the next version), `icons` (the icons of the site from the icon of the app), `release` (a folder for the server).

```bash
npm run dev                                                   # the site, see the address it prints
npm run native -- macos   --app=lupine-template-cv-starter --run
npm run native -- ios     --app=lupine-template-cv-starter --run
npm run native -- android --app=lupine-template-cv-starter --run
npm run native -- windows --app=lupine-template-cv-starter --run
npm run native -- test macos --app=lupine-template-cv-starter   # its tests (app/src/index.test.tsx)
```

GitHub Pages: `npm run build`, then `npm run cp-docs` copies the page to `docs/`; in the settings of the repository, Pages from the `docs` folder. The folder of the page in `web/src` and the paths in its `index.tsx`, `index.html`, `404.html` and in `lupine.json` are the name of the repository: rename them to yours.
