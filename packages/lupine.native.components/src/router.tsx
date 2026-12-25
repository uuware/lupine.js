import { Child, For, insets, media, onBack, openURL, Platform, serverRequest, setStatus, setTitle, Show, splash, Spinner, Text, View, windowInfo } from 'lupine.native.core';
import { createEffect, createMemo, createRoot, createSignal, onCleanup, untrack } from 'lupine.core';
import { t } from './i18n';
import { Snackbar } from './overlay';
import { createSwipeBack } from './swipe-back';
import { col } from './theme';
import { Button, isWide, Str, val } from './ui';

// A stack of pages over a set of tabs.

export type Params = { [name: string]: string };
/**
 * What a page needs before it is shown (its data): opening it keeps the page that is shown, its touches stopped and a
 * thin bar at the top after 150 ms, until this has come; the new page then gets it (page(params, loaded)) and comes
 * whole. A failure leaves the page shown as it was (router.onLoadError: a note with Retry). A page that is there when
 * the app starts, or that the server renders, waits for it in its own place (the splash screen stays meanwhile).
 */
export type PageLoad = (params: Params, signal: AbortSignal) => Promise<unknown>;
export interface Route {
  path: string; // '/item/:id', or '*' for any path (params.path)
  /** loaded: what load gave */
  page: (params: Params, loaded?: any) => Child;
  load?: PageLoad;
  /** false: a drag from the left edge doesn't go back */
  swipe?: boolean;
  /** the title (the browser's tab, the page the server renders, the window on desktops) while this page is shown */
  title?: string | ((params: Params) => string);
}
export interface PageTab {
  path: string;
  /** params: shown as a page of its own (query), the query of its address and path; as the tab, none. loaded: what load gave */
  page: (params?: Params, loaded?: any) => Child;
  /** before the tab is first shown (and before a page of its query): as Route.load; params as page's */
  load?: (params: Params | undefined, signal: AbortSignal) => Promise<unknown>;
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
  /** what its load gave, when it was opened after it */
  loaded?: { value: unknown };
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

// ---- loading before a page is shown (Route.load)

let routeList: Route[] = [];
let tabList: PageTab[] = [];
/** what the tabs' load gave (a tab is loaded once, then kept) */
const tabLoaded = new Map<string, { value: unknown }>();
const [loadingPath, setLoadingPath] = createSignal<string | null>(null);
let loadToken = 0;
let loadCtrl: AbortController | null = null;
/** loads started early (a finger down on a link): used by the navigation that follows within 10 s */
const early = new Map<string, { at: number; promise: Promise<unknown> }>();
const defaultLoadError = (_e: unknown, _path: string, retry: () => void) =>
  void Snackbar.show(t('ln.openFailed', 'Could not open: there is a problem with the network'), { kind: 'error', action: { label: t('ln.retry', 'Try again'), onPress: retry } });
let loadError: (e: unknown, path: string, retry: () => void) => void = defaultLoadError;

/** the tab of an address with a query (PageTab.query) whose page it is */
const queryTabOf = (path: string): PageTab | null => {
  const { name } = parse(path);
  return path.includes('?') && queryTabs.includes(name) ? tabList.find((x) => x.path === name) || null : null;
};
/** what opening path loads first, or null */
const loaderOf = (path: string): ((signal: AbortSignal) => Promise<unknown>) | null => {
  const own = queryTabOf(path);
  if (own) {
    const { name, params } = parse(path);
    return own.load ? (signal) => own.load!({ ...params, path: name }, signal) : null;
  }
  const tabPage = tabList.find((x) => x.path === path);
  if (tabPage) return tabPage.load && !tabLoaded.has(path) ? (signal) => tabPage.load!(undefined, signal) : null;
  const found = match(routeList, path);
  return found?.route.load ? (signal) => found.route.load!(found.params, signal) : null;
};
const endLoad = () => {
  loadCtrl = null;
  setLoadingPath(null);
};
const cancelLoad = (): boolean => {
  if (!loadCtrl) return false;
  loadToken++;
  loadCtrl.abort();
  endLoad();
  return true;
};
/** loads what path needs, then apply (the page shown changes); false: failed or replaced by another */
const go = (path: string, apply: (loaded?: { value: unknown }) => void): Promise<boolean> => {
  cancelLoad();
  const load = serverRequest() ? null : loaderOf(path);
  if (!load) {
    apply();
    return Promise.resolve(true);
  }
  const me = ++loadToken;
  const ctrl = new AbortController();
  loadCtrl = ctrl;
  setLoadingPath(path);
  const before = early.get(path);
  early.delete(path);
  const promise = before && Date.now() - before.at < 10000 ? before.promise : load(ctrl.signal);
  return promise.then(
    (value) => {
      if (me !== loadToken) return false;
      endLoad();
      apply({ value });
      return true;
    },
    (e) => {
      if (me !== loadToken) return false;
      endLoad();
      if (!ctrl.signal.aborted) loadError(e, path, () => void go(path, apply));
      return false;
    },
  );
};

export const router = {
  tab,
  /** the visible path */
  path: (): string => (serverRequest() ? topPath() : pathMemo()),
  canGoBack: () => stack().length > 0,
  /** a page over the tabs; with a load: once it has come (true: shown; false: failed, or another navigation came) */
  push: (to: string, params?: { [name: string]: string | number }): Promise<boolean> => {
    const path = withQuery(to, params);
    if (tabs.includes(path)) return router.navigate(path);
    return go(path, (loaded) => setStack((s) => [...s, { id: nextId++, path, loaded }]));
  },
  /** switch to a tab (a tab with a load, the first time: once it has come) */
  navigate: (path: string): Promise<boolean> =>
    go(path, (loaded) => {
      if (loaded) tabLoaded.set(path, loaded);
      setStack([]);
      setTab(path);
    }),
  replace: (to: string, params?: { [name: string]: string | number }): Promise<boolean> => {
    const path = withQuery(to, params);
    if (tabs.includes(path)) return router.navigate(path);
    return go(path, (loaded) => setStack((s) => [...s.slice(0, -1), { id: nextId++, path, loaded }]));
  },
  /** the address being loaded before it is shown (Route.load), or null */
  loading: (): string | null => loadingPath(),
  /** stops what is loading (the page shown stays); false: nothing was */
  cancelLoad,
  /** what to do when a load fails (default: a note at the bottom with Retry); the page shown stays */
  onLoadError: (fn: ((e: unknown, path: string, retry: () => void) => void) | null) => void (loadError = fn || defaultLoadError),
  /** starts the load of a page early (a finger down on its link): the navigation that follows uses it */
  prefetch: (to: string) => {
    if (serverRequest() || early.has(to)) return;
    const load = loaderOf(to);
    if (!load) return;
    const promise = load(new AbortController().signal);
    promise.catch(() => undefined);
    early.set(to, { at: Date.now(), promise });
    setTimeout(() => early.get(to)?.promise === promise && early.delete(to), 10000);
  },
  back: () => {
    // a page being loaded: back stops it, the page shown stays
    if (cancelLoad()) return true;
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
      // /about/ is /about (GitHub Pages sends /about to /about/, the folder of its index.html)
      const p: string = w.location.pathname.replace(/(.)\/+$/, '$1');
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
// Pages that lie still in their place (after the 240 ms in which they come). What is under the uppermost of them can't
// be seen: it is hidden, its layout kept. Otherwise a phone goes on with all that moves in it, such as the falling snow
// of a home page under a game.
const [still, setStill] = createSignal<readonly Entry[]>([]);
const cover = createMemo<Entry | null>(() => {
  const list = stackSignal();
  const lying = still();
  const going = closing();
  for (let i = list.length - 1; i >= 0; i--) if (list[i] !== going && lying.includes(list[i])) return list[i];
  return null;
});
/** nothing of it can be seen; own: a page of the stack, null: the tabs */
const covered = (own: Entry | null): boolean => {
  const top = cover();
  if (!top || top === own) return false;
  const list = stackSignal();
  return !own || list.indexOf(own) < list.indexOf(top);
};
/** The property of a view with a page in it: hidden while it is covered (only where apps are native; see runtime.cpp, display). */
const hideCovered = (own: Entry | null): { [name: string]: () => boolean } => (Platform.OS === 'web' ? {} : { hidden: () => covered(own) });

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
  tabList = p.tabs;
  routeList = p.routes;
  const server = !!serverRequest();
  // The splash screen of the app stays until the pages there when it starts have come (their loads), 3 s at most:
  // then their own "Loading…" shows
  let ready = server;
  let waiting = 0;
  const [slow, setSlow] = createSignal(false);
  const firstShown = () => {
    if (ready) return;
    ready = true;
    splash.done();
  };
  if (!server) {
    splash.keep();
    setTimeout(() => {
      if (ready) return;
      setSlow(true);
      firstShown();
    }, 3000);
    setTimeout(() => waiting === 0 && firstShown());
  }
  if (opening !== null) {
    const path = opening;
    opening = null;
    // there when the app starts: in its place at once (it loads there)
    const to = tabOf(path);
    if (to !== null) setTab(to);
    else setStack((s) => [...s, { id: nextId++, path }]);
  }
  onBack(() => router.back());
  /** a page that loads in its own place: there when the app starts, the server's, a tab first shown under nothing */
  const Pending = (q: { load: () => Promise<unknown>; render: (value: unknown) => Child }): Child => {
    if (server || (starting && Platform.OS === 'web')) {
      // the server waits for it (the html is whole); the browser starts with what the server rendered
      return (async (): Promise<any> => {
        try {
          const value: unknown = await q.load();
          const page: any = q.render(value);
          return page;
        } catch {
          return <LoadFailed retry={() => void router.replace(router.path())} />;
        }
      })();
    }
    const initial = !ready;
    if (initial) waiting++;
    const [state, setState] = createSignal<{ value: unknown } | { error: unknown } | null>(null);
    let counted = initial;
    const run = () => {
      setState(null);
      q.load()
        .then(
          (value) => setState({ value }),
          (error) => setState({ error }),
        )
        .finally(() => {
          if (!counted) return;
          counted = false;
          if (--waiting === 0) firstShown();
        });
    };
    run();
    return () => {
      const s = state();
      if (!s) return <Starting slow={slow} />;
      if ('error' in s) return <LoadFailed retry={run} />;
      return untrack(() => q.render(s.value));
    };
  };
  const signalNow = () => new AbortController().signal;
  return (
    <View style={{ flex: 1, overflow: 'hidden', flexDirection: p.side ? media<'column' | 'row-reverse'>({ base: 'column', mobileAbove: 'row-reverse' }) : 'column' }}>
      <View {...hideCovered(null)} style={{ flex: 1 }}>
        {p.tabs.map((tp) => {
          const { path } = tp;
          // a tab is created on its first visit and kept; one with a load not under a page opened by its address
          const [visited, setVisited] = createSignal(false);
          const showsNow = () => tab() === path && (!tp.load || !stack().length || tabLoaded.has(path));
          createEffect(() => void (showsNow() && setVisited(true)));
          const TabPage = () => {
            const draw = (value?: unknown) => {
              rendering = null;
              renderingTab = path;
              return tp.page({}, value);
            };
            if (!tp.load) return draw();
            const kept = tabLoaded.get(path);
            if (kept) return draw(kept.value);
            return (
              <Pending
                load={() => tp.load!(undefined, signalNow())}
                render={(value) => {
                  tabLoaded.set(path, { value });
                  return draw(value);
                }}
              />
            );
          };
          return (
            <View style={{ flex: 1, display: () => (tab() === path ? 'flex' : 'none') }}>
              {/* the server renders only the page of the address: no tab under a page (its data, its title) */}
              <Show when={() => (server ? tab() === path && !stack().length : visited() || showsNow())}><TabPage /></Show>
            </View>
          );
        })}
      </View>
      {p.children}
      <For each={stack}>
        {(entry) => {
          // the server: in its place at once
          const [shown, setShown] = createSignal(isWide() || server || starting);
          if (!shown()) setTimeout(() => setShown(true), 30);
          const own = ownTab(entry.path);
          const found = own ? null : match(p.routes, entry.path);
          // an address that the app doesn't know
          if (!own && !found && server) setStatus(404);
          const swipe = createSwipeBack({ back: router.back });
          if (Platform.OS !== 'web') {
            const lies = createMemo(() => shown() && closing() !== entry && swipe.x() === null);
            const lift = () => still().includes(entry) && setStill((l) => l.filter((x) => x !== entry));
            createEffect(() => {
              if (!lies()) return void untrack(lift);
              const timer = setTimeout(() => setStill((l) => [...l, entry]), 300);
              onCleanup(() => clearTimeout(timer));
            });
            onCleanup(lift);
          }
          const Page = () => {
            const make = (render: (value?: unknown) => Child, load: (() => Promise<unknown>) | null) => {
              const draw = (value?: unknown) => {
                rendering = entry;
                return render(value);
              };
              if (!load) return draw();
              if (entry.loaded) return draw(entry.loaded.value);
              return (
                <Pending
                  load={load}
                  render={(value) => {
                    entry.loaded = { value };
                    return draw(value);
                  }}
                />
              );
            };
            if (own) {
              const { name, params } = parse(entry.path);
              const q = { ...params, path: name };
              return make((value) => own.page(q, value), own.load ? () => own.load!(q, signalNow()) : null);
            }
            if (!found) {
              rendering = entry;
              return p.notFound();
            }
            return make((value) => found.route.page(found.params, value), found.route.load ? () => found.route.load!(found.params, signalNow()) : null);
          };
          return (
            <View
              {...hideCovered(entry)}
              transition={() => (swipe.x() === null ? 240 : 0)} catchTouches
              style={{ position: 'absolute', top: 0, left, right: 0, bottom: 0, backgroundColor: col('bg'), translateX: () => swipe.x() ?? (shown() && closing() !== entry ? '0%' : '100%') }}
            >
              <Page />
              <Show when={() => !isWide() && found?.route.swipe !== false}><swipe.Edge /></Show>
            </View>
          );
        }}
      </For>
      {/* a page being loaded before it is shown: the one shown stays, its touches stopped, a bar at the top */}
      <Show when={() => !server && !!loadingPath()}><LoadShield /></Show>
    </View>
  );
};

/** over the pages while the next one loads: touches stop; after 150 ms a thin bar that runs at the top */
const LoadShield = () => {
  const [bar, setBar] = createSignal(false);
  const timer = setTimeout(() => setBar(true), 150);
  onCleanup(() => clearTimeout(timer));
  const w = () => windowInfo().width || 360;
  return (
    <View testID='router-loading' catchTouches onPress={() => undefined} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Show when={bar}>
        <View style={{ position: 'absolute', top: () => insets().top, left: 0, right: 0, height: 3, overflow: 'hidden' }}>
          <View
            repeat={() => ({ prop: 'translateX', from: -w() * 0.4, to: w(), duration: 1100, easing: 'easeInOut' })}
            style={{ width: () => w() * 0.4, height: 3, borderRadius: 2, backgroundColor: col('primary') }}
          />
        </View>
      </Show>
    </View>
  );
};

/** a page loading in its own place; after 3 s it says so */
const Starting = (p: { slow: () => boolean }) => (
  <View testID='router-starting' style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: col('bg') }}>
    <Spinner />
    <Show when={p.slow}><Text style={{ fontSize: 14, color: col('textSecondary') }}>{t('ln.starting', 'Loading…')}</Text></Show>
  </View>
);

/** a page that could not load in its own place (no page to stay on): what happened, and Retry */
const LoadFailed = (p: { retry: () => void }) => (
  <View testID='router-failed' style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32, backgroundColor: col('bg') }}>
    <Text style={{ fontSize: 16, color: col('textSecondary'), textAlign: 'center' }}>{t('ln.openFailed', 'Could not open: there is a problem with the network')}</Text>
    <Button title={t('ln.retry', 'Try again')} onPress={p.retry} testID='router-retry' />
  </View>
);
