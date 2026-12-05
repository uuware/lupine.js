import { bindRouter, PageRouter, setDefaultPageTitle } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
// the primitives of the app in the page that the server renders
import 'lupine.native.core/web/server';

// The page of the site is the app (apps/native-bench/app), in the same bundle. keep: the app is made once and stays.
// Pages of the site itself go into pageRouter, before the app.

setDefaultPageTitle('Lupine Bench');

const pageRouter = new PageRouter();
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
