# Lupine.js Core Routing & Rendering Flow Architecture Guide

This document captures the rationale behind architectural refactors and design patterns for the Lupine.js Router and Component State Engine. Use it as a guide to avoid pitfalls when modifying Core systems.

## Router handlers are components

All middleware and route handlers are executed in the same way during pathfinding (`page-router.ts` `callHandle`), by the function that also runs components:

```typescript
export const evaluateComponent = async (fn: (props: any) => any, props: any): Promise<any>;
```

It is used in two places: `page-router.ts` (handlers and `pageRouter.filter`) and `render-component.ts` (`renderComponentAsync`).

1. It creates an owner for the component and calls the function inside it, so `createEffect`, `createMemo`, `onMount` and `onCleanup` (before the first `await`) belong to the component.
2. It awaits the result, so components and handlers can be async.
3. If the component has something to dispose, `attachOwner` ties the owner to what was rendered: an element, or two comments around anything else. Effects start when that is in the page (`bindSignals`), and the owner is disposed when it is removed (`callUnload`).

## Signals (`lupine.core`, `core/bind-signal.ts`)

- `lupine.core/src/signal.ts` has no imports and no platform globals: lupine.web and lupine.native share it. Neither exports it again: apps import signals from `lupine.core`.
- `{fn}` in JSX becomes a `Fragment` with `_content` (`dynamicNode`), rendered between `<!--[id]-->` and `<!--/[id]-->`. A function as an attribute becomes a binding on the element.
- A binding tracks from the moment it is rendered to html, so no change is lost before the element exists.
- Text is written in place; nodes are mounted between the comments, the latest value wins. `For` (`core/control-flow.ts`) keeps rows by identity of their items.
- In SSR (`setServerMode`) values are read once and nothing subscribes.
- Only elements can have a `ref`, which is a function that gets the element once that is in the page (before `onMount`). Content that changes is a signal.
- `css` is an object (styles of the element, which gets an id as a class), the id of a global style, or both in an array. `&` in class names of the element and below becomes each of these ids (`scope`); content of signals and rows keep the scope of their place (`_lj.scope`).

## Rules for Future Maintenance

1. **Refs belong to elements**: a `ref` given to a function component is only a prop; the component has to pass it on to an element. The scope of a component (effects, cleanups) does not depend on refs: it works whatever the component returns.
2. **Fail-Closed Security**: Any `Filter` exceptions safely bubble off into a `null` cascade or trapped fallback routing, preventing authentication fail-opens.

---

# lupine.cms

`packages/lupine.cms` (the old designer in `lupine.api/admin/cms` and the processes of `lupine.api` are gone). `README.md` of the package shows how an app uses it; the template `apps/lupine-template-cms-starter` is a whole site.

- `src/shared`: what the server, the site, the apps and the designer share, without platform code: the page document (`model.ts`, `SCHEMA_VERSION`, `migrateDoc` in `migrate.ts`, `validateDoc` in `validate.ts`), expressions (`expr.ts`: parsed, never `eval`), values and texts in languages (`values.ts`), addresses (`routes.ts`), collections and their checks (`collections.ts`), flows (`flows.ts`, `checkFlow`), the export format (`bundle.ts`), CSV (`csv.ts`).
- `src/blocks`: the blocks (`defineBlock` in `registry.ts`): fields, slots, defaults, `render` with the primitives of lupine.native.core, so a block is the same on the web (SSR), in the apps and in mini programs. No DOM there.
- `src/render`: a document to nodes (`render.tsx`), actions of events (`actions.ts`), the client of the server and the offline copy (`client.ts`), `CmsApp` / `CmsView` (`view.tsx`).
- `src/api`: the server (lupine.api): `CmsApi` routes (`index.ts`), pages, drafts, revisions, schedules (`store.ts`), collections and records (`collections.ts`), flows and their actions (`flows.ts`, `flow-actions.ts`), media, export / import (`bundle.ts`). The tables are made by `db.ts` (`ready` per database).
- `src/designer`: the designer and the panels in the admin (lupine.web, `@jsxImportSource lupine.web`); it talks to the canvas (`src/canvas`, a page of the site in an iframe) through `canvas/protocol.ts`.
- `src/templates`: sample pages, page templates, generated pages of a collection (`crud.ts`), the starter site (`starter.ts`).

Rules:

1. A change to the shape of a document raises `SCHEMA_VERSION` and adds a step to `migrateDoc`; a block whose fields change raises its `version` and gives `migrate`.
2. Everything a page, a form or a flow sends is checked on the server again (`validateDoc`, `checkRecord`, `checkFlow`, the access rules of the collection); the designer's checks are only for the editor.
3. Work that more than one process of the server could do at once (seeding a new site, schedules, the queue of flows) claims it in the database first (`onceAcrossProcesses`, conditional updates), never with a variable of one process.
4. Tests: `npm test` in `packages/lupine.cms` (node:test with sqlite in memory). Type checks: `npx tsc -p <absolute path>/packages/lupine.cms/tsconfig.json --noEmit` and the same for `src/designer/tsconfig.json`.
