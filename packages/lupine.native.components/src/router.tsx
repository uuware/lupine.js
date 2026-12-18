import { Child, For, media, onBack, openURL, Platform, serverRequest, setStatus, setTitle, Show, View } from 'lupine.native.core';
import { createEffect, createMemo, createRoot, createSignal } from 'lupine.core';
import { createSwipeBack } from './swipe-back';
import { col } from './theme';
import { isWide, Str, val } from './ui';

// A stack of pages over a set of tabs.

export interface Route {
  path: string; // '/item/:id', or '*' for any path (params.path)
  page: (params: { [name: string]: string }) => Child;
  /** false: a drag from the left edge doesn't go back */
  swipe?: boolean;
  /** the title (the browser's tab, the page the server renders, the window on desktops) while this page is shown */
  title?: string | ((params: { [name: string]: string }) => string);
}
export interface PageTab {
  path: string;
  /** params: shown as a page of its own (query), the query of its address and path; as the tab, none */
  page: (params?: { [name: string]: string }) => Child;
  /**
   * An address of this tab with a query (/?tag=js, /?q=word) is a page of its own over the tabs, which gets the query as
   * params, as a route does (also when the address is opened, by the server, and by back and forward); the tab without
   * a query stays the tab. Off: the query is left to the page (/?checks), and the tab is shown.
   */
  query?: boolean;
  /** the title while this tab is shown (as Route.title) */
  title?: Str;
}
interface Entry {
  id: number;
  path: string;
}

const [tabSignal, setTab] = createSignal('/');
const [stackSignal, setStack] = createSignal<Entry[]>([]);
const [closing, setClosing] = createSignal<Entry | null>(null);
let tabs: string[] = ['/'];
// tabs whose address with a query is a page of its own (PageTab.query)
let queryTabs: string[] = [];
/** the tab that an address switches to, or null: a page over the tabs (a query of a tab with PageTab.query) */
const tabOf = (path: string): string | null => {
  const [name, query] = path.split('?');
  return tabs.includes(name) && !(query && queryTabs.includes(name)) ? name : null;
};
// While the server renders the page (the web): the page of the address of this request. The signals above belong to
// the module, which all requests share; they stay as they are.
const SERVER_BASE = 'router base';
// the folder of the app on its site in the browser (followUrl's base): the href of links has it
let followBase = '';
const baseNow = (): string => {
  const request = serverRequest();
  return request ? request.data[SERVER_BASE] || '' : followBase;
};
const onServer = (): { tab: string; stack: Entry[] } | undefined => {
  const request = serverRequest();
  if (!request) return undefined;
  const key = `router ${tabs.join(' ')}`;
  if (!request.data[key]) {
    // the app in a folder of its site (followUrl's base): its paths are those without the folder
    const base: string = request.data[SERVER_BASE] || '';
    const [pathname, query] = request.url.split('?');
    const name = base && (pathname === base || pathname.startsWith(`${base}/`)) ? pathname.slice(base.length) || '/' : pathname;
    const url = name + (query ? `?${query}` : '');
    const to = tabOf(url);
    request.data[key] = to !== null ? { tab: to, stack: [] } : { tab: tabs[0] || '/', stack: [{ id: 0, path: url }] };
  }
  return request.data[key];
};
const tab = () => onServer()?.tab ?? tabSignal();
const stack = () => onServer()?.stack ?? stackSignal();
const topPath = () => {
  const top = stack()[stack().length - 1];
  return top ? top.path : tab();
};
const pathMemo = createMemo(topPath);
let tabsKnown = false;
let nextId = 1;
// followUrl: the address to open once the tabs are known
let opening: string | null = null;
const open = (path: string) => {
  const to = tabOf(path);
  return to !== null ? router.navigate(to) : router.push(path);
};

