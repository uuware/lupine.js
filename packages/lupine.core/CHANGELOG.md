# Changelog

## 1.1.7 — 2026-12-22

- `renderToHtml`: the css of the primitives of lupine.native can't end its `<style>`, whatever a value holds.
- Addresses in attributes: `data:` only as a picture (and as `src` or `poster` also svg, sounds, videos), never a page or xml. `data`, `poster`, `ping` and `background` are checked too.
- The browser renderer checks tag names as the server does.
- `css` and `style`: a value that would add rules or declarations of its own (`red; position: fixed`) is left out with a warning, on the server and in css props. `;` and `{}` in quotes and brackets are fine.
- `srcdoc` of an `<iframe>` is refused as a normal attribute; `dangerouslySetSrcdoc` sets it.
- `sanitizeSvgContent(svg, { inline: true })` for an SVG of others that goes into a page: without `<style>`, classes and positions.
- **Upgrade:** `srcdoc={html}` becomes `dangerouslySetSrcdoc={html}` (with `sandbox` when the text is not yours).

## 1.1.6 — 2026-12-20

- New `setHeadHtml(key, html)`: puts markup into the `<head>` of the page under a key. On the server it goes into the rendered page. In the browser it replaces the part between its marks, and only when the markup changed. Its scripts run. `undefined` or `''` removes it. Use it only for HTML you trust.

## 1.1.5 — 2026-12-19

- `setLang(code, { keep: false })` switches the language for now without saving it (for example in an admin tool that has its own language).
- More Chinese and Japanese texts for the components.

## 1.1.4 — 2026-12-13

- Filled icons: a closed shape inside another one is now a hole (camera, circle-stop, disc, settings, toggle and more).
- A filled icon is drawn as a negative: the lines inside the outline are cut out. New helpers `iconNegative` and `orientHoles`.
- Chinese and Japanese texts for the new components (filters, event calendar, Gantt, Kanban, attachments, phone input, emoji picker and more).

## 1.1.3 — 2026-12-12

- Many more icons in `lupine.core/icons` (about 530 instead of 105), sorted into categories.
- New `lupine.core/icon-catalog`: the icons by category with words to search by, for an icon browser. Apps that only show icons don't need it.
- Chinese and Japanese texts for the new components.
- **Upgrade:** some icon names changed or were removed. For example `close` is now `x`, `error` is `circleX`, `back` is `chevronLeft`, `edit` is `pencil`, `text` is `type`, `rotate` is `rotateCw`, `restart` is `rotateCcw`, `resize` is `expand`, `external` is `externalLink`, `language` is `languages`, `clearFormat` is `removeFormatting`, `highlight` is `highlighter`, `sliders` is `slidersHorizontal`, `layerUp`/`layerDown` are `bringForward`/`sendBackward`. Also gone: `chat`, `grip`, `help`, `hint`, `logo`, `more`, `paw`, `refresh`, `select`, `sort`, `success`, `tone`, `warning`. Look up the new name in the icon catalog.

## 1.1.2 — 2026-12-06

- First 1.x release: what lupine.web and lupine.native share. Signals, one renderer (`lupine.core/render`) with its HTML hosts (`lupine.core/html`), i18n, themes and plain helpers, for browsers, Node and native apps.
- The icons in one place: `lupine.core/icons` (105 icons, one export each, so a page only bundles the ones it uses).

Earlier versions: see the git history.
