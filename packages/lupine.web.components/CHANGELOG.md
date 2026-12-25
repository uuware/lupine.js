# Changelog

## 1.3.4 — 2026-12-22

- The HTML editor: `getHtml` returns cleaned html too (what was pasted or dropped into the page). Links may not be `data:` pages.
- HEditor has no code in attributes any more, so it works on pages with a strict Content-Security-Policy.

## 1.3.3 — 2026-12-12

- The HTML, image and PDF editors use the new icon names of lupine.core 1.1.3.
- Depends on lupine.core 1.1.3, lupine.web 1.3.3, lupine.native.core 1.1.5 and lupine.native.components 1.1.4.

## 1.3.2 — 2026-12-06

- First release under this name. lupine.web.components keeps what only a web page has: editors for HTML, images and PDF, a PDF viewer, canvas drawing and `createDragUtil`.
- The editors draw their icons as inline SVG (`iconHtml`) from `lupine.core/icons`; no icon font needed.
- New `lupine.web.components/demo` (`DemoPage`, `webExamples`) uses the example browser of lupine.native.components instead of its own demo system.
- **Upgrade:** this package replaces lupine.components. `Icon`, `Redirect` and the themes are now in lupine.web. Buttons, dialogs, action sheets, menus, tabs, forms, pickers, charts, the carousel, `showProgress`, `Paging`, `Stars` and the app frames moved to lupine.native.components.

Earlier versions: see the git history.
