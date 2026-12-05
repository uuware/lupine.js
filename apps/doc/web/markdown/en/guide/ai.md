---
title: Working with AI
---

# Working with AI assistants

Models know React, not lupine.js. Left alone, they write hooks, `{count()}` and `className`, and use `document` in native code. Every project made by `create-lupine` has a skill that tells them how lupine.js works:

```text
.agents/skills/lupine-framework/
  SKILL.md                     the rules that matter most, which package for what
  references/
    reactivity-and-state.md    signals, lifecycle, lists, forms, refs (web and native)
    styling-and-themes.md      CSS-in-JS, & class names, themes, dark mode (web)
    navigation-and-routing.md  router, parameters, SSR, environment (web)
    mobile-interactions.md     action sheets, dialogs, the back button (web on phones)
    icon-handling.md           icons
    native-apps.md             native components, styles, navigation, platform functions, tests, lupine-native
    backend-api.md             API modules, databases, SSR, admin console
```

`SKILL.md` is short; the assistant reads a reference when the task needs it.

## What it teaches

- State is a signal; a component function runs once; no hooks, no dependency arrays.
- Pass a function, not its result: `{count}` or `{() => count() + 1}`, never `{count()}`.
- Which package to import from: `lupine.web` in web pages, `lupine.native.core` and `lupine.native.components` in apps (no DOM there), `lupine.api` on the server.
- CSS-in-JS with `&`, theme variables instead of fixed colors, the rules of SSR.
- The `lupine-native` commands to build, run and test apps.
- To read the code around a change first and to change only what was asked.

## Using it

**Assistants that load skills from `.agents/skills`** find it by themselves: they read `SKILL.md` when a task is about lupine.js code.

**Claude Code** loads skills from `.claude/skills`. Link the folder there once:

```bash
mkdir -p .claude/skills
ln -s ../../.agents/skills/lupine-framework .claude/skills/lupine-framework
```

(On Windows, copy the folder instead.)

**Other assistants**: ask them to read the skill first, for example:

> Read `.agents/skills/lupine-framework/SKILL.md` first. Then add a settings page to the app with a theme switch and a language picker.

Or put that first sentence into the file with standing instructions that your assistant reads (such as `AGENTS.md`).

## Tips

- Name the platform: "a page of the site (lupine.web)" or "a screen of the app (lupine.native)". The rules differ: CSS-in-JS and HTML elements on the web, `View`, `Text` and style objects in apps.
- Let it run the tests of the app after a change: `npx lupine-native test macos --app=my-app`.
- The skill in your project is the one of the `create-lupine` version that made it. The newest one is in the repository, in [`.agents/skills/lupine-framework`](https://github.com/uuware/lupine.js/tree/main/.agents/skills/lupine-framework); copy it over yours to update it. `--update-version` doesn't change it.
