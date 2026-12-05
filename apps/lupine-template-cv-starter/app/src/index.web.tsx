import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

/** The app follows the address: the address bar shows its page (/en/01-experience/index), the buttons of the browser go back and forward. */
export const followAddress = (base?: string) => router.followUrl(base ? { paths: true, base } : undefined);

/** The app as a page of the site (web/src/index.tsx: pageRouter.use('*', AppPage, { keep: true })); in the browser it follows the address. */
export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};

// A page without the site: lupine-native web starts it in document.body; the page for GitHub Pages
// (web/src/lupine-template-cv-starter) in its folder.
export const start = (container: HTMLElement, base?: string) => {
  const stop = followAddress(base);
  const dispose = runApp(App, container);
  return () => {
    dispose();
    stop();
  };
};
