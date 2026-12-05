import { native } from './api';
import { Platform } from './platform';
import { withWeb } from './app-services';
import * as web from './web-parts';

/**
 * The localStorage of a web address in the WebView of this app, for an app that was a web app in a shell before:
 * 'https://localhost' (Capacitor on Android), 'capacitor://localhost' (on iOS). It is empty if there has never been one.
 * On the web: that of the page, without what storage keeps there.
 */
export const readWebStorage = /* @__PURE__ */ withWeb(web.addWebStorage, async (origin: string): Promise<{ [key: string]: string }> =>
  /^(android|ios|web)$/.test(Platform.OS) ? JSON.parse((await native.call('webStorage.read', origin)) || '{}') : {});
