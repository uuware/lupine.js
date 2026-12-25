# Changelog

## 1.1.10 — 2026-12-26

- Games: a sound that is described by tones is played from a buffer from the second time on, and so are the notes of songs. A sound of many tones took 10 ms of a slow phone each time it was played, and left dozens of nodes to be collected. Noise is made once, not for every drum and splash.
- Games: what `store.getJson` returns is parsed once while a page is made, not at every read, and `createProgress` sorts the solved levels once. A page whose rows each asked how far one is took seconds on a slow phone. Don't change the object you get; the new `store.copyJson` gives one of your own.
- Games in 3D open faster: `roundBox`, `paintTogether` and three's own loops over points (moving a geometry, the sphere around it, normals, `toNonIndexed`) run as plain loops, 5 to 14 times as fast on engines without a JIT, with the same results. `paintTogether(parts, { indexed: true })` keeps shared corners once: less for the graphics card to do. `joinParts` is new: the same with attributes of your own for the points of each part.
- Games: songs are planned 1.2 s ahead instead of 0.35 s, so a page that takes long to make leaves no hole in them, and the app wakes 4 times a second for them instead of 12.
- `ThreeView`: with `spread` a world is made over several frames, shaders and textures as well, instead of all before the next picture; `waiting` is shown meanwhile, and `make` may be a `function*`.
- `game/stage`: pages with a stage open faster: the colors of its pictures are multiplied by their alpha in C++. In JavaScript that was 300 to 500 ms of a computer, nine tenths of the time in which such a page opened.
- `Pages`: what lies under a page that is still in its place is hidden (its layout, its state and its scroll positions stay), and seen again before that page moves. What moves in a covered page is no longer drawn for nobody. Not on the web.
- `StageView` and `ThreeView`: when a picture took more than 35 ms, what moves is computed in several steps of that length at most. Stiff springs grew without end on a phone with fewer than 10 to 25 pictures in a second, until everything had flown out of the view.
- `ThreeView`: `frame(dt, more)` of a world is told how many steps follow for the same picture. What is only worked out to be seen can wait for the last one (`more` is 0); before, a device that was late did all of it two or three times for one picture and fell further behind.

## 1.1.9 — 2026-12-23

- Games have many more parts, each with an import of its own; what isn't imported isn't in the app:
  - `game/logic` (runs in Node too): rules with undo and replay (`createPlay`), solvers (`solve`, `solveDeep`, `countSolutions`), bots that measure levels (`winRate`, `playout`, `greedyBot`), `packNumbers`, `createNearby`, `loadAll` with progress, overlaps, easing and springs; boards and random numbers as before.
  - `game/view`: pan and zoom, effects on a canvas (`createEffects`), `countUp`, loops with a `speed`; loops, tweens, undo, dragging as before.
  - `game/physics`: bodies in 2D, the same numbers on every platform.
  - `game/stage`: a 2D stage on the graphics card, thousands of sprites in few draw calls; `Shader`: a rectangle colored by a small program of your own (liquid, fire, fog); `Direct`: what the game draws itself with WebGL, at its place between the others.
  - `game/sound`: sounds described by a few numbers and a player for scores.
  - `game/three`: a view, crowds, labels, cameras, light and bodies for three.js (an optional peer dependency).
  - `StageView` and `ThreeView` draw fewer pixels on phones whose graphics card is too slow for all of them, step by step; what lies over them stays sharp. `sharp` switches it off, `fps` limits the pictures in a second (30 for a scene behind the buttons of a first page).
- `lupine.native.components/game` exports what it did, and everything of `game/logic` and `game/view`. Its `createSounds` takes `tones`, sounds of your own.
- `game/stage`: a class of an app that extends `Node` may have a field `order` of its own; the stage kept something under that name.
- New `lupine.native.components/game/world` (rules, no drawing) and `game/world/view3` (three.js): an engine for games in which one walks through a large land seen from above, hunts, gathers and crafts; a theme of data makes a game of it. It is still growing and may change; see its README.
- `settings` of a game: groups of rows that only this game has, on its page of settings.