export const router = {
  tab,
  /** the visible path */
  path: (): string => (serverRequest() ? topPath() : pathMemo()),
  canGoBack: () => stack().length > 0,
  push: (to: string, params?: { [name: string]: string | number }) => {
    const path = withQuery(to, params);
    if (tabs.includes(path)) return router.navigate(path);
    setStack((s) => [...s, { id: nextId++, path }]);
  },
  /** switch to a tab */
  navigate: (path: string) => {
    setStack([]);
    setTab(path);
  },
  replace: (to: string, params?: { [name: string]: string | number }) => {
    const path = withQuery(to, params);
    if (tabs.includes(path)) return router.navigate(path);
    setStack((s) => [...s.slice(0, -1), { id: nextId++, path }]);
  },
  back: () => {
    const list = stack();
    const top = list[list.length - 1];
    if (!top) return false;
    if (isWide()) {
      setStack(list.slice(0, -1));
      return true;
    }
    if (closing() === top) return true;
    setClosing(top);
    setTimeout(() => {
      setStack((s) => s.filter((e) => e !== top));
      setClosing(null);
    }, 240);
    return true;
  },
  /**
   * On the web, when the app is the page of a site of lupine.api: the address bar shows the path (/item/1), the back and
   * forward buttons of the browser move in the app, and an address opens its page (the server gives the page for every
   * path). Nothing on other platforms, and nothing on a static page (lupine-native web: no server that knows the paths)
   * unless paths: true. base: the folder of the page on its site (GitHub Pages: '/my-project'); the app's paths stay
   * without it ('/me' is /my-project/me in the address bar). In a page that stays of a site (lupine.web PageRouter keep)
   * it opens the page of a link of the site to the app, too, and the places of the other pages are theirs. Call it once
   * before or after runApp; it returns a function that stops it. While the server renders the page it only takes the
   * base (call it before the app is made, e.g. in the page of the site), so that the page of the address is known.
   */
  followUrl: (options?: { paths?: boolean; base?: string }): (() => void) => {
    // the server renders the page of an address: only the folder of the app (before the router reads the address)
    const request = serverRequest();
    if (request) {
      request.data[SERVER_BASE] = (options?.base || '').replace(/\/+$/, '');
      return () => {};
    }
    const w = globalThis as any;
    if (Platform.OS !== 'web' || !w.history || !w.location) return () => {};
    followBase = (options?.base || '').replace(/\/+$/, '');
    if (!(options?.paths ?? !!w.document?.getElementById('web-env'))) return () => {};
    const base = followBase;
    const pathname = (): string => {
      const p: string = w.location.pathname;
      return base && (p === base || p.startsWith(`${base}/`)) ? p.slice(base.length) || '/' : p;
    };
    const read = () => pathname() + w.location.search;
    const address = (path: string) => (base ? base + (path === '/' ? '/' : path) : path);
    // the 404.html of GitHub Pages sends an address it doesn't have to the page: /my-project/?redirect=/my-project/me
    const redirect = /[?&]redirect=([^&]*)/.exec(w.location.search);
    if (redirect) w.history.replaceState(w.history.state, '', decodeURIComponent(redirect[1]));
    // a query of the page that the router doesn't know (?checks) stays until the path changes
    const shows = (path: string) => {
      const [name, query] = path.split('?');
      return pathname() === name && (!query || w.location.search === `?${query}`);
    };
    // the place in the history of the browser (less is back, more is forward), and the paths at the places
    let index = w.history.state?.lupineNative ?? 0;
    const visited: string[] = [];
    visited[index] = read();
    if (read().split('?')[0] !== '/') {
      if (tabsKnown) open(read());
      else opening = read();
    }
    const stop = createRoot((dispose) => {
      createEffect(() => {
        const path = router.path();
        // not before the address of the page is opened
        if (opening !== null || shows(path)) return;
        // back in the app (its back button): back in the browser, too
        if (index > 0 && visited[index - 1] === path) return w.history.back();
        w.history.pushState({ ...w.history.state, lupineNative: ++index }, '', address(path));
        visited.length = index;
        visited[index] = path;
      });
      return dispose;
    });
    // the path under the page on top: what the back of the app shows
    const under = () => {
      const list = stack();
      return list.length > 1 ? list[list.length - 2].path : tab();
    };
    const follow = (state: { lupineNative?: number } | null | undefined, pushed: boolean) => {
      const path = read();
      if (pushed) {
        // a link of the site (lupine.web) put the address after the last place of the app
        w.history.replaceState({ ...state, lupineNative: ++index }, '', w.location.href);
        visited.length = index;
        visited[index] = path;
        if (!shows(router.path())) open(path);
        return;
      }
      const to = state?.lupineNative ?? 0;
      const back = to < index;
      index = to;
      visited[index] = path;
      if (path === router.path()) return;
      // back to the page under the top one: the app goes back; otherwise it opens the page of the address
      if (!(back && shows(under()) && router.back())) open(path);
    };
    // In a page that stays of a site (lupine.web PageRouter keep): the site says when the page is shown and whether a
    // link pushed the address (lupine-kept); the places of the history between belong to other pages of the site.
    const inKept = () => !!w.document?.querySelector('.lupine-root > [data-keep]');
    const onPop = (e: { state?: { lupineNative?: number } }) => {
      if (!inKept()) follow(e.state, false);
    };
    const onKept = (e: { detail?: { pushed?: boolean } }) => follow(w.history.state, !!e.detail?.pushed);
    w.addEventListener('popstate', onPop);
    w.addEventListener('lupine-kept', onKept);
    return () => {
      stop();
      w.removeEventListener('popstate', onPop);
      w.removeEventListener('lupine-kept', onKept);
    };
  },
};

