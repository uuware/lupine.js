# create-lupine

Creates a new [lupine.js](https://github.com/uuware/lupine.js) project: an app for the web, iOS, Android, macOS and Windows from one code base (lupine.native), with its web site and server (lupine.web, lupine.api).

```bash
npx create-lupine@latest my-app
cd my-app
npm install
npm run dev                                    # the site, http://localhost:11080
npm run native -- macos --app=my-app --run     # the app: ios, android, windows, web; test macos
```

Templates to choose from:

| Template | |
| --- | --- |
| `doc-starter` | documentation from Markdown: sidebar, languages, themes; the server renders the pages; for GitHub Pages too |
| `cv-starter` | a CV from Markdown, in several languages; for GitHub Pages too |
| `responsive-starter-tabs`, `responsive-starter-sidemenu` | an app with tabs or a side menu: notes kept on the device, finance, tools, settings with themes and languages |
| `fullstack-note` | an app with tabs, a side menu, settings, themes and languages, sign-in and notes kept on the server (an API with a database) |
| `fullstack-starter` | the app with accounts (sign-in, codes by email, registration) talking to an API with a database, and an admin site |
| `cms-starter` | a site whose pages are made in a designer (lupine.cms), with data and flows; the same pages as an app |

A project has the app in `apps/my-app/app`, the page of the site in `apps/my-app/web` and, in the fullstack and CMS templates, the server in `apps/my-app/api` (the others use the default server of lupine-build); see the README in `apps/my-app`. An app that calls the server gets its address from `WEB.API_BASE_URL` of `.env.mobile`: `npm run native -- android --app=my-app --release --env=.env.mobile`. The apps for phones and desktops need their tools (Xcode, Android Studio, Visual Studio): `npx lupine-native doctor` tells what is missing. See [Getting started](https://uuware.github.io/lupine.js/en/native/started).

`npx create-lupine --update-version` brings the lupine packages of an existing project up to date.

`npx create-lupine --add-app <name>`, in the folder of a project, adds one more app from a template (`apps/<name>`, with its scripts `npm run <name>:run-mac` ...) and prints what to add to `.env` (`APPS`, `DOMAINS:<name>`); `.env` itself isn't changed.

The scripts of a new project: `npm run run-mac`, `run-ios`, `run-android`, `run-exe` (build and start the app), `build-android` (the apk for the store), `build-ios` and `upload-ios` (the .ipa for the App Store and TestFlight), `open-ios` and `open-android` (the project in Xcode / Android Studio), `bump` (the next version), `icons` (the icons of the site from the icon of the app), `release` (a folder for the server in `dist/release/<name>`).

MIT.
