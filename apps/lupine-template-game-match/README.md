# Tile Match

A tile match game as a WeChat mini game, a WeChat or Douyin mini program, and an app for iOS, Android, macOS, Windows and the web. Tiles lie in layers; a tile with nothing on it goes into the tray, three alike leave it, and a full tray (seven places) loses the level. There are helpers (undo, shuffle, move three tiles out of the tray), levels with stars, a challenge of the day that is the same for everybody, and "share to keep going" when the tray is full.

Every level can be solved: the pictures are dealt along a way to take the tiles away, so luck never makes a level impossible.

| Part | |
| --- | --- |
| `app/src/game.config.ts` | the game: name, colors, the pictures (an emoji or a short text, with the color of the edge), the size of the tray, how many alike leave it, how often each helper can be used, the stars, the challenge of the day, the text that is shared. Texts are one string or `{ en, zh }` |
| `app/src/levels.json` | the levels: the layers from the bottom up, as pictures of rows (`#` a tile, `.` none), how many pictures, and `mix` (3 easy to 9 hard: how far apart alike tiles may lie) |
| `app/src/rules.ts` | the rules, without anything on the screen: dealing, taking a tile, the tray, the helpers, the stars, and a solver. Change it for another game of the kind (pairs, merging …) |
| `app/src/pages/` | the home page, the levels, the level itself (`play.tsx`: the stack on a canvas, the tray, the helpers), how to play |
| `app/src/locales/` | the Chinese texts (English is in the code). The settings pages come with `lupine.native.components/game` in their languages |

A layer that is one tile wider or narrower than the one below it lies half a tile apart; layers of the same size lie exactly on each other. A level with a number of tiles that isn't a multiple of three loses the last tiles of its top layer.

## The mini game and the mini programs

```bash
npm run native -- minigame --app=lupine-template-game-match --appid=<AppID> --open   # WeChat DevTools, as a mini game
npm run native -- test minigame --app=lupine-template-game-match --appid=<AppID>     # app/src/index.test.tsx in the simulator
npm run native -- weapp    --app=lupine-template-game-match --appid=<AppID> --open   # as a mini program
npm run native -- douyin   --app=lupine-template-game-match --appid=<AppID> --open   # Douyin DevTools
```

The projects are in `dist/native/lupine-template-game-match-app/<target>`. Pass the AppID on the command line, so it stays out of the repository. A mini game shares at once; in a mini program "share to keep going" asks the player to use the ··· menu at the top right. The simulator of the DevTools has no canvas in a mini program (a mini game has): test a mini program on a phone (`test weapp --device`).

## The apps

```bash
npm run native -- macos   --app=lupine-template-game-match --run
npm run native -- ios     --app=lupine-template-game-match --run
npm run native -- android --app=lupine-template-game-match --run
npm run native -- web     --app=lupine-template-game-match --watch   # the game alone, as a static page
npm run native -- test macos --app=lupine-template-game-match
```

## Before it goes out

- Your own name, prefix, pictures and levels in `game.config.ts` and `levels.json`; the links of the settings (`links`: privacy, terms, support).
- WeChat and Douyin: a mini game needs a category, and in mainland China a game with in-app purchases needs a license (版号); what an account of a person (个人主体) may publish differs from a company's. The rules change: read the platform's own pages before the upload.
- The icon and the splash: `lupineNative.icon` and `lupineNative.splash` in `app/package.json`.

See [Mini programs and mini games](https://uuware.github.io/lupine.js/en/native/mini-programs).
