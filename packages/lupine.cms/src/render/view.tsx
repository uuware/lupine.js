// Pages of the CMS in an app: CmsApp (the whole app is the site), CmsRoute (the page of a path), CmsView (a page or a
// global block by its id, inside a page of the app's code), CmsPage (a page that is already loaded).
//
// On the server and in the first page of a browser the page waits for its data (the html is whole: search engines,
// no flash); later pages show a spinner while they load.

import { Child, createEffect, createSignal, onCleanup, Platform, serverRequest, setMeta, setStatus, setTitle, Show, Spinner, Text, untrack, View } from 'lupine.native.core';
import { Button, col, Icon, OverlayHost, Pages, Route, router, syncAppearance, useShown } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { CmsNode, PageDoc, RouteResult, SiteInfo } from '../shared/model';
import { pickText, resolveText } from '../shared/values';
import { RenderCtx, scopeOf, setShownDoc, shownDoc } from './context';
import { cmsReloads, loadRoute, reloadPages, RouteAnswer, RouteRequest, watchLive } from './client';
import { appLang, followLang, pathIn, setNavigator, splitLang } from './nav';
import { renderDoc, renderNode } from './render';
import { cmsText } from '../shared/i18n';

let booting = true;

/** a loaded page: the frame around it, its title and description, the status on the server */
export const CmsPage = (p: { route: RouteResult; site: SiteInfo; editing?: boolean; notFound?: () => Child }) => {
  const { route, site } = p;
  const [state, setState] = createSignal<{ [name: string]: unknown }>({});
  const ctx: RenderCtx = {
    lang: route.lang,
    defaultLang: site.langs[0] || route.lang,
    site,
    path: route.path,
    params: route.params || {},
    data: route.data || {},
    locals: {},
    state,
    setState: (name, value) => setState((s) => ({ ...s, [name]: value })),
    globals: route.globals || {},
    menus: route.menus,
    title: route.page?.meta?.title,
    collections: route.collections,
    user: route.user ?? null,
    origin: route.origin, pageId: route.page?.id,
    inherit: {},
    editing: p.editing,
    refs: [],
  };
  if (serverRequest() && route.status !== 200) setStatus(route.status);
  if (!p.editing) showMeta(route.page, ctx);
  // the controls (a date picker: Cancel, Done, the months) speak the language of the page
  followLang(route.lang);
  if (!route.page) return p.notFound ? p.notFound() : <NotFound status={route.status} lang={route.lang} />;
  if (!p.editing) followLiveData(route);
  return renderDoc(route.page, ctx, route.frame);
};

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
  setTitle(title && name && title !== name ? `${title} | ${name}` : title || name);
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

/** loads, then shows: on the server and while booting the html waits; later a spinner first */
const Loaded = (p: { request: () => RouteRequest; children: (a: RouteAnswer) => Child }) => {
  const lang = () => p.request().lang || '';
  if (serverRequest() || (booting && Platform.OS === 'web')) {
    // the page of the server in the browser: when the pages are loaded again (a form, a sign-in, AutoRefresh), the
    // fresh answer is shown in its place (the same answer: nothing changes)
    const [fresh, setFresh] = createSignal<RouteAnswer | null>(null);
    let shown: RouteAnswer | undefined;
    if (!serverRequest()) {
      let seen = untrack(cmsReloads);
      createEffect(() => {
        const n = cmsReloads();
        if (n === seen) return;
        seen = n;
        loadRoute(p.request(), { fresh: true }).then((a) => {
          if (!a || (shown && JSON.stringify(a) === JSON.stringify(shown))) return;
          shown = a;
          setFresh(a);
        });
      });
    }
    return (async (): Promise<any> => {
      const a = await loadRoute(p.request());
      shown = a;
      // a Child may be a promise: not the result of this one
      const page: any = a ? p.children(a) : <Offline lang={lang()} retry={() => router.replace(router.path())} />;
      return (
        <View style={{ flex: 1 }}>
          {() => {
            const f = fresh();
            return f ? p.children(f) : page;
          }}
        </View>
      );
    })();
  }
  const [answer, setAnswer] = createSignal<RouteAnswer | null | undefined>(undefined);
  const load = (fresh = false) => {
    // loaded again: the page stays until the new one is there
    if (!fresh || !untrack(answer)) setAnswer(undefined);
    const req = p.request();
    const before = untrack(answer);
    loadRoute(req, { fresh }).then((a) => {
      // the same as before (AutoRefresh, nothing new): the page is not made again
      if (fresh && a && before && JSON.stringify(a) === JSON.stringify(before)) return;
      if (a || !fresh) setAnswer(a ?? null);
    });
  };
  let seen = untrack(cmsReloads);
  createEffect(() => {
    const n = cmsReloads();
    load(n !== seen);
    seen = n;
  });
  return () => {
    const a = answer();
    if (a === undefined) return <Loading />;
    if (a === null) return <Offline lang={lang()} retry={() => load(true)} />;
    return p.children(a);
  };
};

