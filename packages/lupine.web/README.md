# lupine.web

The web front end of [lupine.js](https://github.com/uuware/lupine.js): TSX, signals, a router, CSS-in-JS, themes and server-side rendering, without a virtual DOM. The smallest page is 7.1 KB compressed.

```tsx
import { createSignal, mountInnerComponent } from 'lupine.web';

const Counter = () => {
  const [count, setCount] = createSignal(0);
  return (
    <button css={{ padding: '8px 16px', '&:hover': { color: 'red' } }} onClick={() => setCount(count() + 1)}>
      count: {count}
    </button>
  );
};

mountInnerComponent(document.body, <Counter />);
```

- **Signals**: a component runs once; `{count}` connects the signal to that one text. No re-rendering of components, no dependency arrays.
- **CSS-in-JS**: `css={...}` with nesting (`&:hover`, `.child`), media queries and themes; scoped to the component, rendered on the server too.
- **Router**: `PageRouter` with parameters, nested routers, page frames and filters (guards).
- **SSR**: with [lupine.api](https://www.npmjs.com/package/lupine.api) the pages are rendered on the server (title, meta, styles) and taken over in the browser.
- **Small**: no dependencies but [lupine.core](https://www.npmjs.com/package/lupine.core); what isn't used is left out.

Components: [lupine.web.components](https://www.npmjs.com/package/lupine.web.components). Documentation: https://uuware.github.io/lupine.js/

MIT.
