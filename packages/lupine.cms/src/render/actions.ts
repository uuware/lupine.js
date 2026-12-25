// What an event does: a list of actions, one after another (a call is awaited). Pages have no scripts: an action is
// one of these, or a function of the app's code (defineFunction).

import { MessageBox, setThemePref, theme, Toast } from 'lupine.native.components';
import type { ActionDef } from '../shared/model';
import { resolveNamed, resolveText, resolveValue } from '../shared/values';
import { getFunction } from '../blocks/registry';
import { RenderCtx, scopeOf, setPrinting } from './context';
import { navigator, pathIn } from './nav';
import { files, Platform, share } from 'lupine.native.core';
import { assetUrl, cmsFlow, cmsMember, cmsMemberWith, cmsText, reloadPages } from './client';
import { mailErrorText, mailWarning } from './mail-warning';
import { secondStepOf } from './two-step';
import { changeList, localState, setLocal } from './local';

const nameOf = (name: string, scope: Parameters<typeof resolveText>[1]) => (name.includes('{{') ? String(resolveText(name, scope) ?? '') : name);

export const runActions = async (list: ActionDef[], ctx: RenderCtx): Promise<boolean> => {
  for (const a of list) {
    try {
      if (a.if !== undefined && a.if !== '' && !resolveValue(a.if, scopeOf(ctx))) continue;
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
      // a file of the site (/api/cms/media/…): in an app, on its server
      return navigator.open(assetUrl(resolveText(a.url, s)));
    case 'toast': {
      const text = resolveText(a.text, s);
      return a.kind === 'error' ? Toast.error(text) : a.kind === 'success' ? Toast.success(text) : Toast.info(text);
    }
    case 'set': {
      const v = resolveValue(a.value, s);
      // a name may hold {{ }}: open_{{item.id}}, one for each item of a list
      const name = nameOf(a.name, s);
      if (name.startsWith('local.')) return setLocal(name.slice(6), v);
      return ctx.setState(name.replace(/^state\./, ''), v);
    }
    case 'list': {
      const full = nameOf(a.name, s);
      const local = full.startsWith('local.');
      const name = full.replace(/^(local|state)\./, '');
      const index = a.index === undefined ? undefined : Number(resolveValue(a.index, s));
      const list = changeList((local ? localState() : ctx.state())[name], {
        op: a.op,
        item: a.item === undefined ? undefined : resolveValue(a.item, s),
        key: a.key,
        sum: a.sum,
        index: Number.isInteger(index) ? index : undefined,
        max: a.max,
      });
      return local ? setLocal(name, list) : ctx.setState(name, list);
    }
    case 'lang':
      return navigator.lang(resolveText(a.lang, s), { path: ctx.path, site: ctx.site });
    case 'theme': {
      const want = String(resolveText(a.theme, s) ?? '');
      return setThemePref(want === 'toggle' ? (theme().mode === 'dark' ? 'light' : 'dark') : want || 'system');
    }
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
    case 'if': {
      const list = resolveValue(a.cond, s) ? a.then : a.else;
      return list?.length ? runActions(list, ctx) : undefined;
    }
    case 'form.set':
    case 'form.check':
    case 'form.reset': {
      const form = ctx.up?.form as { set: (n: string, v: unknown) => void; check: (fields?: string[], server?: boolean) => Promise<boolean>; reset: () => void } | undefined;
      if (!form) throw new Error('not in a form');
      if (a.action === 'form.check') return form.check(a.fields ? a.fields.split(',').map((x) => x.trim()).filter(Boolean) : undefined, a.server);
      if (a.action === 'form.reset') return form.reset();
      return form.set(a.field, resolveValue(a.value, s));
    }
    case 'reload':
      return reloadPages();
    case 'member.logout': {
      const r = await cmsMember('logout');
      if (r.status !== 'ok') Toast.error(r.message || r.code);
      return r.status === 'ok';
    }
    case 'member.with': {
      const r = await secondStepOf(await cmsMemberWith(a.provider), ctx.lang);
      if (r.status !== 'ok' && r.code !== 'cancelled') Toast.error(r.message || r.code);
      return r.status === 'ok';
    }
    case 'print': {
      const g = globalThis as any;
      if (Platform.OS === 'web' && typeof g.print === 'function') {
        // without the parts for the screen, then back once the browser has printed (or after a while)
        setPrinting(true);
        await new Promise((r) => setTimeout(r, 120));
        let done = false;
        const back = () => {
          if (done) return;
          done = true;
          setPrinting(false);
        };
        g.addEventListener?.('afterprint', back, { once: true });
        g.print();
        if (!('onafterprint' in g)) setTimeout(back, 1500);
        return true;
      }
      return navigator.open(assetUrl(`${pathIn(ctx.path, ctx.lang, ctx.site)}?print=1`));
    }
    case 'csv': {
      const filter = a.filter ? resolveNamed(a.filter, s) : undefined;
      const r = await cmsText(`/api/cms/data/csv?c=${encodeURIComponent(a.collection)}${filter ? `&filter=${encodeURIComponent(JSON.stringify(filter))}` : ''}`);
      if (r.error) {
        Toast.error(r.error.message || r.error.code);
        return false;
      }
      const name = `${(a.name === undefined ? '' : String(resolveText(a.name, s) ?? '')).replace(/[\\/:*?"<>|]+/g, '-').trim() || a.collection}.csv`;
      const file = `${files.cache}/${name}`;
      await files.write(file, r.text || '');
      await share({ file, title: name });
      return true;
    }
    case 'flow.run': {
      // asks first (a delete); then runs the flow on the server: onSuccess gets result, onError error
      const ask = a.confirm === undefined ? '' : resolveText(a.confirm, s);
      if (ask && (await MessageBox.confirm({ message: ask })) !== true) return false;
      const r = await cmsFlow(a.flow, resolveNamed(a.input, s), a.mode === 'check' ? 'check' : 'save');
      const ok = r.status === 'ok';
      const locals = ok ? { result: r.output } : { error: { code: r.code, message: mailErrorText(r.code, ctx.lang) || r.message, errors: r.errors } };
      const next = ok ? a.onSuccess : a.onError;
      const warning = ok ? mailWarning(r, ctx.lang) : '';
      if (next?.length) {
        const done = await runActions(next, { ...ctx, locals: { ...ctx.locals, ...locals } });
        if (warning) Toast.error(warning);
        return ok && done;
      }
      if (!ok) Toast.error(mailErrorText(r.code, ctx.lang) || r.message || r.code);
      else if (warning) Toast.error(warning);
      return ok;
    }
  }
};
