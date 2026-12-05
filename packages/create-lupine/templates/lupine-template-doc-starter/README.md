# Doc Starter

A documentation site from Markdown files, one code base for the web, iOS, Android, macOS and Windows: a sidebar from the folders, several languages (`app/markdown/en`, `app/markdown/zh`), light and dark themes. The server renders each page (search engines see the text), and the same app can be published to GitHub Pages. A template of `npx create-lupine` (`doc-starter`).

[Live demo](https://uuware.github.io/lupine-template-doc-starter/) · [Repository](https://github.com/uuware/lupine-template-doc-starter)

<!-- screenshots macos=1 windows=2 web=/ ios=2,3 android=4,5 -->
<table>
  <tr><th>macOS</th><th>Windows</th><th>Web</th></tr>
  <tr><td><a href="docs/macos-1-home.png"><img src="docs/macos-1-home.png" width="253" alt="macOS"></a></td><td><a href="docs/windows-2-page.png"><img src="docs/windows-2-page.png" width="253" alt="Windows"></a></td><td><a href="docs/web-1.png"><img src="docs/web-1.png" width="253" alt="Web"></a></td></tr>
</table>
<table>
  <tr><th colspan="2">iOS</th><th colspan="2">Android</th></tr>
  <tr><td><a href="docs/ios-2-page.png"><img src="docs/ios-2-page.png" width="183" alt="iOS"></a></td><td><a href="docs/ios-3-sidebar.png"><img src="docs/ios-3-sidebar.png" width="183" alt="iOS"></a></td><td><a href="docs/android-4-chinese.png"><img src="docs/android-4-chinese.png" width="183" alt="Android"></a></td><td><a href="docs/android-5-dark.png"><img src="docs/android-5-dark.png" width="183" alt="Android"></a></td></tr>
</table>
<!-- /screenshots -->

| Folder | |
| --- | --- |
| `app/markdown` | the pages. `index.md` lists the languages; `<lang>/index.md` has the title, `nav`, `sidebar`, `github-link` and the home page (`layout: home`, `hero`, `features`) |
| `app/src` | the app: `PressApp` of `lupine.press/native` with the pages that the build makes of the markdown (`app/src/markdown-built`, don't edit) |
| `web/` | the page of the site, with the app in it; `web/src/lupine-template-doc-starter` is the page for GitHub Pages |
| `lupine.json` | what `npm run dev` builds; `"nativeApp": "app"` for the apps |
| no `api/` | the server is the default one of lupine-build: the web files and the pages rendered on the server. For routes of your own add `api/src/index.ts` and `"apiEntryPoint"` in `lupine.json` (as in the fullstack templates) |

In a project of create-lupine (and in the repository of this template) the same is in the scripts: `npm run run-mac`, `run-ios`, `run-android`, `run-exe`; `build-android` (the apk for the store), `bump` (the next version), `icons` (the icons of the site from the icon of the app), `release` (a folder for the server).

```bash
npm run dev                                                    # the site, see the address it prints
npm run native -- macos   --app=lupine-template-doc-starter --run
npm run native -- ios     --app=lupine-template-doc-starter --run
npm run native -- android --app=lupine-template-doc-starter --run
npm run native -- windows --app=lupine-template-doc-starter --run
npm run native -- test macos --app=lupine-template-doc-starter   # its tests (app/src/index.test.tsx)
```

GitHub Pages: `npm run build`, then `npm run cp-docs` copies the page to `docs/`; in the settings of the repository, Pages from the `docs` folder. The folder of the page in `web/src` and the paths in its `index.tsx`, `index.html`, `404.html` and in `lupine.json` are the name of the repository: rename them to yours.
