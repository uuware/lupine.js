// Pages of the CMS in an app: CmsApp (the whole app is the site), CmsRoute (the page of a path), CmsView (a page or a
// global block by its id, inside a page of the app's code), CmsPage (a page that is already loaded).
//
// The pages of CmsApp are routes with a load: a click loads the next page while the page shown stays (the router stops
// touches and shows a bar), then the whole page comes. On the server, and in the first page of a browser, the page waits
// for its data in its place (the html is whole: search engines, no flash). An app starts with what it kept of its first
// page (marked "Updating…" while it is asked again); with nothing kept the splash screen stays until it has come.
// A page shown is asked again in its place (the same views, new data): pages loaded again (a form, a sign-in, live
// data), what was kept, shown again after 5 minutes, online again (or every 15 s) after it was opened offline.

import { appState, Child, createEffect, createSignal, insets, networkState, onCleanup, Platform, serverRequest, setMeta, setStatus, setTitle, Show, Spinner, Text, untrack, View } from 'lupine.native.core';
import { setHeadHtml } from 'lupine.core';
import { Button, col, Icon, OverlayHost, Pages, Route, router, syncAppearance, Toast, useShown } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { CmsNode, PageDoc, RouteResult, SiteInfo } from '../shared/model';
import { pickText, resolveText } from '../shared/values';
import { RenderCtx, scopeOf, setShownDoc, shownDoc } from './context';
import { cmsReloads, cmsServer, keptAnswer, setMediaBase, loadRoute, pageAnswer, reloadPages, RouteAnswer, RouteRequest, takeFromServer, watchLive } from './client';
import { appLang, followLang, pathIn, setNavigator, splitLang } from './nav';
import { renderDoc, renderNode } from './render';
import { cmsText } from '../shared/i18n';
import { packInUse, packUpdateMode, usePackFile } from './pack';
import { PackUpdater, packOnFront, startPackUpdates, updatePackNow } from './pack-update';
import { getBlock } from '../blocks/registry';
import { walk } from '../shared/tree';

/** the first page is being made: on the web it is the server's (its html stays until it is made here); an app shows what it kept */
let booting = true;
/** a page shown again after this long is asked again (it shows what it has meanwhile) */
const FRESH_FOR = 5 * 60 * 1000;
/** a page opened offline (what the app kept) is asked again this often while it is shown */
const RETRY_OFFLINE = 15000;

/** what of a page needs it to be made again: all but its data (another visitor signed in, other menus or fields of forms) */
const shapeOf = (r: RouteResult) => JSON.stringify([r.status, r.lang, r.page, r.frame, r.globals, r.user, r.menus, r.collections, r.checks, r.modules, r.outdated]);

/**
 * A loaded page: the frame around it, its title and description, the status on the server. request: how it is asked
 * again (in its place); without it, it stays as it is (the designer). stale: what was given is what the app kept.
 * shown: is it the page shown (useShown, taken while the page of the router is made): asked again when shown again later.
 */
