import '../styles/global.css';
import '../styles/app.css';

import { bindRouter, PageRouter, bindTheme, setDefaultPageTitle, bindAppGlobalStyle } from 'lupine.web';
// the primitives of lupine.native.core in the pages (the browser, and the server that renders them)
import 'lupine.native.core/web';
import 'lupine.native.core/web/server';
import { addLnTexts, lnZhHans } from 'lupine.native.components';
import { DemoPage } from 'lupine.web.components/demo';
import { bindPressData, PressPage, pressThemes, setPressSubDir } from 'lupine.press';

import { baseCss } from '../styles/base-css';
import { markdownConfig } from '../markdown-built/markdown-config';

bindTheme('light', pressThemes);
bindAppGlobalStyle('comm-css', baseCss, false, true);
setDefaultPageTitle('Lupine.js Doc');

bindPressData(markdownConfig);
setPressSubDir('/lupine.js');
addLnTexts({ 'zh-Hans': lnZhHans });

const pageRouter = new PageRouter();
pageRouter.setSubDir('/lupine.js');
pageRouter.use('/demo', DemoPage);
pageRouter.use('*', PressPage);

bindRouter(pageRouter);
