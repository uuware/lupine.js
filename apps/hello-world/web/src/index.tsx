// The smallest page of lupine.web: what it costs at least (apps/native-bench/scripts/web.mjs measures it). Only made in
// the browser: without the router (bindRouter) the server sends index.html as it is. A page that the server renders
// first is in apps/native-starter/web/src/index.tsx.
import { createSignal, isFrontEnd, mountInnerComponent } from 'lupine.web';

const Hello = () => {
  const [count, setCount] = createSignal(0);
  return (
    <div>
      <h1>Hello World</h1>
      <button onClick={() => setCount(count() + 1)}>count: {count}</button>
    </div>
  );
};

// An app normally uses PageRouter (bindRouter), so that the server renders the page first. This one only shows the
// size of the smallest app with the core of lupine.js, so it is made in the simplest way.
// The server loads this file, too (it looks for the router), and has no page.
if (isFrontEnd()) mountInnerComponent('.lupine-root', <Hello />);