/** '/play?mode=free' -> '/play', { mode: 'free' } */
const parse = (path: string) => {
  const [name, query] = path.split('?');
  const params: { [name: string]: string } = {};
  if (query) for (const pair of query.split('&')) params[pair.split('=')[0]] = decodeURIComponent(pair.split('=')[1] || '');
  return { name, params };
};
const withQuery = (path: string, params?: { [name: string]: string | number }) =>
  params ? `${path}?${Object.keys(params).map((k) => `${k}=${encodeURIComponent(params[k])}`).join('&')}` : path;

let rendering: Entry | null = null;
let renderingTab = '';
// the page on top of the stack (not the one going away), or null: the tab is shown
const shownEntry = () => {
  const list = stack();
  return (closing() ? list[list.length - 2] : list[list.length - 1]) || null;
};
/** Is this page the one on top? Call it while the page is created. */
/** A link of the app (href of Row, T, Button): a path is a page of the router, an address (https:, mailto: ...) opens outside. */
export const openLink = (href: string) => (/^[a-z][a-z0-9+.-]*:/i.test(href) ? void openURL(href) : router.push(href));
/** href of a primitive: only on the web (an <a href>); a path of the app has the folder of followUrl's base */
export const webHref = (href: string | undefined) => {
  if (Platform.OS !== 'web') return undefined;
  const base = href && href.startsWith('/') && !href.startsWith('//') ? baseNow() : '';
  return base ? base + (href === '/' ? '/' : href) : href;
};

export const useFocused = () => {
  const own = rendering;
  return createMemo(() => shownEntry() === own);
};
/**
 * Is this page (a tab or a page over the tabs) the one that is shown? Call it while the page is created; then
 * createEffect(() => shown() && setTitle(...)) sets something each time it is shown again (a tab is kept).
 */
export const useShown = () => {
  const own = rendering;
  const ownTab = renderingTab;
  return createMemo(() => (own ? shownEntry() === own : !shownEntry() && tab() === ownTab));
};

const match = (routes: Route[], path: string) => {
  const { name, params: query } = parse(path);
  const parts = name.split('/');
  for (const route of routes) {
    // '*': any path (put it last), params.path is the path without the query
    if (route.path === '*') return { route, params: { ...query, path: name } };
    const want = route.path.split('/');
    if (want.length !== parts.length) continue;
    const params = { ...query };
    if (want.every((w, i) => (w[0] === ':' ? ((params[w.slice(1)] = decodeURIComponent(parts[i])), true) : w === parts[i]))) return { route, params };
  }
  return null;
};

