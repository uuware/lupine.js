// first: it installs what the browser offers (storage), which the controls (the theme) and the app read when they start
import { runApp } from 'lupine.native.core/web';
import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { App } from './app';

export { App };

/** The app follows the address: the address bar shows its page, the buttons of the browser go back and forward in it. */
export const followAddress = () => router.followUrl();

/** The app as the page of the site (web/src/index.tsx: pageRouter.use('*', AppPage, { keep: true })). */
export const AppPage = () => {
  if (!serverRequest()) onCleanup(followAddress());
  return (
    <View style={{ height: '100%' }}>
      <App />
    </View>
  );
};

// lupine-native web without the site's server
export const start = (container: HTMLElement) => {
  const stop = followAddress();
  const dispose = runApp(App, container);
  return () => {
    dispose();
    stop();
  };
};
