import { bindRouter, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
// the primitives of the app in the page that the server renders
import 'lupine.native.core/web/server';

// The page of the site is the app (app/), the web version of the same app that runs on iOS, Android, macOS and
// Windows, in the same bundle: the server renders the page of the address (search engines see the text). keep: the app
// is made once and stays; when the address changes (its own pages, the back button, a link of the site) it follows the
// address itself. Pages of the site itself go into pageRouter before it. The admin pages (/admin) are an entry of their
// own: web/src/admin (lupine.json).

setDefaultPageTitle('Lupine Full-stack Starter');

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