/**
 * The tabs and the pages over them. children: below the pages (a tab bar), covered by pages that are pushed. side: on
 * wide windows (mobileAbove, as isWide()) the children are a column of this width on the left instead, beside the
 * pages (NavBar).
 */
export const Pages = (p: { tabs: PageTab[]; routes: Route[]; notFound: () => Child; side?: number; title?: Str; children?: Child }) => {
  tabs = p.tabs.map((x) => x.path);
  queryTabs = p.tabs.filter((x) => x.query).map((x) => x.path);
  // a page of a tab with a query (PageTab.query): the tab's page with the query
  const ownTab = (path: string) => {
    const { name } = parse(path);
    return path.includes('?') && queryTabs.includes(name) ? p.tabs.find((x) => x.path === name) || null : null;
  };
  // the title of the page that is shown (its title, otherwise p.title; neither: setTitle of the page itself stays)
  const titleNow = () => {
    const top = shownEntry();
    if (top) {
      const own = ownTab(top.path);
      if (own) return own.title === undefined ? (p.title === undefined ? undefined : val(p.title)) : val(own.title);
      const found = match(p.routes, top.path);
      const t = found?.route.title;
      if (t !== undefined) return typeof t === 'function' ? t(found!.params) : t;
    } else {
      const t = p.tabs.find((x) => x.path === tab())?.title;
      if (t !== undefined) return val(t);
    }
    return p.title === undefined ? undefined : val(p.title);
  };
  const showTitle = () => {
    const t = titleNow();
    if (t !== undefined) setTitle(t);
  };
  if (serverRequest()) showTitle();
  else createEffect(showTitle);
  const left = p.side ? media({ base: 0, mobileAbove: p.side }) : 0;
  // pages of the address, there when the app starts: in their place at once
  let starting = true;
  setTimeout(() => (starting = false));
  tabsKnown = true;
  if (opening !== null) {
    const path = opening;
    opening = null;
    open(path);
  }
  onBack(() => router.back());
  return (
    <View style={{ flex: 1, overflow: 'hidden', flexDirection: p.side ? media<'column' | 'row-reverse'>({ base: 'column', mobileAbove: 'row-reverse' }) : 'column' }}>
      <View style={{ flex: 1 }}>
        {p.tabs.map(({ path, page: Page }) => {
          // a tab is created on its first visit and kept
          const [visited, setVisited] = createSignal(false);
          createEffect(() => void (tab() === path && setVisited(true)));
          const TabPage = () => {
            rendering = null;
            renderingTab = path;
            return <Page />;
          };
          return (
            <View style={{ flex: 1, display: () => (tab() === path ? 'flex' : 'none') }}>
              {/* the server renders only the page of the address: no tab under a page (its data, its title) */}
              <Show when={() => (serverRequest() ? tab() === path && !stack().length : visited() || tab() === path)}><TabPage /></Show>
            </View>
          );
        })}
      </View>
      {p.children}
      <For each={stack}>
        {(entry) => {
          // the server: in its place at once
          const server = !!serverRequest();
          const [shown, setShown] = createSignal(isWide() || server || starting);
          if (!shown()) setTimeout(() => setShown(true), 30);
          const own = ownTab(entry.path);
          const found = own ? null : match(p.routes, entry.path);
          // an address that the app doesn't know
          if (!own && !found && server) setStatus(404);
          const swipe = createSwipeBack({ back: router.back });
          const Page = () => {
            rendering = entry;
            if (own) {
              const { name, params } = parse(entry.path);
              return own.page({ ...params, path: name });
            }
            return found ? found.route.page(found.params) : p.notFound();
          };
          return (
            <View
              transition={() => (swipe.x() === null ? 240 : 0)} catchTouches
              style={{ position: 'absolute', top: 0, left, right: 0, bottom: 0, backgroundColor: col('bg'), translateX: () => swipe.x() ?? (shown() && closing() !== entry ? '0%' : '100%') }}
            >
              <Page />
              <Show when={() => !isWide() && found?.route.swipe !== false}><swipe.Edge /></Show>
            </View>
          );
        }}
      </For>
    </View>
  );
};