/** the page of a path of the site ('/en/news/12' on the web; an app's paths have no language: appLang) */
export const CmsRoute = (p: { path: string; draft?: boolean; notFound?: () => Child; onPage?: (id: string) => void }) => (
  <Loaded request={() => ({ path: p.path, lang: Platform.OS === 'web' ? undefined : appLang() || undefined, draft: p.draft })}>
    {(a) => {
      p.onPage?.(a.route.page?.id || '');
      return <CmsPage route={a.route} site={a.site} notFound={p.notFound} />;
    }}
  </Loaded>
);

/** a page or a global block by its id, in a page of the app's own code (without its frame) */
export const CmsView = (p: { id: string; lang?: string; fallback?: () => Child }) => (
  <Loaded request={() => ({ id: p.id, lang: p.lang || (Platform.OS === 'web' ? undefined : appLang() || undefined) })}>
    {(a) => (a.route.page ? <CmsPage route={{ ...a.route, frame: undefined }} site={a.site} editing={false} /> : p.fallback ? p.fallback() : null)}
  </Loaded>
);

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
    data: p.data || {},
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
  // the first page is in: later ones show a spinner while they load
  setTimeout(() => (booting = false), 0);
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      <Pages
        // the home page with a query (/?tag=js, /?q=word) is a page of its own, with that query (the tab stays the home page)
        tabs={[{ path: '/', query: true, page: (params) => (params?.path ? watched((onPage) => <CmsRoute path={withQuery(params)} notFound={p.notFound} onPage={onPage} />) : homeTab(p.notFound)) }]}
        routes={[...(p.routes || []), { path: '*', page: (params) => watched((onPage) => <CmsRoute path={withQuery(params)} notFound={p.notFound} onPage={onPage} />) }]}
        notFound={() => watched((onPage) => <CmsRoute path={router.path()} notFound={p.notFound} onPage={onPage} />)}
      >
        {p.tabBar}
      </Pages>
      <EditButton url={p.editUrl || '/admin/cms'} />
      <OverlayHost />
    </View>
  );
};

/**
 * The home page is the tab under the other pages. It is loaded when it is first shown: a page opened by its address
 * (a link from elsewhere, a search engine) doesn't load the home page under it too.
 */
const homeTab = (notFound?: () => Child) => {
  const shown = useShown();
  const [seen, setSeen] = createSignal(untrack(shown));
  createEffect(() => shown() && setSeen(true));
  return watched((onPage) => <View style={{ flex: 1 }}>{() => (seen() ? <CmsRoute path='/' notFound={notFound} onPage={onPage} /> : null)}</View>, shown);
};

// ---- editors: a button on the page that is shown, to its designer

/** the document of the page that is shown */
/** the id of the CMS document whose page is shown on top ('' before it has come); a signal */
export const shownPage = () => shownDoc();
/** a page of Pages that says which document it shows while it is the one shown (called while Pages creates it) */
const watched = (make: (onPage: (id: string) => void) => Child, shown?: () => boolean) => {
  if (serverRequest()) return make(() => {});
  const isShown = shown || useShown();
  const [id, setId] = createSignal('');
  createEffect(() => isShown() && setShownDoc(id()));
  return make(setId);
};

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