export const CmsPage = (p: {
  route: RouteResult;
  site: SiteInfo;
  editing?: boolean;
  notFound?: () => Child;
  request?: () => RouteRequest;
  stale?: 'updating' | 'offline';
  shown?: () => boolean;
}) => {
  const { site } = p;
  if (serverRequest() && p.route.status !== 200) setStatus(p.route.status);
  // the controls (a date picker: Cancel, Done, the months) speak the language of the page
  followLang(p.route.lang);
  const [route, setRoute] = createSignal(p.route);
  let ctxNow: RenderCtx | undefined;
  const make = (r: RouteResult) => {
    const [state, setState] = createSignal<{ [name: string]: unknown }>({});
    const ctx: RenderCtx = {
      lang: r.lang,
      defaultLang: site.langs[0] || r.lang,
      site,
      path: r.path,
      params: r.params || {},
      data: () => route().data || {},
      locals: {},
      state,
      setState: (name, value) => setState((s) => ({ ...s, [name]: value })),
      globals: r.globals || {},
      menus: () => route().menus,
      title: r.page?.meta?.title,
      collections: () => route().collections,
      checks: () => route().checks,
      modules: () => route().modules,
      user: () => route().user ?? null,
      origin: r.origin,
      logins: r.logins,
      pageId: r.page?.id,
      inherit: {},
      editing: p.editing,
      refs: [],
    };
    ctxNow = ctx;
    setMediaBase(r.media);
    if (!p.editing) showMeta(r.page, ctx);
    if (r.outdated) return <Outdated lang={r.lang} request={p.request} />;
    if (!r.page) return p.notFound ? p.notFound() : <NotFound status={r.status} lang={r.lang} />;
    if (!p.editing) followLiveData(r);
    return renderDoc(r.page, ctx, r.frame);
  };
  if (p.editing || serverRequest() || !p.request) return make(p.route);

  const request = p.request;
  const [shape, setShape] = createSignal(p.route);
  const [stale, setStale] = createSignal(p.stale);
  let at = Date.now();
  let asks = 0;
  /** asks for the page again; mark: says so on the page meanwhile (otherwise only when it fails) */
  const ask = (mark: boolean) => {
    const me = ++asks;
    if (mark && !untrack(stale)) setStale('updating');
    loadRoute(untrack(request), { fresh: true }).then((a) => {
      if (me !== asks) return;
      if (!a || a.stale) {
        if (untrack(stale)) setStale('offline');
        return;
      }
      at = Date.now();
      const before = untrack(route);
      const same = JSON.stringify(a.route) === JSON.stringify(before);
      // (effects run after: one pass)
      setStale(undefined);
      if (same) return;
      // the same page: its new data in its place; otherwise it is made again
      setRoute(a.route);
      if (shapeOf(a.route) !== shapeOf(before)) setShape(a.route);
      if (ctxNow && (!p.shown || untrack(p.shown))) showMeta(a.route.page, ctxNow);
    });
  };
  // pages loaded again (a form sent, a sign-in, live data, AutoRefresh)
  let seen = untrack(cmsReloads);
  createEffect(() => {
    const n = cmsReloads();
    if (n === seen) return;
    seen = n;
    ask(false);
  });
  // another language of the app
  let asked = JSON.stringify(untrack(request));
  createEffect(() => {
    const k = JSON.stringify(request());
    if (k === asked) return;
    asked = k;
    ask(true);
  });
  // what the app kept: asked again at once; opened offline: when it is online again
  if (p.stale === 'updating') ask(true);
  let online = untrack(networkState).online;
  createEffect(() => {
    const now = networkState().online;
    if (now && !online && untrack(stale) === 'offline') ask(true);
    online = now;
  });
  // the network may be there and the server not: asked again now and then while it is shown
  let retry: ReturnType<typeof setTimeout> | undefined;
  createEffect(() => {
    clearTimeout(retry);
    if (stale() !== 'offline') return;
    const again = () => {
      retry = setTimeout(() => {
        if (!p.shown || untrack(p.shown)) ask(false);
        again();
      }, RETRY_OFFLINE);
    };
    again();
  });
  onCleanup(() => clearTimeout(retry));
  // shown again (back, a tab): its title; after a while (or offline) asked again
  if (p.shown) {
    const shown = p.shown;
    let first = true;
    createEffect(() => {
      if (!shown()) return;
      if (first) return void (first = false);
      untrack(() => ctxNow && showMeta(shape().page, ctxNow));
      if (Date.now() - at > FRESH_FOR || untrack(stale) === 'offline') ask(true);
    });
  }
  return (
    <View style={{ flex: 1 }}>
      {() => {
        const r = shape();
        return untrack(() => make(r));
      }}
      <Show when={() => !!stale()}>
        <StaleMark kind={stale} lang={p.route.lang} />
      </Show>
    </View>
  );
};

