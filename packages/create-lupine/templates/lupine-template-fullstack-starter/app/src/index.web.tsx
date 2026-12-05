import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

/** The app follows the address: the address bar shows its page (/story/3), and the buttons of the browser go back and forward in it. */
export const followAddress = () => router.followUrl();

/** The app as a page of the site (web/src/index.tsx: in the frame of a router); in the browser it follows the address. */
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
