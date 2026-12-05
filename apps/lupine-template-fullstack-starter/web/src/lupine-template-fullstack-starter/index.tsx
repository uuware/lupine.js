// lupine.native.core/web first: the storage of the browser, which the controls read when they start
import { runApp } from 'lupine.native.core/web';
import { router, Toast } from 'lupine.native.components';
import { App } from '../../../app/src/app';
import { noServerText, setNoServer } from '../../../app/src/shell/api';

// The copy for GitHub Pages (https://uuware.github.io/lupine-template-fullstack-starter/): the app alone, a static page
// without the server, so what needs the API only says that (setNoServer); the admin pages are not in it. The address
// bar follows its pages under the folder of the project; 404.html sends an address that GitHub doesn't have back to
// this page (?redirect=), and the router opens it. The server of the site only loads this file, so the app starts in
// the browser.
if (typeof document === 'object') {
  setNoServer();
  router.followUrl({ paths: true, base: '/lupine-template-fullstack-starter' });
  runApp(App, document.querySelector('.lupine-root') as HTMLElement);
  setTimeout(() => Toast.info(noServerText(), 6000), 800);
}