/** low on a page that shows what the app kept (above a tab bar): being asked again, or offline */
const StaleMark = (p: { kind: () => 'updating' | 'offline' | undefined; lang: string }) => (
  <View testID='cms-stale' pointerEvents='none' style={{ position: 'absolute', bottom: () => insets().bottom + 76, left: 0, right: 0, alignItems: 'center' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 26, paddingHorizontal: 12, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.62)' }}>
      <Show when={() => p.kind() === 'updating'}>
        <Spinner size='small' style={{ color: '#ffffff' }} />
      </Show>
      <Text style={{ color: '#ffffff', fontSize: 12 }}>
        {() => (p.kind() === 'offline' ? cmsText('site.offline', 'Offline · updates when online', p.lang) : cmsText('site.updating', 'Updating…', p.lang))}
      </Text>
    </View>
  </View>
);

/** the collections of the live data sources of the page (and its frame): changed on the server, the page loads again */
const followLiveData = (route: RouteResult) => {
  if (serverRequest()) return;
  const names = new Set<string>();
  for (const doc of [route.page, route.frame]) {
    for (const src of Object.values(doc?.data || {}) as any[]) {
      if (!src) continue;
      if (Array.isArray(src.live)) for (const x of src.live) typeof x === 'string' && names.add(x);
      else if (src.live && typeof src.collection === 'string' && !src.key) names.add(src.collection);
    }
  }
  // a record read by its secret (key): the signed name the server gave
  for (const n of Object.keys(route.live || {})) if (/\.\d+\./.test(n)) names.add(n);
  if (!names.size) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const again = () => {
    clearTimeout(timer);
    timer = setTimeout(reloadPages, 250);
  };
  const stops = [...names].map((n) => watchLive(n, again, route.live?.[n]));
  onCleanup(() => {
    clearTimeout(timer);
    stops.forEach((stop) => stop());
  });
};

const showMeta = (page: PageDoc | undefined, ctx: RenderCtx) => {
  const s = scopeOf(ctx);
  const name = ctx.site.name ? (typeof ctx.site.name === 'string' ? ctx.site.name : pickText(ctx.site.name, ctx.lang, ctx.defaultLang)) : '';
  const title = page?.meta?.title ? resolveText(page.meta.title, s) : '';
  // the name of the site after the title, unless the title has it already ('Games | uuware')
  setTitle(title && name && !String(title).includes(name) ? `${title} | ${name}` : title || name);
  const description = page?.meta?.description ? String(resolveText(page.meta.description, s) ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  const image = page?.meta?.image ? resolveText(page.meta.image, s) : '';
  // what search engines and the previews of a link (chats, social sites) show; a page without them: none of the last
  setMeta('description', description || undefined);
  setMeta('og:title', title || name || undefined);
  setMeta('og:description', description || undefined);
  setMeta('og:site_name', name || undefined);
  setMeta('og:type', page?.meta?.type ? String(resolveText(page.meta.type, s) ?? '') || 'website' : 'website');
  // crawlers need whole addresses
  const whole = (u: string) => (/^https?:\/\//.test(u) || !ctx.origin ? u : `${ctx.origin}${u.startsWith('/') ? '' : '/'}${u}`);
  setMeta('og:image', image ? whole(String(image)) : undefined);
  setMeta('og:url', ctx.origin && ctx.path ? whole(pathIn(ctx.path, ctx.lang, ctx.site)) : undefined);
  setMeta('twitter:card', image ? 'summary_large_image' : 'summary');
  setMeta('twitter:title', title || name || undefined);
  setMeta('twitter:description', description || undefined);
  setMeta('twitter:image', image ? whole(String(image)) : undefined);
  // the code of the site's head (Site › Settings: analytics, ads): the web site only, not the designer's canvas
  if (Platform.OS === 'web' && !ctx.editing) setHeadHtml('cms-site', ctx.site.head || undefined);
};

const NotFound = (p: { status: number; lang: string }) => {
  const text = p.status === 403 ? cmsText('site.mayNotSee', 'You may not see this page.', p.lang) : cmsText('site.noSuchPage', 'There is no such page.', p.lang);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16, backgroundColor: col('bg') }}>
      <Text style={{ fontSize: 48, fontWeight: '700', color: col('textTertiary') }}>{String(p.status)}</Text>
      <Text style={{ fontSize: 16, color: col('textSecondary') }}>{text}</Text>
      <Button title={cmsText('site.home', 'Home', p.lang)} onPress={() => router.navigate('/')} />
    </View>
  );
};

/** the blocks of a page that this app doesn't have (a page made for a newer version of the app) */
const unknownBlocks = (r: RouteResult) => {
  let n = 0;
  for (const d of [r.page, r.frame, ...Object.values(r.globals || {})]) if (d) walk(d.root, (x) => void (x.type !== '$ref' && !x.hidden && !getBlock(x.type) && n++));
  return n;
};
/**
 * An app: the site doesn't take this page of its pack any more (the page changed, or what its form has to send): the
 * visitor loads the new one, from a newer pack or, without one, from the server. A page with blocks that this app
 * doesn't have needs a newer app.
 */
const Outdated = (p: { lang: string; request?: () => RouteRequest }) => {
  const [busy, setBusy] = createSignal(false);
  const [oldApp, setOldApp] = createSignal(false);
  const load = async () => {
    const r = p.request && untrack(p.request);
    if (!r || untrack(busy)) return;
    setBusy(true);
    try {
      // (the pages shown are asked again when a newer pack is used)
      if (await updatePackNow()) return;
      takeFromServer(r);
      const a = await loadRoute(r, { fresh: true });
      if (!a || a.stale) Toast.error(cmsText('site.noAnswer', 'The site does not answer.', p.lang));
      else if (unknownBlocks(a.route)) setOldApp(true);
      else reloadPages();
    } finally {
      setBusy(false);
    }
  };
  return (
    <View testID='cms-outdated' style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16, backgroundColor: col('bg') }}>
      <Text style={{ fontSize: 16, color: col('textSecondary'), textAlign: 'center' }}>
        {() => (oldApp() ? cmsText('site.updateApp', 'This page needs a newer version of the app. Update the app to use it.', p.lang) : cmsText('site.outdated', 'This page has a new version. Load it to go on.', p.lang))}
      </Text>
      <Show when={() => !oldApp()}>
        <Button testID='cms-outdated-load' title={cmsText('site.loadNew', 'Load the new version', p.lang)} loading={busy} onPress={() => void load()} />
      </Show>
    </View>
  );
};

