import { onCleanup, serverRequest, View } from 'lupine.native.core';
import { router } from 'lupine.native.components';
import { runApp } from 'lupine.native.core/web';
import { App } from './app';

/** The app follows the address: the address bar shows its page (/me), and the buttons of the browser go back and forward in it. */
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
export const start = (container: HTMLElement) => runApp(AppPage, container);