## 1.1.8 — 2026-12-22

- Links of `Markdown` open only `http(s)`, `mailto`, `tel`, `sms` and the schemes of `allowLinkSchemes`, on phones too (`onLink` replaces it).
- `OTP` with `secure`: the field under the boxes hides its text too (keyboards don't learn it, screen readers don't read it).
- `MaskInput` on HarmonyOS keeps the characters that the mask adds.
- `createAnchor`: no error after its page is left.

## 1.1.7 — 2026-12-20

- New `DecoLine`: a moving decorative line (under a title, between sections) in many kinds: neon, laser, heartbeat, notes, lights, stripes, ribbon, twist, rope, dotted waves, `dots-symbol` (any symbol such as ♥ or ★ with a glow) and more. Any colors and height. It stops in the background and stays still when the system asks for less motion.
- New gradient tools: `GradientEditor`, `editGradient` and `pickGradient` (bottom sheets), `parseGradient` and `gradientCss`.
- `Route.load` and `PageTab.load`: a page loads its data before it is shown. The current page stays (touches stopped) with a bar at the top after 150 ms; the last navigation wins and back cancels. Also `router.loading`, `cancelLoad`, `onLoadError` (with Retry) and prefetch.
- Router: an address with a slash at the end (`/en/about/`) opens the page `/en/about`, as static hosts such as GitHub Pages send it.
- Mini games: the header of the game screens sits in the row of the platform's capsule button.

## 1.1.6 — 2026-12-19

- New `SeekBar`: a progress bar that grows thicker under the finger (`onMove` while dragging, `onSeek` on release).
- New `Marquee`: a line of text that scrolls only when it doesn't fit; the edges can fade.
- `Pulse`, `Spin`, `TextWave`, `Shimmer`, `LoadingSpinner`, skeletons and spinning icons now use the `repeat` prop of lupine.native.core, so they run without JavaScript in each frame.
- `openWindow` and `FloatingWindow` have `modal`: the pages behind are dimmed and can't be touched.
- Router: a tab with `query: true` shows an address with a query (`/?tag=js`) as its own page over the tabs; the server-rendered page gets the query too.
- `Paging` and `Table`: `jump` (a "Go to page" box) and `pageSizes`.
- `Markdown`: pictures with a width, pictures side by side, and `<sub>`.
- `setThemePref(name, false)` shows a theme without saving the choice (a preview).
- `formUpload` shows the server's error message, and knows more file types (Office, OpenDocument, CSV, Markdown).
- Mini programs: the tab bar shows (a `ScrollView` with `flexBasis: 'auto'` is sized to its content).

## 1.1.5 — 2026-12-13

- New components: `Filters`, `EventCalendar`, `Gantt`, `Kanban`, `Attachment`, `FileTypeIcon`, `PhoneInput`, `EmojiPicker`, `Questionnaire`, `Trace` and more, with Chinese and Japanese texts.
- `Cropper`: move the frame, resize it by its corners, `keepAspect`, and zoom with two fingers or a trackpad.
- `Stars`: slide along the stars to rate.
- `TextField`: floating label that sits on the border; `showError={false}` hides the error text.
- `Calendar`: a badge sits at the top right of its day.
- Filled icons: a closed shape inside another is a hole, and the lines inside the outline are cut out.
- An example for every exported component.

## 1.1.4 — 2026-12-12

- Many new components, with examples and tests: actions, autocomplete, chat, code block, date range, display, draw pad, effects, index bar, OTP input, picture, players, structure, text display, upload, and more charts and inputs.
- Uses the new icon names of lupine.core 1.1.3.

## 1.1.3 — 2026-12-06

- `Calendar`: `onMonthChange(year, month)`, and `marked` is read again when the signals it reads change.

## 1.1.2 — 2026-12-06

- First 1.x release: themes, texts in several languages, pages, sheets, dialogs and controls for lupine native apps (iOS, Android, macOS, Windows and the web).
- Took over most components of lupine.components: `showProgress`, `Paging` with page sizes, `Stars`, `Carousel` with data and a gap, and more.

Earlier versions: see the git history.
