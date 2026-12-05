import './styles/global.css';
import './styles/app.css';

import { bindRouter, PageRouter, bindTheme, setDefaultPageTitle, bindAppGlobalStyle } from 'lupine.web';
import { DemoPage } from 'lupine.web.components/demo';
// the primitives of lupine.native.core in the pages (the browser, and the server that renders them)
import 'lupine.native.core/web';
import 'lupine.native.core/web/server';
import { addLnTexts, lnZhHans } from 'lupine.native.components';
import { bindPressData, PressPage, pressThemes } from 'lupine.press';
import { markdownConfig } from './markdown-built/markdown-config';

import { baseCss } from './styles/base-css';

bindTheme('light', pressThemes);
bindAppGlobalStyle('comm-css', baseCss, false, true);
setDefaultPageTitle('Lupine.js Doc');

bindPressData(markdownConfig);

// /demo: the examples of lupine.native.components (the same as in apps/native-demo) and of lupine.web.components (the
// editors, the PDF viewer)
addLnTexts({ 'zh-Hans': lnZhHans });

const pageRouter = new PageRouter();
pageRouter.use('/demo', DemoPage);
pageRouter.use('*', PressPage);

bindRouter(pageRouter);
