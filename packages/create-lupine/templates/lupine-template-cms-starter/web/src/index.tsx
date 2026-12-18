import { bindRouter, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
// the primitives of the app in the page that the server renders
import 'lupine.native.core/web/server';

// Every address is a page of the CMS, rendered by the server first (search engines see the text, other languages at
// /en/...), then the app follows the address in the browser. The designer is in the admin (/admin).
setDefaultPageTitle('Lupine CMS');

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
