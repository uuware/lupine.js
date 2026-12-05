import { VNode } from '../jsx';
import type { PageProps } from './page-props';

// a page: a component, async or not
export type PageRouterCallback = (props: PageProps) => Promise<VNode<any> | null> | VNode<any> | null;

/** The last argument of use(path, ...handlers, options). */
export type PageRouterOptions = {
  /**
   * The page is made once and stays, such as an app that follows the address itself: for another address of the same
   * route it isn't made again; another route hides it, and coming back shows it again. Default false. For the routes of
   * the router of bindRouter (not inside a frame page).
   */
  keep?: boolean;
};

export type PageRouterData = {
  path: string;
  handler: (PageRouterCallback | IPageRouter)[];
  parameterVariables: string[];
  parameterLength: number;
  // keep: the key of the page in the document (data-keep)
  keep?: string;
};

export type FramePageProps = {
  component: (placeholderClassname: string, vnode: VNode<any>) => Promise<VNode<any>>;
  placeholderClassname: string;
};

export type PageRouteResultProps = {
  // Matched VNode to render or mount
  vnode?: VNode<any> | null;
  // Indicates if the component has already been mounted locally into the framePage placeholder
  frameMounted?: boolean;
  // Indicates if no route matched (404)
  routeNotFound?: boolean;
  // the vnode is a page that stays (PageRouterOptions.keep): its key
  keep?: string;
  // a page that stays is in the document already: it is only shown again
  kept?: string;
};

export interface IPageRouter {
  handleRoute(url: string, props: PageProps, renderPartPage: boolean): Promise<PageRouteResultProps>;
  setFilter?(filter: PageRouterCallback): void;
  setSubDir?(subDir: string): void;
  setFramePage?(framePage: FramePageProps): void;
  use?(path: string, ...handler: (PageRouterCallback | IPageRouter | PageRouterOptions)[]): void;
}