const Offline = (p: { lang: string; retry: () => void }) => {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 }}>
      <Text style={{ fontSize: 16, color: col('textSecondary') }}>{cmsText('site.noAnswer', 'The site does not answer.', p.lang)}</Text>
      <Button title={cmsText('site.tryAgain', 'Try again', p.lang)} onPress={p.retry} />
    </View>
  );
};

const Loading = () => (
  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
    <Spinner />
  </View>
);

/**
 * A page of the CMS inside a page of the app's code (CmsRoute, CmsView): it loads in its own place, a spinner first. On
 * the server and in the first page of a browser the html waits for it. It is asked again in its place (CmsPage).
 */
const LoadedHere = (p: { request: () => RouteRequest; children: (a: RouteAnswer, shown?: () => boolean) => Child }) => {
  const lang = () => untrack(p.request).lang || '';
  // taken while the page of the router around is made
  const shown = serverRequest() ? undefined : useShown();
  if (serverRequest() || (booting && Platform.OS === 'web')) {
    return (async (): Promise<any> => {
      const a = await loadRoute(untrack(p.request));
      // a Child may be a promise: not the result of this one
      const page: any = a ? p.children(a, shown) : <Offline lang={lang()} retry={() => router.replace(router.path())} />;
      return page;
    })();
  }
  const [answer, setAnswer] = createSignal<RouteAnswer | null | undefined>(undefined);
  const load = () => {
    setAnswer(undefined);
    loadRoute(untrack(p.request)).then((a) => setAnswer(a ?? null));
  };
  load();
  return () => {
    const a = answer();
    if (a === undefined) return <Loading />;
    if (a === null) return <Offline lang={lang()} retry={load} />;
    return untrack(() => p.children(a, shown));
  };
};

/** the page of a path of the site ('/en/news/12' on the web; an app's paths have no language: appLang) */
export const CmsRoute = (p: { path: string; draft?: boolean; notFound?: () => Child }) => {
  const request = () => ({ path: p.path, lang: Platform.OS === 'web' ? undefined : appLang() || undefined, draft: p.draft });
  return (
    <LoadedHere request={request}>
      {(a, shown) => <CmsPage route={a.route} site={a.site} stale={a.stale} notFound={p.notFound} request={request} shown={shown} />}
    </LoadedHere>
  );
};

/** a page or a global block by its id, in a page of the app's own code (without its frame) */
export const CmsView = (p: { id: string; lang?: string; fallback?: () => Child }) => {
  const request = () => ({ id: p.id, lang: p.lang || (Platform.OS === 'web' ? undefined : appLang() || undefined) });
  return (
    <LoadedHere request={request}>
      {(a) => (a.route.page ? <CmsPage route={{ ...a.route, frame: undefined }} site={a.site} editing={false} /> : p.fallback ? p.fallback() : null)}
    </LoadedHere>
  );
};

/** nodes made in code (or bundled JSON) with the blocks of the CMS: no server */
export const CmsTree = (p: { root: CmsNode; site?: SiteInfo; lang?: string; data?: { [name: string]: unknown }; globals?: { [id: string]: PageDoc } }) => {
  const site = p.site || { langs: [p.lang || 'en'] };
  const [state, setState] = createSignal<{ [name: string]: unknown }>({});
  return renderNode(p.root, {
    lang: p.lang || site.langs[0],
    defaultLang: site.langs[0],
    site,
    path: '/',
    params: {},
    data: () => p.data || {},
    user: () => null,
    menus: () => undefined,
    collections: () => undefined,
    locals: {},
    state,
    setState: (name, value) => setState((s) => ({ ...s, [name]: value })),
    globals: p.globals || {},
    inherit: {},
    refs: [],
  });
};

/**
 * The site as an app: every path is a page of the CMS. routes: pages of the app's own code (before those of the CMS);
 * tabBar: below the pages (a NavBar of the app).
 */
