// lupine.native.core/web first: the storage of the browser, which the controls read when they start
import { runApp } from 'lupine.native.core/web';
import { router, Toast } from 'lupine.native.components';
import { App } from '../../../app/src/app';
import { messageOf, setNoServer } from '../../../app/src/shell/api';

// The copy for GitHub Pages (https://uuware.github.io/lupine-template-fullstack-note/): the app alone, a static page
// without the server, so sign-in and notes only say that (setNoServer). The address bar follows its pages under the
// folder of the project; 404.html sends an address that GitHub doesn't have back to this page (?redirect=), and the
// router opens it. The server of the site only loads this file, so the app starts in the browser.
if (typeof document === 'object') {
  setNoServer();
  router.followUrl({ paths: true, base: '/lupine-template-fullstack-note' });
  runApp(App, document.querySelector('.lupine-root') as HTMLElement);
  setTimeout(() => Toast.info(messageOf({ status: 'error', code: 'no_server' }), 6000), 800);
}
