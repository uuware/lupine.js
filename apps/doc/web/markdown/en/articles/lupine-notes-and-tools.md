---
title: Lupine Notes & Tools
description: Notes, a diary, finance records and small tools in one app for iOS, Android, macOS, Windows and the web, with the data on the device or in your own cloud storage. Moved from Capacitor and Electron to lupine.native.
---

# Lupine Notes & Tools

Notes, diaries, money and habits are personal data, and they usually end up on the servers of several different apps. Lupine Notes & Tools keeps them together in one app with no server of its own: the data stays on the device, or goes straight to a GitHub repository, Dropbox or Google Drive of yours. It runs on iOS, Android, macOS, Windows and the web, and it is an open-source example app made with lupine.js.

<img src="/lupine.js/assets/doc/notes/macos-9-diary-list.png" width="640" alt="Lupine Notes on macOS: the diary">

- Live demo (the web version): [uuware.github.io/lupine-notes-and-tools](https://uuware.github.io/lupine-notes-and-tools/)
- Source: [github.com/uuware/lupine-notes-and-tools](https://github.com/uuware/lupine-notes-and-tools)

## From a web app in a shell to native

The first version was a web app. On phones it ran in Capacitor, on desktops in Electron, in both cases as a page in a web view. The current version is written again with `lupine.native`: the same TSX drives the controls of each platform, and the web version is built from the same code.

- **Small.** The app is 4.6 MB on iOS and 5.7 MB on macOS, its JavaScript engine included; no browser comes with it.
- **The system's own parts.** Files go to the documents folder of the app, the tokens of the cloud storage to the keychain of the system (Keychain, Android Keystore, Windows data protection), sharing and the focus timer's "keep the screen on" use the system's functions.
- **Nothing lost.** On the first start after the update, the app takes over the data and settings of the first version on Android, iOS and the web; the backups of the first version can be read too.

How signals, styles and components work on every platform is in [Signals, styles and components](cross-platform-app); the native side in depth, in [Lupine.js Native: five platforms in depth](lupine-native-5-platforms).

## Notes, diary and finance

<img src="/lupine.js/assets/doc/notes/ios-4-notes-detail.png" width="200" alt="A note on iOS"> <img src="/lupine.js/assets/doc/notes/ios-34-diary-again.png" width="200" alt="The diary on iOS, dark theme"> <img src="/lupine.js/assets/doc/notes/android-16-finance-list.png" width="196" alt="Finance on Android">

- **Notes**: a title, the text and a color; sorted by hand, shared with the system's share sheet, searched.
- **Diary**: one calendar with the days that have entries, this month, this year or all of them.
- **Finance**: records with several amounts and remarks each, the totals of a day and of the list shown.

Lists are swiped left to delete, and every part has its own search with the last searches.

## Tools

<img src="/lupine.js/assets/doc/notes/ios-26-tools-focus.png" width="200" alt="The focus timer on iOS"> <img src="/lupine.js/assets/doc/notes/android-24-tools-habit.png" width="196" alt="A habit on Android"> <img src="/lupine.js/assets/doc/notes/ios-25-tools-days.png" width="200" alt="Days that matter on iOS">

- **Focus timer**: the time runs out in an hourglass, a candle or a stick of incense; the screen stays on while it runs.
- **Habits**: a check-in a day on a calendar, with the days in a row.
- **Days that matter**: the days until or since a date, once or every month or year.
- **To-dos**: a title and a text of several lines, done or open.

## Your data, your storage

<img src="/lupine.js/assets/doc/notes/android-29-mine-cloud.png" width="196" alt="Cloud sync settings on Android"> <img src="/lupine.js/assets/doc/notes/ios-31-mine-settings-chinese.png" width="200" alt="Settings in Chinese, dark theme">

The app talks to the storage directly; no server of ours is in between.

| Storage | |
| --- | --- |
| This device | the default: files in the documents folder of the app; in the browser, its own storage |
| A GitHub repository | a fine-grained token for one repository: the data are files there, with their history |
| Dropbox | the key of your Dropbox app and a refresh token |
| Google Drive | a client id, secret and refresh token, and a folder |

Mine > Cloud sync chooses the place, tests the settings and can copy the data to the new place. Mine > Backup writes everything into one JSON file and reads it back. As long as your storage exists, the data is yours, whatever happens to the app. Themes (light, dark and more) and languages (English, Chinese) are in the settings.

## How it is made

| | |
| --- | --- |
| `app/` | the app: `src/app.tsx` the frame and the routes, `src/data` the data, `src/pages/<part>` the pages of notes, diary, finance, tools and mine |
| `web/` | the page of the site, rendered on the server: the web version of the app, and the copy for GitHub Pages |
| no `api/` | there is no server of its own; the default server of lupine-build serves the web version |

- **Data as signals.** Each list (notes, diary, finance, tools) is a signal; a page shows it and changes with it. Saving writes the list and the changed item as files, a short moment later and in order, file by file.
- **One interface for four places.** The device, GitHub, Dropbox and Google Drive each read, write and remove a file by its path; switching the place changes nothing else.
- **Tested on every platform.** The tests write, edit, swipe, search and delete in every part, switch the theme and the language, and restart the app to see that the data is still there: 322 checks on iOS, Android and macOS each. They also take the pictures on this page.

The whole app is about 4,700 lines of TypeScript, tests included.

<img src="/lupine.js/assets/doc/notes/windows-23-tools-list.png" width="320" alt="Lupine Notes on Windows: tools"> <img src="/lupine.js/assets/doc/notes/web-1-notes.png" width="320" alt="Lupine Notes in the browser">

## Try it

```bash
git clone https://github.com/uuware/lupine-notes-and-tools.git
cd lupine-notes-and-tools
npm install
cp .env-sample .env     # then fill in the keys
npm run dev             # the web version, http://localhost:11080
npm run run-mac         # or run-ios, run-android, run-exe
```

For an app of your own with notes and settings, the template `responsive-starter` of create-lupine is a smaller start: see [Templates](../guide/templates).
