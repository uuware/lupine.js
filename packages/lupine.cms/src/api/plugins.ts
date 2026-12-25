// Plugins: what a site needs that its pages, collections and flows can't do, written once as code and added in one go
// (definePlugin). A plugin brings data functions (data sources of pages), steps of flows, hooks of records, the
// collections it writes to (made when they are missing), routes of its own at the root of the site (an API that apps
// call: /api/sharing/...), and a setup that runs once before its first use (tables of its own). What is general goes into
// lupine.cms; what only one site needs stays in that site's code, as a plugin.
//
//   export const gameHub = definePlugin({ name: 'game-hub', data: { 'game.sharing': … }, routes: (r) => r.post('/api/sharing/publish', …) });
//   // the app's root router, before its /api routes: cmsRootRoutes(router) mounts the routes of every plugin

import { ServerResponse } from 'http';
import { ApiHelper, isOwnOrigin } from 'lupine.api';
import type { ApiRouter, ApiRouterCallback, IApiRouter, ServerRequest } from 'lupine.api';
import type { CollectionDef } from '../shared/collections';
import { getCollection, onRecord, saveCollection } from './collections';
import type { RecordHook } from './collections';
import { defineAction } from './flows';
import type { ActionDef } from './flows';
import { defineData } from './route';
import type { DataFunction } from './route';

export interface CmsPlugin {
  /** a-z 0-9 - : its name in the designer and the logs */
  name: string;
  version?: string;
  description?: string;
  /** data that pages may take ({ from: 'call', name }) */
  data?: { [name: string]: DataFunction };
  /** steps that flows may use */
  actions?: ActionDef[];
  /** before and after records of a collection are written ('*': of every collection) */
  records?: { [collection: string]: RecordHook };
  /** the collections it reads and writes: made at the first use when there is none of that name (one that is there stays as it is) */
  collections?: CollectionDef[];
  /** once, before the first use of the plugin (after the tables of the CMS): its own tables, … */
  setup?: () => unknown | Promise<unknown>;
  /** its routes at the root of the site (cmsRootRoutes): r.get / r.post / r.use / r.ws as on an ApiRouter */
  routes?: (r: PluginRouter) => void;
}

/** crossSite: true: pages of other sites may call it too (a check of its own: a signature, a key) */
export interface PluginRouteOptions {
  crossSite?: boolean;
}
/**
 * The router a plugin adds its routes to: those of the app's root router, each one after the plugin is ready. What a page
 * of another site sends (POST …, with the cookies of the visitor) is refused, unless the route says { crossSite: true }.
 */
export interface PluginRouter {
  get(path: string, ...handler: (ApiRouterCallback | IApiRouter)[]): void;
  post(path: string, ...handler: (PluginRouteOptions | ApiRouterCallback | IApiRouter)[]): void;
  use(path: string, ...handler: (PluginRouteOptions | ApiRouterCallback | IApiRouter)[]): void;
  ws(path: string, ...handler: (ApiRouterCallback | IApiRouter)[]): void;
}

const plugins: CmsPlugin[] = [];
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** a plugin: its data functions, steps and hooks are there at once; its collections and setup come before its first use */
export const definePlugin = <P extends CmsPlugin>(plugin: P): P => {
  if (!NAME.test(plugin.name)) throw new Error(`lupine.cms plugin "${plugin.name}": a name of a-z 0-9 - (40 at most)`);
  if (plugins.some((p) => p.name === plugin.name)) throw new Error(`lupine.cms plugin "${plugin.name}" is there already`);
  plugins.push(plugin);
  for (const [name, fn] of Object.entries(plugin.data || {})) defineData(name, fn);
  for (const a of plugin.actions || []) defineAction({ ...a, source: a.source || 'app' });
  for (const [collection, hook] of Object.entries(plugin.records || {})) onRecord(collection, hook);
  return plugin;
};

/** the plugins and what each one brings (the designer, agents) */
export const listPlugins = () =>
  plugins.map((p) => ({
    name: p.name,
    version: p.version || '',
    description: p.description || '',
    data: Object.keys(p.data || {}),
    actions: (p.actions || []).map((a) => a.type),
    collections: (p.collections || []).map((c) => c.name),
    routes: !!p.routes,
  }));

const ready = new Map<string, Promise<void>>();
/** the collections and the setup of a plugin (once; a failure is tried again at the next use) */
export const pluginReady = (p: CmsPlugin): Promise<void> => {
  let r = ready.get(p.name);
  if (!r) {
    r = (async () => {
      for (const c of p.collections || []) if (!(await getCollection(c.name))) await saveCollection(c, 0, `plugin:${p.name}`);
      await p.setup?.();
    })().catch((e) => {
      ready.delete(p.name);
      console.error(`[lupine.cms] plugin ${p.name}: ${e?.stack || e?.message || e}`);
      throw e;
    });
    ready.set(p.name, r);
  }
  return r;
};
/** every plugin ready (before a page or a flow uses what they bring) */
export const pluginsReady = async () => {
  for (const p of plugins) await pluginReady(p).catch(() => undefined);
};

const isOptions = (h: unknown): h is PluginRouteOptions => !!h && typeof h === 'object' && 'crossSite' in h;
/** a page of another site: only what reads (the browser would send the cookies of the visitor along) */
const ownSiteOnly = async (req: ServerRequest, res: ServerResponse) => {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || isOwnOrigin(req, { corsHosts: true })) return false;
  // (its own key and no cookies: nothing that the browser adds by itself)
  if (/^Bearer\s+\S/i.test(String(req.headers.authorization || '')) && !req.headers.cookie) return false;
  ApiHelper.sendJson(req, res, { status: 'error', code: 'forbidden_origin', message: 'Forbidden: invalid request origin (a route for other sites: { crossSite: true }).' } as any, 403);
  return true;
};

/** the routes of every plugin on the app's root router (cmsRootRoutes) */
export const pluginRoutes = (router: ApiRouter) => {
  for (const p of plugins) {
    if (!p.routes) continue;
    const wrap = (handlers: (ApiRouterCallback | IApiRouter)[]) =>
      handlers.map((h) =>
        typeof h === 'function'
          ? async (req: ServerRequest, res: ServerResponse, path?: string) => {
              await pluginReady(p);
              return (h as ApiRouterCallback)(req, res, path);
            }
          : h,
      );
    const guarded = (list: (PluginRouteOptions | ApiRouterCallback | IApiRouter)[]) => {
      const open = list.some((h) => isOptions(h) && h.crossSite === true);
      const h = wrap(list.filter((x): x is ApiRouterCallback | IApiRouter => !isOptions(x)));
      return open ? h : [ownSiteOnly, ...h];
    };
    p.routes({
      get: (path, ...h) => router.get(path, ...wrap(h)),
      post: (path, ...h) => router.post(path, ...guarded(h)),
      use: (path, ...h) => router.use(path, ...guarded(h)),
      ws: (path, ...h) => router.ws(path, ...wrap(h)),
    });
  }
};

/** for tests: no plugin */
export const clearPlugins = () => {
  plugins.length = 0;
  ready.clear();
};
