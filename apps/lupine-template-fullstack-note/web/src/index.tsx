import { bindRouter, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
// the primitives of the app in the page that the server renders
import 'lupine.native.core/web/server';

// The page of the site is the app (apps/lupine-template-fullstack-note/app), in the same bundle. Pages of the site itself
// go into pageRouter before it, such as pageRouter.use('/note/:id', NotePage). keep: the app is made once and stays; when
// the address changes (its own pages, the back button) it follows the address itself.
// The app calls the API of this site (/api, api/src/service) with the cookie of the session.

setDefaultPageTitle('Lupine Notes');

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
