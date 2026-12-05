import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { runApp } from 'lupine.native.core/web';
import { App, parts, setPart } from './home';

/**
 * The app follows the address: #components opens that part; the back button of the browser goes back to the menu.
 * lupine-kept: the site (lupine.web keep) shows the app again, a link (/) or the back button from a page of the site.
 */
export const followAddress = () => {
  const open = () => setPart(parts.some((p) => p.id === location.hash.slice(1)) ? location.hash.slice(1) : '');
  window.addEventListener('hashchange', open);
  window.addEventListener('lupine-kept', open);
  open();
  // ?checks: the checks of the 3D part in the browser, to see that they are right
  if (location.search === '?checks') import('./three/in-browser').then((m) => m.run());
  // ?test#components: the tests of the examples in the browser (?test=forms,pickers: some groups)
  const test = /[?&]test(?:=([\w,-]+))?/.exec(location.search);
  if (test) import('./components/in-browser').then((m) => m.run(test[1]?.split(',')));
  return () => {
    window.removeEventListener('hashchange', open);
    window.removeEventListener('lupine-kept', open);
  };
};

/**
 * The app as a page of the site (web/src/index.tsx: pageRouter.use('*', AppPage, { keep: true })); in the browser it follows the address. The
 * server renders the menu (the part is in #..., which it doesn't get).
 */
export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};

// The web version without the site: lupine-native web starts it in document.body. (The page of the site, web/src/index.tsx,
// has the app as a component.)
export const start = (container: HTMLElement) => {
  const stop = followAddress();
  const dispose = runApp(App, container);
  return () => {
    dispose();
    stop();
  };
};
