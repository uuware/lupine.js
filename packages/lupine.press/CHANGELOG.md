# Changelog

## 1.3.4 — 2026-12-13

- Fewer dependencies: lupine.press no longer depends on lupine.api, gray-matter or marked.
- **Upgrade:** `parseMarkdown` is removed. lupine-build turns the markdown into pages; if you called `parseMarkdown` yourself, use `marked` and `gray-matter` directly.

## 1.3.3 — 2026-12-12

- `lupine.press/native` uses the new icon names of lupine.core 1.1.3.
- Depends on the new versions of the other lupine packages (lupine.core 1.1.3, lupine.web 1.3.3, lupine.web.components 1.3.3).

## 1.3.2 — 2026-12-06

- Fix: the front matter of each language's `index.md` (title, nav, sidebar) is found again.

## 1.3.1 — 2026-12-06

- First 1.x release.
- New `lupine.press/native`: the same markdown site as an app for iOS, Android, macOS, Windows and the web (`PressApp`), with lupine.native.core and lupine.native.components as optional peers.
- Themes come from lupine.web.
- **Upgrade:** lupine.components is replaced. Import `bindRouter`, `PageRouter`, `bindTheme`, `bindLang` and `setDefaultPageTitle` from lupine.web, and install lupine.web.components.

Earlier versions: see the git history.
