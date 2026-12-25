/** @jsxImportSource lupine.web */
// App packs: the pages of the site packed into a native app (api/app-packs.ts). For each app: a pack made here of the
// pages published now and released (or a preview: only apps with the preview code take it), its versions (how each
// came, when it was made and released, by whom, the devices that use it or can't read it, its downloads), a version's
// pages and what changed, a rollback (the pages of an older version released as a new one), withdraw, delete, the
// oldest version allowed, the options of the packs and the preview code. Every editor sees them; devadmin and the
// editors devadmin allows change them.

import { createSignal, onMount } from 'lupine.web';
import { call } from './store';
import { packHead } from '../static/pack.mjs';
import { askSure, closeModal, ModalHost, openModal, panelCss, Row, T, timeText } from './ui';

interface PackVersion {
  version: number;
  sha256: string;
  size: number;
  made: string;
  at: string;
  by: string;
  withdrawn?: boolean;
  how?: 'admin' | 'cli' | 'file' | 'rollback';
  from?: number;
  note?: string;
  pages?: number;
  media?: number;
  langs?: string[];
  keyId?: string;
  preview?: boolean;
  deleted?: { at: string; by: string };
  pruned?: string;
  devices: number;
  cannot: number;
  downloads: number;
  started: number;
  file: boolean;
}
interface Changes {
  changed: string[];
  removed: string[];
  added: string[];
}
interface PackApp {
  app: string;
  min: number;
  latest: number;
  preview: number;
  previewCode?: string;
  previewing: number;
  options: { include?: string[]; exclude?: string[]; langs?: string[]; media?: boolean };
  keep: number;
  keyId: string;
  versions: PackVersion[];
  daily: { day: string; done: number }[];
  changes: (Changes & { version: number }) | null;
}
interface Admins {
  admins: string[];
  editors: { id: string; name: string; at: string }[];
}

const sizeText = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** a preview code: 8 letters and digits (without those that look alike) */
const randomCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

/** the app a pack file is of (from its first bytes), or '' */
const appOfPack = (b: Uint8Array) => packHead(b)?.name || '';
const base64Of = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

const howText = (v: PackVersion) =>
  v.how === 'rollback'
    ? T('appPacks.howRollback', 'rollback to {version}', { version: v.from })
    : v.how === 'admin'
      ? T('appPacks.howAdmin', 'made here')
      : v.how === 'file'
        ? T('appPacks.howFile', 'file')
        : v.how === 'cli'
          ? T('appPacks.howCli', 'command line')
          : '';
const keyText = (keyId: string | undefined) => (keyId === undefined ? '' : keyId ? T('appPacks.keyed', 'encrypted (key {id})', { id: keyId }) : T('appPacks.notKeyed', 'not encrypted'));

/** downloads by day: thin bars, the number on hover */
const bars = (days: { day: string; done: number }[], cls: string) => {
  const all: { day: string; done: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    all.push({ day: d, done: days.find((x) => x.day === d)?.done || 0 });
  }
  const top = Math.max(1, ...all.map((x) => x.done));
  return (
    <div class={cls} style='width:100%;max-width:420px'>
      <div style='display:flex;align-items:flex-end;gap:2px;height:36px;padding:2px 0;border-bottom:1px solid var(--cms-line)'>
        {all.map((x) => (
          <div title={`${x.day}: ${x.done}`} style={`flex:1;min-width:3px;height:${x.done ? Math.max(3, Math.round((x.done / top) * 32)) : 0}px;background:var(--cms-blue);border-radius:2px 2px 0 0`}></div>
        ))}
      </div>
      <div class='cms-hint' style='display:flex;justify-content:space-between;font-size:11px'>
        <span>{all[0].day.slice(5)}</span>
        <span>{all[all.length - 1].day.slice(5)}</span>
      </div>
    </div>
  );
};

const keys = (title: string, list: string[], cls = '') =>
  list.length ? (
    <details class={cls} style='margin-top:4px'>
      <summary class='cms-hint'>{`${title} (${list.length})`}</summary>
      <div class='cms-code' style='font-size:12px;padding:4px 0 0 14px;word-break:break-all'>{list.join(', ')}</div>
    </details>
  ) : null;
