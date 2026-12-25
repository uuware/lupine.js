# Changelog

## 1.3.6 — 2026-12-22

- `isSafeRedirectUrl` refuses addresses with control characters or `\`: `/<tab>/other.site` is another site to a browser.
- With lupine.core 1.1.7: `style` and `css` leave out values that hold more than one value, and `srcdoc` is set with `dangerouslySetSrcdoc`.

## 1.3.5 — 2026-12-19

- When the theme changes, pages of the same site shown in iframes follow it (their CSS variables and their own `updateTheme` event). An iframe with `data-own-theme` keeps its own theme.
- Themes set `--color-scheme` (`light` or `dark`). With `color-scheme: var(--color-scheme)` the browser's own controls (selects, checkboxes, scroll bars, date pickers) match the theme.

## 1.3.4 — 2026-12-13

- A filled `Icon` is drawn as a negative: the lines inside the outline are cut out, and a closed shape inside another one is a hole.
- Only the `light` and `dark` themes are built in. Make another one with `deriveWebTheme(name, { bg, text })`.
- No peer dependency on `jsx-runtime` any more.
- **Upgrade:** the sample theme `lightGreen` is gone. If you used it, define it yourself with `deriveWebTheme`.

## 1.3.3 — 2026-12-12

- `Icon` takes the same props as the `Icon` of lupine.native.components: named sizes (`xs` to `xl`, see `iconSizes`), line weights (`thin`, `regular`, `bold`), `fill`, `duotone`, `gradient`, `rotate`, `flipH`, `flipV`, `glow`, `shadow`, `frame` and `badge`.
- `Icon` animations: `spin`, `pulse`, `beat`, `beatFade`, `fade`, `bounce`, `shake`, `wiggle`, `ring`, `flip` and `rays`. They stay still when the system asks for less motion.
- New `IconStack`: icons on top of each other, each placed in the center or a corner.
- Uses the larger icon set of lupine.core 1.1.3 (some icon names changed; see its changelog).

## 1.3.2 — 2026-12-06

- No code changes (README fix; released with the other packages).

## 1.3.1 — 2026-12-06

- First 1.x release. lupine.web now sits on lupine.core: signals (`createSignal`), one renderer, i18n, helpers and themes are shared with lupine.native.
- `Icon`, `Redirect` and the themes are now in lupine.web.
- Smaller bundles.
- **Upgrade:** lupine.components is replaced. Import the router, `bindTheme`, `bindLang`, `Icon` and `Redirect` from lupine.web. Web-only components (editors, PDF, canvas) are in lupine.web.components; the other components are in lupine.native.components.

Earlier versions: see the git history.
