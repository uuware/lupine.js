# lupine.core

What [lupine.web](https://www.npmjs.com/package/lupine.web) and lupine.native share: signals and plain helpers, for browsers, Node and native apps (no DOM, no Node, no native code; only the subpath `lupine.core/dom-value` is for the DOM).

An app doesn't import it itself: `lupine.web` and `lupine.native.core` pass all of it on.

```ts
import { createSignal, createMemo, createEffect } from 'lupine.web'; // or 'lupine.native.core'

const [count, setCount] = createSignal(0);
const double = createMemo(() => count() * 2);
createEffect(() => console.log(count(), double()));
setCount(1);
```

- **Signals**, modelled on SolidJS: `createSignal`, `createMemo`, `createEffect`, `onMount`, `onCleanup`, `untrack`, `flush`, `createRoot`. A write is seen by reads at once; effects run together in the next microtask.
- **Helpers**: `DateUtils`, `deepMerge` (safe against `__proto__`), `encodeHtml`, `formatBytes`, `pathUtils`, `Base62`, `uniqueIdGenerator`, `Logger`, `SimpleStorage`, `sanitizeSvgContent`.

MIT. Part of [lupine.js](https://github.com/uuware/lupine.js).
