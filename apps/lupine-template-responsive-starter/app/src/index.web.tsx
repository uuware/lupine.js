// first: it installs what the browser offers (storage), which the controls (the theme) and the app read when they start
import { runApp } from 'lupine.native.core/web';
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { App } from './app';

// the copy for GitHub Pages (web/src/lupine-template-responsive-starter) has it as a component
export { App };

/** The app follows the address: the address bar shows its page (/mine), and the buttons of the browser go back and forward in it. */
export const followAddress = () => router.followUrl();

/** The app as a page of the site (web/src/index.tsx: pageRouter.use('*', AppPage, { keep: true })); in the browser it follows the address. */
export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};

// The web version without the site: lupine-native web starts it in document.body.
export const start = (container: HTMLElement) => {
  const stop = followAddress();
  const dispose = runApp(App, container);
  return () => {
    dispose();
    stop();
  };
};
