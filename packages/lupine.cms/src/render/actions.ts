// What an event does: a list of actions, one after another (a call is awaited). Pages have no scripts: an action is
// one of these, or a function of the app's code (defineFunction).

import { MessageBox, Toast } from 'lupine.native.components';
import type { ActionDef } from '../shared/model';
import { resolveNamed, resolveText, resolveValue } from '../shared/values';
import { getFunction } from '../blocks/registry';
import { RenderCtx, scopeOf } from './context';
import { navigator, pathIn } from './nav';
import { cmsFlow, cmsMember, reloadPages } from './client';

export const runActions = async (list: ActionDef[], ctx: RenderCtx): Promise<boolean> => {
  for (const a of list) {
    try {
      if ((await runAction(a, ctx)) === false) return false;
    } catch (e: any) {
      console.error(`cms action ${a.action}: ${e?.message || e}`);
      Toast.error(String(e?.message || e));
      return false;
    }
  }
  return true;
};

const runAction = async (a: ActionDef, ctx: RenderCtx): Promise<unknown> => {
  const s = scopeOf(ctx);
  switch (a.action) {
    case 'go':
      return navigator.go(pathIn(resolveText(a.to, s), ctx.lang, ctx.site), a.replace);
    case 'back':
      return navigator.back();
    case 'open':
      return navigator.open(resolveText(a.url, s));
    case 'toast': {
      const text = resolveText(a.text, s);
      return a.kind === 'error' ? Toast.error(text) : a.kind === 'success' ? Toast.success(text) : Toast.info(text);
    }
    case 'set':
      return ctx.setState(a.name, resolveValue(a.value, s));
    case 'lang':
      return navigator.lang(resolveText(a.lang, s), { path: ctx.path, site: ctx.site });
    case 'call': {
      const fn = getFunction(a.name);
      if (!fn) throw new Error(`no function ${a.name}`);
      const args = resolveNamed(a.args, s);
      return fn(args, {
        lang: ctx.lang,
        scope: s.scope,
        setState: ctx.setState,
        go: (path) => navigator.go(pathIn(path, ctx.lang, ctx.site)),
      });
    }
    case 'form.submit': {
      const form = ctx.up?.form as { submit: () => Promise<boolean> } | undefined;
      if (!form) throw new Error('not in a form');
      return form.submit();
    }
    case 'reload':
      return reloadPages();
    case 'member.logout': {
      const r = await cmsMember('logout');
      if (r.status !== 'ok') Toast.error(r.message || r.code);
      return r.status === 'ok';
    }
    case 'flow.run': {
      // asks first (a delete); then runs the flow on the server: onSuccess gets result, onError error
      const ask = a.confirm === undefined ? '' : resolveText(a.confirm, s);
      if (ask && (await MessageBox.confirm({ message: ask })) !== true) return false;
      const r = await cmsFlow(a.flow, resolveNamed(a.input, s), a.mode === 'check' ? 'check' : 'save');
      const ok = r.status === 'ok';
      const locals = ok ? { result: r.output } : { error: { code: r.code, message: r.message, errors: r.errors } };
      const next = ok ? a.onSuccess : a.onError;
      if (next?.length) {
        const done = await runActions(next, { ...ctx, locals: { ...ctx.locals, ...locals } });
        return ok && done;
      }
      if (!ok) Toast.error(r.message || r.code);
      return ok;
    }
  }
};