export const CmsApp = (p: {
  routes?: Route[];
  tabBar?: Child;
  notFound?: () => Child;
  /** the designer (lupine.cms/designer): editors get a button on the pages that opens it there; '' none */
  editUrl?: string;
}) => {
  syncAppearance();
  createEffect(syncAppearance);
  setTimeout(() => (booting = false), 0);
  const request = (path: string): RouteRequest => ({ path, lang: Platform.OS === 'web' ? undefined : appLang() || undefined });
  // a newer pack of the pages (released on the site): asked for once the first page is shown, and when the app is back
  const native = Platform.OS !== 'web' && !serverRequest();
  // the language of the pages before the visitor chooses one (the sheet that offers a newer pack speaks it)
  let shownLang = '';
  const updater: PackUpdater = {
    server: cmsServer,
    inUse: packInUse,
    use: (file) => {
      usePackFile(file);
      reloadPages();
    },
    lang: () => appLang() || shownLang || undefined,
  };
  if (native) createEffect(() => appState() === 'active' && untrack(() => packOnFront(updater, packUpdateMode())));
  // the first page of an app: what it kept shows at once (asked again meanwhile); otherwise the splash screen waits for it
  const load = async (path: string) => {
    if (booting && Platform.OS !== 'web') {
      const kept = await keptAnswer(request(path));
      if (kept) return kept;
    }
    return pageAnswer(request(path));
  };
  const show = (path: string, a: RouteAnswer | undefined) => {
    // no load ran (Pages always gives what load gave): the page loads in its place
    if (!a) return <CmsRoute path={path} notFound={p.notFound} />;
    if (native) {
      shownLang = a.route.lang || shownLang;
      startPackUpdates(updater, packUpdateMode());
    }
    const shown = serverRequest() ? undefined : useShown();
    if (shown) createEffect(() => shown() && setShownDoc(a.route.page?.id || ''));
    return <CmsPage route={a.route} site={a.site} stale={a.stale} notFound={p.notFound} request={() => request(path)} shown={shown} />;
  };
  const home = (params?: { [name: string]: string }) => (params?.path ? withQuery(params) : '/');
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      <Pages
        // the home page with a query (/?tag=js, /?q=word) is a page of its own, with that query (the tab stays the home page)
        tabs={[{ path: '/', query: true, load: (params) => load(home(params)), page: (params, a) => show(home(params), a) }]}
        routes={[...(p.routes || []), { path: '*', load: (params) => load(withQuery(params)), page: (params, a) => show(withQuery(params), a) }]}
        notFound={() => <CmsRoute path={router.path()} notFound={p.notFound} />}
      >
        {p.tabBar}
      </Pages>
      <EditButton url={p.editUrl || '/admin/cms'} />
      <OverlayHost />
    </View>
  );
};

// ---- editors: a button on the page that is shown

/** the id of the CMS document whose page is shown on top ('' before it has come); a signal */
export const shownPage = () => shownDoc();

/** the editor's hint (a cookie that the API of the CMS sets for editors): visitors don't ask the server who they are */
const EDITOR_HINT = 'lupine_cms_editor';
const EditButton = (p: { url: string }) => {
  const d = (globalThis as any).document;
  if (!p.url || Platform.OS !== 'web' || serverRequest() || !d || !new RegExp(`(?:^|;\\s*)${EDITOR_HINT}=1`).test(d.cookie || '')) return null;
  const [editor, setEditor] = createSignal(false);
  fetch('/api/cms/admin/me', { credentials: 'include' })
    .then((r) => r.json())
    .then((j) => (j?.status === 'ok' ? setEditor(true) : (d.cookie = `${EDITOR_HINT}=; Max-Age=0; Path=/`)))
    .catch(() => undefined);
  const lang = String((globalThis as any).navigator?.language || 'en');
  return (
    <Show when={() => editor() && !!shownDoc()}>
      <View
        testID='cms-edit-page' onPress={() => (globalThis as any).open(`${p.url}?id=${encodeURIComponent(shownDoc())}`, '_blank')}
        style={{ position: 'absolute', right: 16, bottom: 16, zIndex: 50, flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#1677ff', boxShadow: '0 4px 14px rgba(0,0,0,0.25)' }}
      >
        <Icon name={icons.pencil} size={16} color='#ffffff' />
        <Text style={{ color: '#ffffff', fontSize: 14, fontWeight: '600' }}>{cmsText('site.editPage', 'Edit this page', lang)}</Text>
      </View>
    </Show>
  );
};

/** the path of a route '*' with its query again (params has both) */
const withQuery = (params: { [name: string]: string }) => {
  const { path, ...query } = params;
  const q = Object.keys(query).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`).join('&');
  return q ? `${path}?${q}` : path;
};

export { setNavigator, splitLang };
// for apps that show the language in their own switcher
export { appLang, setAppLang } from './nav';
