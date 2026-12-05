---
title: Lupine Notes & Tools
description: Diary, finance, to-dos, habits and a focus timer in the browser, with the data in your own cloud storage.
---

# Lupine Notes & Tools

Diaries, money and habits are personal data, and they usually end up on the servers of several different apps. Lupine Notes & Tools keeps them together in one web app that has no server of its own: the data stays in the browser, or goes straight from the browser to a cloud storage that you choose. It is an open-source example app made with lupine.js.

<img src="/lupine.js/assets/notes-cover.png" width="240" alt="Lupine Notes & Tools">

- Live demo: [uuware.github.io/lupine-notes-and-tools](https://uuware.github.io/lupine-notes-and-tools/)
- Source: [github.com/uuware/lupine-notes-and-tools](https://github.com/uuware/lupine-notes-and-tools)

## Notes and finance

<img src="/lupine.js/assets/notes-diary.png" width="240" alt="The diary"> <img src="/lupine.js/assets/notes-finance.png" width="240" alt="Finance">

- **Diary**: notes of the day and ideas.
- **Finance**: income and expenses.

## Tools

<img src="/lupine.js/assets/notes-tools.png" width="240" alt="The tools">

- **To-do**: a list with titles, descriptions of several lines, done or open.
- **Habit tracker**: a calendar like the contribution graph of GitHub, with the current streak.
- **Focus timer**: a timer with animations (an hourglass, a candle, incense). It keeps the screen on with the Wake Lock API of the browser, and can be paused and reset.
- **Days matter**: the days until or since a date, once or every month or year.

<img src="/lupine.js/assets/notes-study.png" width="240" alt="The focus timer"> <img src="/lupine.js/assets/notes-stydy2.png" width="240" alt="The focus timer, another theme">

## Your data, your storage

<img src="/lupine.js/assets/notes-cloud.png" width="240" alt="Cloud storage settings">

The app talks to the storage directly from the browser; no server of ours is in between.

| Storage | |
| --- | --- |
| The browser | the default: the data stays on this device |
| A GitHub repository | with a token, the data is a file in your private repository, with its history |
| Dropbox, Google Drive | sign-in with OAuth, the data is synced between your devices |

As long as your storage exists, the data is yours, whatever happens to the app.

## As an app for five platforms

Lupine Notes & Tools is a web app. For an app with notes, finance and tools on iOS, Android, macOS, Windows and the web, start from the template `responsive-starter` of create-lupine (notes on the device, finance, tools, settings with themes and languages), or `fullstack-note` for notes kept on a server with sign-in:

<img src="/lupine.js/assets/doc/templates/responsive-starter-ios-3-notes.png" width="200" alt="responsive-starter on iOS: notes"> <img src="/lupine.js/assets/doc/templates/responsive-starter-android-8-finance.png" width="200" alt="responsive-starter on Android: finance"> <img src="/lupine.js/assets/doc/templates/responsive-starter-ios-14-drawer.png" width="200" alt="responsive-starter on iOS: the side menu">

See [Templates](../guide/templates).
