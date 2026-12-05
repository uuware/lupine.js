// lupine.native.core/web first: the storage of the browser, which the controls read when they start
import { runApp } from 'lupine.native.core/web';
import { router } from 'lupine.native.components';
import { App } from '../../../app/src/index.web';

// The copy for GitHub Pages (https://uuware.github.io/lupine-template-responsive-starter/): the app alone, without a
// server. The address bar follows its pages under the folder of the project; 404.html sends an address that GitHub
// doesn't have back to this page (?redirect=), and the router opens it. The server of the site only loads this file,
// so the app starts in the browser.
if (typeof document === 'object') {
  router.followUrl({ paths: true, base: '/lupine-template-responsive-starter' });
  runApp(App, document.querySelector('.lupine-root') as HTMLElement);
}