const changesView = (c: Changes) => (
  <div>
    {keys(T('appPacks.changed', 'Changed'), c.changed, 'cms-app-pack-changed')}
    {keys(T('appPacks.added', 'New'), c.added, 'cms-app-pack-added')}
    {keys(T('appPacks.removed', 'Gone'), c.removed, 'cms-app-pack-removed')}
  </div>
);

export const CmsAppPacksPanel = () => {
  const [apps, setApps] = createSignal<PackApp[] | null>(null);
  const [may, setMay] = createSignal(false);
  const [admins, setAdmins] = createSignal<Admins | null>(null);
  const [error, setError] = createSignal('');
  const [note, setNote] = createSignal('');

  const load = async () => {
    const r = await call('admin/app-packs');
    if (r.status !== 'ok') return setError(r.message || r.code);
    setError('');
    setMay(!!r.mayChange);
    setAdmins(r.admins || null);
    setApps(r.apps);
  };
  onMount(load);
  const answer = async (r: any, done?: string) => {
    if (r.status !== 'ok') {
      setError(r.message || r.code);
      return false;
    }
    setError('');
    setNote(done || '');
    await load();
    return true;
  };
  // a change the server refused because the key of the packs is not that of the latest pack: asked, then again
  const withKey = async (send: (confirmKey: boolean) => Promise<any>) => {
    let r = await send(false);
    if (r.status !== 'ok' && r.code === 'key_changed') {
      const sure = await askSure(`${r.message} ${T('appPacks.keyGoOn', 'Release it all the same?')}`, { title: T('appPacks.keyChanged', 'Another key'), destructive: true });
      if (!sure) return null;
      r = await send(true);
    }
    return r;
  };

  // ---- a pack made here of the pages published now
  const build = async (a: PackApp) => {
    setNote('');
    const p = await call('admin/app-packs/plan', { app: a.app });
    if (p.status !== 'ok') return setError(p.message || p.code);
    const plan = p.plan;
    const [preview, setPreview] = createSignal(false);
    const [must, setMust] = createSignal(false);
    const [know, setKnow] = createSignal(false);
    const [err, setErr] = createSignal('');
    let text = '';
    const c: Changes | null = plan.changes;
    const n = c ? c.changed.length + c.added.length + c.removed.length : -1;
    openModal({
      title: T('appPacks.buildTitle', 'A new pack of {app}: {version}', { app: a.app, version: plan.version }),
      wide: true,
      body: () => (
        <div class='cms-app-pack-plan'>
          <div class='cms-hint' style='margin-bottom:8px'>
            {T('appPacks.planLine', '{pages} pages and frames, {media} pictures ({size}), languages {langs}; {key}.', {
              pages: plan.pages,
              media: plan.media,
              size: sizeText(plan.mediaSize || 0),
              langs: (plan.langs || []).join(', '),
              key: keyText(plan.keyId),
            })}
            {plan.left?.length ? ` ${T('appPacks.planLeft', '{n} left out (only for some, or not chosen).', { n: plan.left.length })}` : ''}
            {plan.mediaLeft?.length ? ` ${T('appPacks.planMediaLeft', '{n} pictures left out (too big or missing).', { n: plan.mediaLeft.length })}` : ''}
          </div>
          {c ? (
            <div class={n ? 'cms-notice' : 'cms-hint'} style='margin-bottom:8px'>
              {n
                ? T('appPacks.planChanges', 'Since {version}: {changed} changed, {added} new, {removed} gone.', { version: c && (c as any).version, changed: c.changed.length, added: c.added.length, removed: c.removed.length })
                : T('appPacks.planSame', 'The pages are as in {version}.', { version: (c as any).version })}
              {n ? changesView(c) : null}
            </div>
          ) : null}
          {plan.keyChanged ? (
            <div class='cms-notice cms-app-pack-key-warn' style='border-color:var(--cms-red);margin-bottom:8px'>
              <b style='color:var(--cms-red)'>{T('appPacks.keyChanged', 'Another key')}</b>{' '}
              {T('appPacks.keyChangedText', 'The packs are made with another key (CMS_PACK_KEY) than the latest one: apps built with that key can\'t read this pack and ask their visitors to update the app.')}
              <label style='display:block;margin-top:4px'>
                <input type='checkbox' class='cms-app-pack-know' onChange={(e: any) => setKnow(e.target.checked)} /> {T('appPacks.keyKnow', 'I know: release it all the same')}
              </label>
            </div>
          ) : null}
          <Row label={T('appPacks.kind', 'Release as')}>
            <label style='margin-right:12px'>
              <input type='radio' name='cms-app-pack-kind' checked onChange={() => setPreview(false)} /> {T('appPacks.kindRelease', 'the release (every app)')}
            </label>
            <label>
              <input type='radio' name='cms-app-pack-kind' class='cms-app-pack-kind-preview' onChange={() => setPreview(true)} /> {T('appPacks.kindPreview', 'a preview (apps with the preview code)')}
            </label>
          </Row>
          {() =>
            preview() ? (
              <div class='cms-hint' style='margin:-4px 0 8px'>
                {a.previewCode ? T('appPacks.previewCodeIs', 'The preview code is {code}.', { code: a.previewCode }) : T('appPacks.previewNoCode', 'No preview code yet: set one in Settings, or no app gets the preview.')}
              </div>
            ) : (
              <Row label={T('appPacks.must', 'At once')} hint={T('appPacks.mustHint', 'Apps with an older pack load this one at once, without asking (the oldest allowed becomes this version).')}>
                <label>
                  <input type='checkbox' class='cms-app-pack-must' onChange={(e: any) => setMust(e.target.checked)} /> {T('appPacks.mustText', 'apps load it at once')}
                </label>
              </Row>
            )
          }
          <Row label={T('appPacks.note', 'Note')} hint={T('appPacks.noteHint', 'What changed: for the editors, not shown in the apps')}>
            <textarea class='cms-input cms-app-pack-note' rows={2} style='width:100%' onInput={(e: any) => (text = e.target.value)}></textarea>
          </Row>
          <div class='cms-error'>{err}</div>
        </div>
      ),
      ok: async () => {
        if (plan.keyChanged && !know()) {
          setErr(T('appPacks.keyTick', 'Tick "I know" first: the key is another one.'));
          return false;
        }
        const r = await call('admin/app-packs/build', { app: a.app, note: text, preview: preview(), must: must(), confirmKey: !!plan.keyChanged && know() });
        if (r.status !== 'ok') {
          setErr(r.message || r.code);
          return false;
        }
        await answer(r, preview() ? T('appPacks.previewReleased', '{app} {version} is released as a preview.', { app: a.app, version: r.result?.version }) : T('appPacks.released', '{app} {version} is released: apps take it at their next check.', { app: a.app, version: r.result?.version }));
      },
      okText: T('appPacks.buildOk', 'Make and release'),
    });
  };

  // ---- the pages of an older version released again as a new one
  const rollback = (a: PackApp, v: PackVersion) => {
    const newer = a.versions.filter((x) => x.version > v.version && !x.withdrawn);
    const withdraw = new Set(newer.map((x) => x.version));
    const [must, setMust] = createSignal(false);
    const [err, setErr] = createSignal('');
    openModal({
      title: T('appPacks.rollbackTitle', 'Roll {app} back to {version}', { app: a.app, version: v.version }),
      body: () => (
        <div class='cms-app-pack-rollback'>
          <div class='cms-hint' style='margin-bottom:8px'>
            {T('appPacks.rollbackText', 'Apps only take newer versions: the pages of {version} are released as a new version, so that every app gets them again.', { version: v.version })}
          </div>
          {newer.length ? (
            <Row label={T('appPacks.rollbackWithdraw', 'Withdraw')} hint={T('appPacks.rollbackWithdrawHint', 'The versions that went wrong: apps that don\'t have them yet don\'t get them.')}>
              {newer.map((x) => (
                <label style='margin-right:10px'>
                  <input type='checkbox' checked onChange={(e: any) => (e.target.checked ? withdraw.add(x.version) : withdraw.delete(x.version))} /> {String(x.version)}
                </label>
              ))}
            </Row>
          ) : null}
          <Row label={T('appPacks.must', 'At once')} hint={T('appPacks.mustHint', 'Apps with an older pack load this one at once, without asking (the oldest allowed becomes this version).')}>
            <label>
              <input type='checkbox' class='cms-app-pack-must' onChange={(e: any) => setMust(e.target.checked)} /> {T('appPacks.mustText', 'apps load it at once')}
            </label>
          </Row>
          <div class='cms-error'>{err}</div>
        </div>
      ),
      ok: async () => {
        const r = await withKey((confirmKey) => call('admin/app-packs/rollback', { app: a.app, from: v.version, withdraw: [...withdraw], must: must(), confirmKey }));
        if (!r) return false;
        if (r.status !== 'ok') {
          setErr(r.message || r.code);
          return false;
        }
        await answer(r, T('appPacks.rolledBack', '{app} {version} is released with the pages of {from}.', { app: a.app, version: r.result?.version, from: v.version }));
      },
      okText: T('appPacks.rollback', 'Roll back'),
    });
  };

  const withdraw = async (a: PackApp, v: PackVersion) => {
    if (!v.withdrawn) {
      const sure = await askSure(
        T('appPacks.withdrawQ', 'Withdraw {app} {version}? Apps that have not taken it yet get the one before; apps that use it keep it until a newer one is released.', { app: a.app, version: v.version }),
        { title: T('appPacks.withdraw', 'Withdraw'), okText: T('appPacks.withdraw', 'Withdraw'), destructive: true },
      );
      if (!sure) return false;
    }
    return answer(await call('admin/app-packs/withdraw', { app: a.app, version: v.version, withdrawn: !v.withdrawn }));
  };
  const remove = async (a: PackApp, v: PackVersion) => {
    const sure = await askSure(T('appPacks.deleteQ', 'Delete the file of {app} {version}? Its record stays; it can\'t be downloaded or rolled back to any more.', { app: a.app, version: v.version }), {
      title: T('appPacks.delete', 'Delete'),
      okText: T('appPacks.delete', 'Delete'),
      destructive: true,
    });
    return sure && answer(await call('admin/app-packs/delete', { app: a.app, version: v.version }));
  };
  const promote = async (a: PackApp, v: PackVersion) => {
    const sure = await askSure(T('appPacks.promoteQ', 'Make the preview {version} the release? Every app takes it at its next check.', { version: v.version }), { title: T('appPacks.promote', 'Make it the release') });
    return sure && answer(await call('admin/app-packs/release-preview', { app: a.app, version: v.version }), T('appPacks.promoted', '{app} {version} is the release now.', { app: a.app, version: v.version }));
  };

  // ---- one version: what it is, its pages, what changed, its downloads; what may be done with it
  const details = async (a: PackApp, v: PackVersion) => {
    const r = await call(`admin/app-packs/version?app=${encodeURIComponent(a.app)}&version=${v.version}`);
    if (r.status !== 'ok') return setError(r.message || r.code);
    const act = (fn: () => Promise<unknown>) => async () => {
      if ((await fn()) !== false) closeModal();
    };
    const fact = (label: string, value: any) => (
      <div style='display:flex;gap:8px;padding:2px 0'>
        <span class='cms-hint' style='width:110px;flex:none'>{label}</span>
        <span style='word-break:break-all'>{value}</span>
      </div>
    );
    openModal({
      title: T('appPacks.detailsTitle', '{app} {version}', { app: a.app, version: v.version }),
      wide: true,
      body: () => (
        <div class='cms-app-pack-details'>
          {fact(T('appPacks.how', 'Came'), howText(v) || '?')}
          {fact(T('appPacks.made', 'Made'), timeText(v.made))}
          {fact(T('appPacks.releasedAt', 'Released'), `${timeText(v.at)} · ${v.by}`)}
          {v.note ? fact(T('appPacks.note', 'Note'), v.note) : null}
          {fact(T('appPacks.content', 'In it'), T('appPacks.contentText', '{pages} pages and frames, {media} pictures, languages {langs}', { pages: v.pages ?? '?', media: v.media ?? '?', langs: (v.langs || []).join(', ') || '?' }))}
          {fact(T('appPacks.size', 'Size'), `${sizeText(v.size)} · SHA-256 ${v.sha256.slice(0, 12)}…`)}
          {v.keyId !== undefined ? fact(T('appPacks.key', 'Key'), keyText(v.keyId)) : null}
          {fact(T('appPacks.devices', 'Devices'), T('appPacks.devicesText', '{n} use it; {c} can\'t read it', { n: v.devices, c: v.cannot }))}
          {fact(T('appPacks.downloads', 'Downloads'), T('appPacks.downloadsText', '{done} done, {started} started (30 days)', { done: v.downloads, started: v.started }))}
          {v.deleted ? fact(T('appPacks.deleted', 'deleted'), `${timeText(v.deleted.at)} · ${v.deleted.by}`) : v.pruned ? fact(T('appPacks.pruned', 'not kept'), timeText(v.pruned)) : null}
          <div style='margin-top:8px'>{bars(r.daily.map((d: any) => ({ day: d.day, done: d.done })), 'cms-app-pack-version-bars')}</div>
          {r.changes ? (
            <div style='margin-top:8px'>
              <div class='cms-hint'>{T('appPacks.againstBefore', 'Against {version}: {changed} changed, {added} new, {removed} gone', { version: r.before, changed: r.changes.changed.length, added: r.changes.added.length, removed: r.changes.removed.length })}</div>
              {changesView(r.changes)}
            </div>
          ) : null}
          {r.pages ? keys(T('appPacks.pagesIn', 'Pages'), r.pages.map((p: any) => (p.path ? `${p.path} (${p.id})` : `${p.id} [${p.kind}]`)), 'cms-app-pack-pages') : null}
          {may() ? (
            <div class='cms-line' style='gap:6px;margin-top:12px;flex-wrap:wrap'>
              {v.file && !v.preview ? <button class='cms-btn small cms-app-pack-rollback' onClick={() => rollback(a, v)}>{T('appPacks.rollbackTo', 'Roll back to this')}</button> : null}
              {v.preview && v.file && !v.withdrawn ? <button class='cms-btn small cms-app-pack-promote' onClick={act(() => promote(a, v))}>{T('appPacks.promote', 'Make it the release')}</button> : null}
              {v.file ? (
                <button class='cms-btn small cms-app-pack-withdraw' onClick={act(() => withdraw(a, v))}>
                  {v.withdrawn ? T('appPacks.giveBack', 'Give back') : T('appPacks.withdraw', 'Withdraw')}
                </button>
              ) : null}
              {v.file && v.version !== a.latest ? <button class='cms-btn small cms-app-pack-delete' onClick={act(() => remove(a, v))}>{T('appPacks.delete', 'Delete')}</button> : null}
            </div>
          ) : null}
          {v.file ? (
            <a class='cms-btn small cms-app-pack-download' style='display:inline-block;margin-top:8px' href={`/api/cms/admin/app-packs/file?app=${encodeURIComponent(a.app)}&version=${v.version}`}>
              {T('appPacks.download', 'Download the file')}
            </a>
          ) : null}
        </div>
      ),
    });
  };

  const setMin = (a: PackApp) => {
    let min = String(a.min || '');
    const [err, setErr] = createSignal('');
    openModal({
      title: T('appPacks.minTitle', 'The oldest version of {app} that may be used', { app: a.app }),
      body: () => (
        <div>
          <Row label={T('appPacks.min', 'Oldest allowed')} hint={T('appPacks.minHint', 'An app with an older pack loads the latest at once (it is not asked whether now or at the next start). Empty or 0: any.')}>
            <input class='cms-input cms-app-pack-min' type='number' min='0' value={min} onInput={(e: any) => (min = e.target.value)} />
          </Row>
          <div class='cms-error'>{err}</div>
        </div>
      ),
      ok: async () => {
        const n = Number(min || 0);
        if (!Number.isInteger(n) || n < 0) {
          setErr(T('appPacks.aVersion', 'A version (a whole number; 0: any)'));
          return false;
        }
        const r = await call('admin/app-packs/min', { app: a.app, min: n });
        if (r.status !== 'ok') {
          setErr(r.message || r.code);
          return false;
        }
        await load();
      },
      okText: T('appPacks.save', 'Save'),
    });
  };

  // ---- the options of the packs made here, the files kept, the preview code; a new app
  const settings = (a: PackApp | null) => {
    let name = a?.app || '';
    let include = (a?.options.include || []).join('\n');
    let exclude = (a?.options.exclude || []).join('\n');
    let langs = (a?.options.langs || []).join(', ');
    let media = a?.options.media !== false;
    let keep = String(a?.keep || 10);
    const [code, setCode] = createSignal(a?.previewCode || '');
    const [err, setErr] = createSignal('');
    openModal({
      title: a ? T('appPacks.settingsTitle', 'The packs of {app}', { app: a.app }) : T('appPacks.addTitle', 'A new app'),
      wide: true,
      body: () => (
        <div class='cms-app-pack-settings'>
          {a ? null : (
            <Row label={T('appPacks.appName', 'Name')} hint={T('appPacks.appNameHint', 'As "lupineCms": { "pack": { "name" } } of the package.json of the app')}>
              <input class='cms-input cms-app-pack-name' onInput={(e: any) => (name = e.target.value.trim())} />
            </Row>
          )}
          <Row label={T('appPacks.include', 'Pages')} hint={T('appPacks.includeHint', 'Paths (/menu), starts of paths (/p/*) or ids, one a line; empty: every page everybody may see')}>
            <textarea class='cms-input cms-app-pack-include' rows={3} style='width:100%' onInput={(e: any) => (include = e.target.value)}>{include}</textarea>
          </Row>
          <Row label={T('appPacks.exclude', 'Not these')}>
            <textarea class='cms-input cms-app-pack-exclude' rows={2} style='width:100%' onInput={(e: any) => (exclude = e.target.value)}>{exclude}</textarea>
          </Row>
          <Row label={T('appPacks.langs', 'Languages')} hint={T('appPacks.langsHint', 'Codes (zh, en); empty: every language of the site')}>
            <input class='cms-input cms-app-pack-langs' value={langs} onInput={(e: any) => (langs = e.target.value)} />
          </Row>
          <Row label={T('appPacks.media', 'Pictures')}>
            <label>
              <input type='checkbox' checked={media} onChange={(e: any) => (media = e.target.checked)} /> {T('appPacks.mediaText', 'the pictures the pages show go in (the app downloads the others)')}
            </label>
          </Row>
          {a ? (
            <Row label={T('appPacks.keep', 'Files kept')} hint={T('appPacks.keepHint', 'The files of the newest releases (previews and deleted ones aside), and of the versions devices use; older ones can\'t be rolled back to')}>
              <input class='cms-input cms-app-pack-keep' type='number' min='1' max='100' value={keep} onInput={(e: any) => (keep = e.target.value)} />
            </Row>
          ) : null}
          {a ? (
            <Row label={T('appPacks.previewCode', 'Preview code')} hint={T('appPacks.previewCodeHint', 'What testers enter in the app: 6 to 20 letters and digits (the block Preview of the content); empty: no previews, and apps with one go back to the release')}>
              <div class='cms-line' style='gap:6px'>
                <input class='cms-input cms-app-pack-code' maxLength={20} value={code} style='width:180px' onInput={(e: any) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 20))} />
                <button class='cms-btn small' onClick={() => setCode(randomCode())}>{T('appPacks.random', 'Random')}</button>
              </div>
            </Row>
          ) : null}
          <div class='cms-error'>{err}</div>
        </div>
      ),
      ok: async () => {
        const options = { include: lines(include), exclude: lines(exclude), langs: lines(langs), media };
        if (!a) {
          const r = await call('admin/app-packs/add', { app: name, options });
          if (r.status !== 'ok') return (setErr(r.message || r.code), false);
          return void (await answer(r));
        }
        if (code() && code() !== a.previewCode && !/^[A-Za-z0-9]{6,20}$/.test(code())) return (setErr(T('appPacks.codeDigits', 'The preview code: 6 to 20 letters and digits.')), false);
        const r = await call('admin/app-packs/options', { app: a.app, options, keep: Number(keep) });
        if (r.status !== 'ok') return (setErr(r.message || r.code), false);
        if (code() !== (a.previewCode || '')) {
          const c = await call('admin/app-packs/preview-code', { app: a.app, code: code() });
          if (c.status !== 'ok') return (setErr(c.message || c.code), false);
        }
        await load();
      },
      okText: T('appPacks.save', 'Save'),
    });
  };

  // ---- devadmin: who may change packs
  const people = (list: Admins) => {
    const chosen = new Set(list.admins);
    openModal({
      title: T('appPacks.adminsTitle', 'Who may release packs'),
      body: () => (
        <div class='cms-app-pack-admins'>
          <div class='cms-hint' style='margin-bottom:8px'>
            {T('appPacks.adminsText', 'devadmin always may. The editors here have opened App packs; those ticked may release, roll back, withdraw and delete packs and change their settings.')}
          </div>
          {list.editors.length ? (
            list.editors.map((e) => (
              <label style='display:block;padding:3px 0'>
                <input type='checkbox' checked={chosen.has(e.id)} onChange={(x: any) => (x.target.checked ? chosen.add(e.id) : chosen.delete(e.id))} /> {`${e.name} (${e.id})`}{' '}
                <span class='cms-hint'>{timeText(e.at)}</span>
              </label>
            ))
          ) : (
            <div class='cms-hint'>{T('appPacks.adminsNone', 'No editor has opened App packs yet: they appear here when they have.')}</div>
          )}
        </div>
      ),
      ok: async () => void (await answer(await call('admin/app-packs/admins', { ids: [...chosen] }))),
      okText: T('appPacks.save', 'Save'),
    });
  };

  // ---- a pack file released here (as lupine-cms app-pack release <file> does)
  const pickFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.lcp';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      setNote('');
      const bytes = new Uint8Array(await f.arrayBuffer());
      const app = appOfPack(bytes);
      if (!app) return setError(T('appPacks.notAPack', 'Not a pack (lupine-cms app-pack build makes them)'));
      const r = await withKey((confirmKey) => call('admin/app-packs/put', { app, data: base64Of(bytes), confirmKey }));
      if (r) await answer(r, T('appPacks.released', '{app} {version} is released: apps take it at their next check.', { app, version: r.result?.version }));
    };
    input.click();
  };

  const tags = (a: PackApp, v: PackVersion) => {
    const t: string[] = [];
    if (v.version === a.latest) t.push(T('appPacks.latest', 'latest'));
    if (v.preview) t.push(T('appPacks.previewTag', 'preview'));
    if (v.deleted) t.push(T('appPacks.deleted', 'deleted'));
    else if (v.pruned) t.push(T('appPacks.pruned', 'not kept'));
    else if (v.withdrawn) t.push(T('appPacks.withdrawn', 'withdrawn'));
    if (a.min && v.version < a.min) t.push(T('appPacks.tooOld', 'too old'));
    return t.length ? ` (${t.join(', ')})` : '';
  };

  const appView = (a: PackApp) => (
    <div class={`cms-app-pack cms-app-pack-${a.app}`} style='margin-bottom:24px'>
      <div class='cms-line' style='gap:8px;align-items:baseline;flex-wrap:wrap'>
        <b style='font-size:15px'>{a.app}</b>
        <span class='cms-hint'>
          {a.latest ? T('appPacks.latestIs', 'latest {version}', { version: a.latest }) : T('appPacks.noneGiven', 'none given to apps')}
          {a.preview ? ` · ${T('appPacks.previewIs', 'preview {version}', { version: a.preview })}` : ''}
          {a.previewing ? ` · ${T('appPacks.previewing', 'devices with the preview code: {n}', { n: a.previewing })}` : ''}
          {a.min ? ` · ${T('appPacks.minIs', 'oldest allowed {version}', { version: a.min })}` : ''}
          {` · ${keyText(a.keyId)}`}
        </span>
        <span class='cms-grow'></span>
        {may() ? <button class='cms-btn small primary cms-app-pack-build' onClick={() => void build(a)}>{T('appPacks.build', 'Make and release…')}</button> : null}
        {may() ? <button class='cms-btn small cms-app-pack-settings-btn' onClick={() => settings(a)}>{T('appPacks.settings', 'Settings…')}</button> : null}
        {may() ? <button class='cms-btn small cms-app-pack-min-btn' onClick={() => setMin(a)}>{T('appPacks.min', 'Oldest allowed')}…</button> : null}
      </div>
      {a.changes ? (
        <div class='cms-app-pack-changes' style='margin:6px 0'>
          {a.changes.changed.length + a.changes.removed.length + a.changes.added.length ? (
            <div class='cms-notice'>
              {T('appPacks.changedSince', 'Since {version}: {changed} changed, {added} new, {removed} gone. Apps get these from the server until a new pack is released.', {
                version: a.changes.version, changed: a.changes.changed.length, added: a.changes.added.length, removed: a.changes.removed.length,
              })}
              {changesView(a.changes)}
            </div>
          ) : (
            <div class='cms-hint'>{T('appPacks.same', 'The pages in {version} are as published now.', { version: a.changes.version })}</div>
          )}
        </div>
      ) : null}
      <div class='cms-hint' style='margin-top:6px'>
        {T('appPacks.dailyTitle', 'Downloads done in the last 30 days: {n}', { n: a.daily.reduce((n, d) => n + d.done, 0) })}
      </div>
      {bars(a.daily, 'cms-app-pack-bars')}
      <table class='cms-table' style='width:100%;font-size:12px;margin-top:6px'>
        <tr>
          <th style='text-align:left'>{T('appPacks.version', 'Version')}</th>
          <th style='text-align:left'>{T('appPacks.how', 'Came')}</th>
          <th style='text-align:left'>{T('appPacks.made', 'Made')}</th>
          <th style='text-align:left'>{T('appPacks.releasedAt', 'Released')}</th>
          <th style='text-align:left'>{T('appPacks.note', 'Note')}</th>
          <th style='text-align:right'>{T('appPacks.size', 'Size')}</th>
          <th style='text-align:right' title={T('appPacks.devicesHint', 'Devices that asked in the last 30 days, by the version they had')}>{T('appPacks.devices', 'Devices')}</th>
          <th style='text-align:right' title={T('appPacks.cannotHint', 'Devices that could not read it (built with another key, or an older lupine.cms): they ask their visitors to update the app')}>
            {T('appPacks.cannot', 'Can\'t read')}
          </th>
          <th style='text-align:right' title={T('appPacks.downloadsHint', 'Downloads done in the last 30 days')}>{T('appPacks.downloads', 'Downloads')}</th>
          <th></th>
        </tr>
        {a.versions.map((v) => (
          <tr class={`cms-app-pack-v cms-app-pack-v${v.version}`} style={v.withdrawn || !v.file ? 'opacity:.55' : ''}>
            <td style='white-space:nowrap'>
              <b>{v.version}</b>
              {tags(a, v)}
            </td>
            <td>{howText(v)}</td>
            <td>{timeText(v.made)}</td>
            <td>{`${timeText(v.at)} · ${v.by}`}</td>
            <td style='max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' title={v.note || ''}>{v.note || ''}</td>
            <td style='text-align:right'>{sizeText(v.size)}</td>
            <td style='text-align:right'>{v.devices}</td>
            <td style={`text-align:right;${v.cannot ? 'color:var(--cms-red);font-weight:600' : ''}`}>{v.cannot}</td>
            <td style='text-align:right'>{v.downloads}</td>
            <td style='white-space:nowrap;text-align:right'>
              <button class='cms-btn small cms-app-pack-details-btn' onClick={() => void details(a, v)}>{T('appPacks.details', 'Details')}</button>
            </td>
          </tr>
        ))}
      </table>
    </div>
  );

  return (
    <div css={panelCss} class='cms-app-packs' style='padding:12px 16px;max-width:1100px'>
      <div class='cms-line' style='gap:8px;margin-bottom:10px;flex-wrap:wrap'>
        <span class='cms-hint cms-grow'>
          {T('appPacks.intro', 'The pages packed into native apps. An app starts with its pack and asks a while later whether there is a newer one; it downloads it and uses it now or at its next start.')}
        </span>
        {may() ? <button class='cms-btn cms-app-pack-add' onClick={() => settings(null)}>{T('appPacks.add', '+ App')}</button> : null}
        {() => (admins() ? <button class='cms-btn cms-app-pack-pick' onClick={pickFile}>{T('appPacks.releaseFile', 'Release a pack file…')}</button> : null)}
        {() => (admins() ? <button class='cms-btn cms-app-pack-admins-btn' onClick={() => people(admins()!)}>{T('appPacks.admins', 'Who may release…')}</button> : null)}
        <button class='cms-btn' onClick={() => void load()}>{T('appPacks.reload', 'Reload')}</button>
      </div>
      {() => (apps() && !may() ? <div class='cms-hint' style='margin-bottom:8px'>{T('appPacks.onlyLook', 'You may look; devadmin and the editors devadmin allows release packs.')}</div> : null)}
      <div class='cms-error'>{error}</div>
      <div class='cms-ok' style='color:var(--cms-green)'>{note}</div>
      {() => {
        const list = apps();
        if (!list) return null;
        if (!list.length)
          return (
            <div class='cms-notice cms-app-packs-none'>
              {T('appPacks.none', 'No app has a pack released here yet. In the project of the app:')}
              <pre class='cms-code' style='margin:6px 0 0'>{'lupine-cms app-pack build --app=<folder of the app> --env=.env\nlupine-cms app-pack release --app=<folder of the app> --to=<this site> --env=.env'}</pre>
              {may() ? <div class='cms-hint' style='margin-top:6px'>{T('appPacks.noneAdd', 'Or + App here, then Make and release.')}</div> : null}
            </div>
          );
        return <div>{list.map(appView)}</div>;
      }}
      <ModalHost />
    </div>
  );
};
