import { withWeb } from './app-services';
import * as web from './web-parts';
import { View } from './components';
import type { ViewProps } from './components';
import { VNode, VNODE } from './jsx';
import { Platform } from './platform';

export interface HtmlProps extends Pick<ViewProps, 'style' | 'testID'> {
  /** the html; its scripts run (only html that the app or its developer trusts: never a text of users) */
  html: string;
}

/**
 * Html as it is, on the web only (an ad, the widget of another site); the apps and mini programs show an empty box.
 * The page rendered by the server has the box; the html comes in the browser.
 */
export const Html = /* @__PURE__ */ withWeb(web.addHtml, ({ html, ...props }: HtmlProps): VNode =>
  Platform.OS === 'web' ? ({ type: 'html.view', native: true, $$typeof: VNODE, props: { ...props, markup: html } } as any) : View(props as ViewProps),
);
