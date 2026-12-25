/** @jsxImportSource lupine.web */
// Packages of the design: each page, frame, global block, menu, collection, flow and step of code is in one package or
// in the draft area (copies and tries: never exported or released). A package is checked (what it points to outside
// itself), exported as a file, or released to a live site (compared there first, then written); a package file is
// released on this site too (Release a file here).

import { createSignal, onMount } from 'lupine.web';
import type { BundleItem, BundleResult } from '../shared/bundle';
import type { PackageCheck, PackageInfo, PackageItem, PackageItemRef, ReleaseTarget } from '../shared/packages';
import { PACKAGE_NAME } from '../shared/packages';
import { putMediaFiles, ResultTable } from './bundle';
import { call } from './store';
import { askSure, ModalHost, openModal, panelCss, Row, T, timeText } from './ui';

const KIND: { [k: string]: string } = { page: 'Page', frame: 'Frame', global: 'Global block', menu: 'Menu', collection: 'Collection', flow: 'Flow', step: 'Step of code', module: 'Code module' };
const kindOf = (i: PackageItem) => (i.kind === 'page' ? i.type || 'page' : i.kind);
const kindText = (k: string) => T(`packages.kind.${k}`, KIND[k] || k);
const DRAFT = '';
const keyOf = (i: PackageItemRef) => `${i.kind}:${i.name}`;

interface State {
  packages: PackageInfo[];
  items: PackageItem[];
  current: string;
  targets: ReleaseTarget[];
}

export const CmsPackagesPanel = () => {
  const [state, setState] = createSignal<State>({ packages: [], items: [], current: '', targets: [] });
  const [filter, setFilter] = createSignal<string>('*');
  const [chosen, setChosen] = createSignal<Set<string>>(new Set());
  const [error, setError] = createSignal('');
  const [busy, setBusy] = createSignal('');
  const [check, setCheck] = createSignal<{ name: string; check: PackageCheck } | null>(null);
  const [result, setResult] = createSignal<{ title: string; r: BundleResult; release?: () => Promise<void> } | null>(null);

  const load = async () => {
    const r = await call('admin/packages');
    if (r.status !== 'ok') return setError(r.message || r.code);
    setState({ packages: r.packages, items: r.items, current: r.current, targets: r.targets });
  };
  onMount(load);
  const answer = async (r: any) => {
    if (r.status !== 'ok') {
      setError(r.message || r.code);
      return false;
    }
    setError('');
    return true;
  };

  // ---- a package: new, or its settings
  const edit = (p?: PackageInfo) => {
    const s = state();
    let name = p?.name || '';
    let label = p?.label || '';
    let version = p?.version || '1.0.0';
    let description = p?.description || '';
    const requires = new Set(p?.requires || []);
    const records = new Set(p?.records || []);
    let site = !!p?.site;
    const [err, setErr] = createSignal('');
    const mine = s.items.filter((i) => i.kind === 'collection' && (!p || i.package === p.name));
    openModal({
      title: p ? `${T('packages.package', 'Package')} ${p.name}` : T('packages.newPackage', 'New package'),
      body: () => (
        <div class='cms-package-edit'>
          {p ? null : (
            <Row label={T('packages.name', 'Name')} hint={T('packages.nameHint', 'a-z, 0-9, _ and -: shop, blog, core')}>
              <input class='cms-input cms-code cms-package-name' onInput={(e: any) => (name = e.target.value.trim())} />
            </Row>
          )}
          <Row label={T('packages.label', 'Label')}>
            <input class='cms-input cms-package-label' value={label} onInput={(e: any) => (label = e.target.value)} />
          </Row>
          <Row label={T('packages.version', 'Version')} hint={T('packages.versionHint', 'What the next export or release is (1.0.0, 2026-12-19 …); the live site lists its releases')}>
            <input class='cms-input cms-code cms-package-version' value={version} onInput={(e: any) => (version = e.target.value)} />
          </Row>
          <Row label={T('packages.description', 'Description')}>
            <input class='cms-input' value={description} onInput={(e: any) => (description = e.target.value)} />
          </Row>
          <Row label={T('packages.requires', 'Needs')} hint={T('packages.requiresHint', 'Packages that must be on the live site first: what this one points to may be in them')}>
            <div style='display:flex;flex-wrap:wrap;gap:8px'>
              {s.packages
                .filter((x) => x.name !== p?.name)
                .map((x) => (
                  <label class='cms-line'>
                    <input type='checkbox' checked={requires.has(x.name)} onChange={(e: any) => (e.target.checked ? requires.add(x.name) : requires.delete(x.name))} />
                    <span class='cms-code'>{x.name}</span>
                  </label>
                ))}
              {s.packages.length < 2 ? <span class='cms-hint'>{T('packages.noOther', 'No other package')}</span> : null}
            </div>
          </Row>
          <Row label={T('packages.records', 'Records that go with it')} hint={T('packages.recordsHint', 'Categories, settings …: written where the collection is empty on the live site')}>
            <div style='display:flex;flex-wrap:wrap;gap:8px'>
              {mine.map((c) => (
                <label class='cms-line'>
                  <input type='checkbox' checked={records.has(c.name)} onChange={(e: any) => (e.target.checked ? records.add(c.name) : records.delete(c.name))} />
                  <span class='cms-code'>{c.name}</span>
                </label>
              ))}
              {mine.length ? null : <span class='cms-hint'>{T('packages.noCollections', 'No collection in it')}</span>}
            </div>
          </Row>
          <Row label={T('packages.site', 'Settings of the site')}>
            <label class='cms-line'>
              <input type='checkbox' class='cms-package-site' checked={site} onChange={(e: any) => (site = e.target.checked)} />
              {T('packages.siteHint', 'Go with it: languages, texts, colors (the live site gets what it lacks)')}
            </label>
          </Row>
          <div class='cms-error'>{err}</div>
        </div>
      ),
      ok: async () => {
        if (!p && !PACKAGE_NAME.test(name)) return (setErr(T('packages.badName', 'The name: a-z, 0-9, _ and -, starting with a letter')), false);
        const r = await call('admin/package/save', { isNew: !p, package: { name: p?.name || name, label, version, description, requires: [...requires], records: [...records], site } });
        if (r.status !== 'ok') return (setErr(r.message || r.code), false);
        await load();
      },
      okText: T('ui.save', 'Save'),
    });
  };
  const remove = async (p: PackageInfo) => {
    if (!(await askSure(T('packages.deleteSure', 'Delete the package {name}? What is in it stays and goes to the draft area.', { name: p.name }), { destructive: true, okText: T('ui.delete', 'Delete') }))) return;
    await answer(await call('admin/package/delete', { name: p.name }));
    await load();
  };

  // ---- what is in each
  const move = async (items: PackageItemRef[], to: string) => {
    if (!items.length) return;
    if (await answer(await call('admin/package/move', { items: items.map(({ kind, name }) => ({ kind, name })), package: to || null }))) {
      setChosen(new Set<string>());
      await load();
      const c = check();
      if (c) await runCheck(c.name);
    }
  };
  const setCurrent = async (name: string) => {
    if (await answer(await call('admin/package/current', { name }))) await load();
  };

  // ---- check, export
  const runCheck = async (name: string) => {
    setResult(null);
    const r = await call(`admin/package/check?name=${encodeURIComponent(name)}`);
    if (await answer(r)) setCheck({ name, check: r.check });
  };
  const download = async (p: PackageInfo) => {
    const r = await call(`admin/package/check?name=${encodeURIComponent(p.name)}`);
    if (!(await answer(r))) return;
    const c: PackageCheck = r.check;
    if (c.problems.some((x) => x.kind !== 'missing')) return setCheck({ name: p.name, check: c });
    // a download (Content-Disposition): the page stays
    location.href = `/api/cms/admin/package/export?name=${encodeURIComponent(p.name)}`;
  };

  // ---- releases
  const editTarget = (t?: ReleaseTarget) => {
    let name = t?.name || '';
    let url = t?.url || 'https://';
    let key = '';
    const [err, setErr] = createSignal('');
    openModal({
      title: t ? `${T('packages.target', 'Live site')} ${t.name}` : T('packages.newTarget', 'New live site'),
      body: () => (
        <div class='cms-target-edit'>
          {t ? null : (
            <Row label={T('packages.name', 'Name')}>
              <input class='cms-input cms-target-name' onInput={(e: any) => (name = e.target.value.trim())} />
            </Row>
          )}
          <Row label={T('packages.address', 'Address')} hint={T('packages.addressHint', 'Of the live site: https://shop.example.com')}>
            <input class='cms-input cms-code cms-target-url' value={url} onInput={(e: any) => (url = e.target.value.trim())} />
          </Row>
          <Row label={T('packages.key', 'Key')} hint={t?.hasKey ? T('packages.keyKept', 'Empty: the one it has stays') : T('packages.keyHint', 'A token of the Access tokens page of the live site (or <DEV_ADMIN_USER>:<password>). Kept on this site, never shown again')}>
            <input class='cms-input cms-code cms-target-key' type='password' autocomplete='off' onInput={(e: any) => (key = e.target.value.trim())} />
          </Row>
          <div class='cms-error'>{err}</div>
        </div>
      ),
      ok: async () => {
        const r = await call('admin/package/targets', { target: { name: t?.name || name, url, key } });
        if (r.status !== 'ok') return (setErr(r.message || r.code), false);
        await load();
      },
      okText: T('ui.save', 'Save'),
    });
  };
  const removeTarget = async (t: ReleaseTarget) => {
    if (!(await askSure(T('packages.removeTargetSure', 'Forget the live site {name} (and its key)?', { name: t.name }), { destructive: true }))) return;
    await answer(await call('admin/package/targets', { target: { name: t.name }, remove: true }));
    await load();
  };
  const release = async (p: PackageInfo, target: string) => {
    setCheck(null);
    setResult(null);
    setBusy(T('packages.comparing', 'Comparing with {target}…', { target }));
    const r = await call('admin/package/release', { name: p.name, target, write: false });
    setBusy('');
    if (!(await answer(r))) return;
    const res: BundleResult = r.result;
    const ok = !res.items.some((i) => i.action === 'error');
    setResult({
      title: T('packages.releaseOf', '{name} {version} on {target}', { name: p.name, version: p.version, target }),
      r: res,
      release: ok
        ? async () => {
            if (!(await askSure(T('packages.releaseSure', 'Release {name} {version} on {target} now? What is listed as removed is deleted there.', { name: p.name, version: p.version, target }), { okText: T('packages.release', 'Release') }))) return;
            setBusy(T('packages.releasing', 'Releasing…'));
            const w = await call('admin/package/release', { name: p.name, target, write: true });
            setBusy('');
            if (await answer(w)) setResult({ title: T('packages.releasedOn', 'Released on {target}', { target }), r: w.result });
          }
        : undefined,
    });
  };
  const chooseTarget = (p: PackageInfo) => {
    const ts = state().targets;
    if (!ts.length) return editTarget();
    if (ts.length === 1) return void release(p, ts[0].name);
    let target = ts[0].name;
    openModal({
      title: T('packages.releaseTo', 'Release {name} to', { name: p.name }),
      body: () => (
        <select class='cms-input cms-release-target' onChange={(e: any) => (target = e.target.value)}>
          {ts.map((t) => (
            <option value={t.name}>{`${t.name} (${t.url})`}</option>
          ))}
        </select>
      ),
      ok: () => void release(p, target),
      okText: T('packages.compare', 'Compare'),
    });
  };

  // ---- a package file released here
  const pickFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      setCheck(null);
      setResult(null);
      let bundle: any;
      try {
        bundle = JSON.parse(await f.text());
      } catch {
        return setError(T('bundle.notAJsonFile', 'Not a JSON file'));
      }
      if (!bundle?.package?.name) return setError(T('packages.notAPackage', 'Not the file of a package (Packages › Export)'));
      const { media, ...rest } = bundle;
      const names = (media || []).map((x: any) => ({ name: x.name, data: '' }));
      const r = await call('admin/package/import', { bundle: { ...rest, media: names }, write: false });
      if (!(await answer(r))) return;
      const ok = !r.result.items.some((i: BundleItem) => i.action === 'error');
      setResult({
        title: T('packages.fileHere', '{name} {version} (a file) on this site', { name: bundle.package.name, version: bundle.package.version }),
        r: r.result,
        release: ok
          ? async () => {
              if (!(await askSure(T('packages.releaseHereSure', 'Release {name} {version} on this site? What is listed as removed is deleted.', { name: bundle.package.name, version: bundle.package.version }), { okText: T('packages.release', 'Release') }))) return;
              const put = media?.length ? await putMediaFiles(media, setBusy) : [];
              setBusy(T('packages.releasing', 'Releasing…'));
              const w = await call('admin/package/import', { bundle: rest, write: true });
              setBusy('');
              if (await answer(w)) {
                setResult({ title: T('packages.releasedHere', 'Released on this site'), r: { ...w.result, items: [...put, ...w.result.items] } });
                await load();
              }
            }
          : undefined,
      });
    };
    input.click();
  };

  // ---- the page
  const shown = () => {
    const f = filter();
    return state().items.filter((i) => f === '*' || (f === DRAFT ? !i.package : i.package === f));
  };
  const toggle = (i: PackageItem, on: boolean) => {
    const next = new Set(chosen());
    on ? next.add(keyOf(i)) : next.delete(keyOf(i));
    setChosen(next);
  };
  const count = (name: string) => state().items.filter((i) => i.package === name).length;
  const PackageSelect = (p: { value: string; onChange: (v: string) => void; class?: string; draftText?: string }) => (
    <select class={`cms-input ${p.class || ''}`} style='width:auto' onChange={(e: any) => p.onChange(e.target.value)}>
      {() => [
        ...(p.value === '-' ? [<option value='-' selected>{T('packages.moveTo', 'Move the chosen to…')}</option>] : []),
        <option value={DRAFT} selected={!p.value}>{p.draftText || T('packages.draftArea', 'Draft area')}</option>,
        ...state().packages.map((x) => (
          <option value={x.name} selected={p.value === x.name}>{x.name}</option>
        )),
      ]}
    </select>
  );

  const CheckView = () => {
    const c = check();
    if (!c) return null;
    const what: { [k: string]: string } = {
      draft: T('packages.problem.draft', 'is in the draft area'),
      other: T('packages.problem.other', 'is in another package'),
      missing: T('packages.problem.missing', 'is not there (left out)'),
    };
    const pkg = state().packages.find((p) => p.name === c.name);
    return (
      <div class='cms-package-check' style='margin-top:12px'>
        <h3 style='margin:0 0 6px'>{T('packages.checkOf', 'Check of {name}', { name: c.name })}</h3>
        {c.check.problems.length ? null : <div style='color:var(--cms-green);font-weight:600'>{T('packages.noProblems', 'Everything it points to is in it or in a package it needs.')}</div>}
        <table class='cms-table' style='width:100%;font-size:12px'>
          {c.check.problems.map((x) => (
            <tr class={`cms-problem-${x.kind}`}>
              <td class='cms-code'>{`${x.from.kind}:${x.from.name}`}</td>
              <td>{T('packages.pointsTo', 'points to')}</td>
              <td class='cms-code'>{`${x.to.kind}:${x.to.name}`}</td>
              <td class={x.kind === 'missing' ? 'cms-hint' : 'cms-error'}>{what[x.kind]}{x.package ? ` (${x.package})` : ''}</td>
              <td style='white-space:nowrap'>
                {x.kind !== 'missing' ? (
                  <button class='cms-btn small cms-problem-add' onClick={() => void move([x.to], c.name)}>{T('packages.addToIt', 'Put it in {name}', { name: c.name })}</button>
                ) : null}
                {x.kind === 'other' && x.package && pkg ? (
                  <button class='cms-btn small cms-problem-need' onClick={async () => {
                    if (await answer(await call('admin/package/save', { package: { ...pkg, requires: [...(pkg.requires || []), x.package] } }))) (await load(), await runCheck(c.name));
                  }}>{T('packages.needIt', 'Needs {name}', { name: x.package })}</button>
                ) : null}
              </td>
            </tr>
          ))}
        </table>
        {c.check.drafts.length ? <div class='cms-hint'>{T('packages.neverPublished', 'Never published (they go as drafts): {list}', { list: c.check.drafts.join(', ') })}</div> : null}
        {c.check.media.length ? <div class='cms-hint'>{T('packages.mediaUsed', 'Media files with it: {n}', { n: c.check.media.length })}</div> : null}
      </div>
    );
  };

  return (
    <div css={panelCss} class='cms-packages' style='padding:12px 16px;max-width:1100px'>
      <div class='cms-hint' style='margin-bottom:8px'>
        {T('packages.intro', 'Each page, frame, global block, menu, collection, flow and step of code is in a package, or in the draft area. A package is exported or released as a whole; the draft area (copies, tries) never is. A release adds and replaces what changed and removes what the package no longer has; the records of the live site stay.')}
      </div>
      <div class='cms-line' style='gap:8px;margin-bottom:10px'>
        <span>{T('packages.newGoTo', 'New things go to')}</span>
        {() => <PackageSelect value={state().current} onChange={(v) => void setCurrent(v)} class='cms-package-current' />}
        <span class='cms-hint'>{T('packages.copiesDraft', '(copies go to the draft area)')}</span>
        <span class='cms-grow'></span>
        <button class='cms-btn cms-package-pick' onClick={pickFile}>{T('packages.releaseFile', 'Release a file here…')}</button>
        <button class='cms-btn primary cms-package-new' onClick={() => edit()}>{T('packages.newPackage', 'New package')}</button>
      </div>
      <div class='cms-error'>{error}</div>
      <div class='cms-hint'>{busy}</div>

      <table class='cms-table cms-package-list' style='width:100%'>
        <tr>
          <th style='text-align:left'>{T('packages.package', 'Package')}</th>
          <th style='text-align:left'>{T('packages.version', 'Version')}</th>
          <th style='text-align:left'>{T('packages.requires', 'Needs')}</th>
          <th style='text-align:left'>{T('packages.items', 'Items')}</th>
          <th style='text-align:left'>{T('packages.lastRelease', 'Last release here')}</th>
          <th></th>
        </tr>
        {() =>
          state().packages.map((p) => (
            <tr class={`cms-package-${p.name}`}>
              <td>
                <b class='cms-code'>{p.name}</b> {p.label ? <span class='cms-hint'>{p.label}</span> : null}
              </td>
              <td class='cms-code'>{p.version}</td>
              <td class='cms-code'>{(p.requires || []).join(', ')}</td>
              <td>
                <a href='javascript:void(0)' onClick={() => setFilter(p.name)}>{count(p.name)}</a>
              </td>
              <td class='cms-hint'>{p.releases?.[0] ? `${p.releases[0].version} · ${timeText(p.releases[0].at)}` : ''}</td>
              <td style='white-space:nowrap;text-align:right'>
                <button class='cms-btn small cms-package-edit-btn' onClick={() => edit(p)}>{T('packages.settings', 'Settings')}</button>
                <button class='cms-btn small cms-package-check-btn' onClick={() => void runCheck(p.name)}>{T('packages.check', 'Check')}</button>
                <button class='cms-btn small cms-package-export' onClick={() => void download(p)}>{T('packages.export', 'Export')}</button>
                <button class='cms-btn small primary cms-package-release' onClick={() => chooseTarget(p)}>{T('packages.releaseDots', 'Release…')}</button>
                <button class='cms-btn small danger' onClick={() => void remove(p)}>×</button>
              </td>
            </tr>
          ))
        }
      </table>
      {() => (state().packages.length ? null : <div class='cms-hint' style='margin:6px 0'>{T('packages.none', 'No package yet: everything is in the draft area.')}</div>)}

      {() => CheckView()}
      {() => {
        const x = result();
        if (!x) return null;
        return (
          <div class='cms-release-result' style='margin-top:12px'>
            <div class='cms-line' style='gap:8px'>
              <h3 style='margin:0'>{x.title}</h3>
              <span class='cms-grow'></span>
              {x.release ? <button class='cms-btn primary cms-release-go' onClick={() => void x.release!()}>{T('packages.release', 'Release')}</button> : null}
            </div>
            {x.r.items.some((i) => i.action === 'error') ? <div class='cms-error'>{T('packages.fixFirst', 'Fix what has errors first: nothing is written while there are any.')}</div> : null}
            <ResultTable items={x.r.items} foldKept />
          </div>
        );
      }}

      <h3 style='margin:18px 0 6px'>{T('packages.contents', 'What is in them')}</h3>
      <div class='cms-line' style='gap:8px;margin-bottom:6px;flex-wrap:wrap'>
        <select class='cms-input cms-package-filter' style='width:auto' onChange={(e: any) => (setFilter(e.target.value), setChosen(new Set<string>()))}>
          {() => [
            <option value='*' selected={filter() === '*'}>{T('packages.all', 'All')}</option>,
            <option value={DRAFT} selected={filter() === DRAFT}>{T('packages.draftArea', 'Draft area')}</option>,
            ...state().packages.map((p) => <option value={p.name} selected={filter() === p.name}>{p.name}</option>),
          ]}
        </select>
        <span class='cms-grow'></span>
        <span class='cms-hint'>{() => T('packages.nChosen', '{n} chosen', { n: chosen().size })}</span>
        {() => (
          <PackageSelect
            value={'-'}
            draftText={T('packages.toDraft', 'To the draft area')}
            class='cms-package-move'
            onChange={(v) => (v === '-' ? undefined : void move(state().items.filter((i) => chosen().has(keyOf(i))), v))}
          />
        )}
      </div>
      <table class='cms-table cms-package-items' style='width:100%;font-size:12px'>
        <tr>
          <th>
            {() => (
              <input
                type='checkbox'
                class='cms-items-all'
                title={T('packages.chooseAll', 'All shown')}
                checked={shown().length > 0 && shown().every((i) => chosen().has(keyOf(i)))}
                onChange={(e: any) => setChosen(new Set<string>(e.target.checked ? shown().map(keyOf) : []))}
              />
            )}
          </th>
          <th style='text-align:left'>{T('packages.kindCol', 'Kind')}</th>
          <th style='text-align:left'>{T('packages.name', 'Name')}</th>
          <th style='text-align:left'>{T('packages.label', 'Label')}</th>
          <th style='text-align:left'>{T('packages.package', 'Package')}</th>
        </tr>
        {() =>
          shown().map((i) => (
            <tr class={`cms-item-${i.kind}-${i.name.replace(/[^\w-]/g, '_')}`}>
              <td>
                <input type='checkbox' checked={chosen().has(keyOf(i))} onChange={(e: any) => toggle(i, e.target.checked)} />
              </td>
              <td>{kindText(kindOf(i))}</td>
              <td class='cms-code'>{i.name}</td>
              <td class='cms-hint'>{i.label || ''}</td>
              <td>
                {i.inherited ? (
                  <span class='cms-hint'>{T('packages.followsPage', '{name} (as its page)', { name: i.package || '' })}</span>
                ) : (
                  <PackageSelect value={i.package || ''} onChange={(v) => void move([i], v)} class='cms-item-package' />
                )}
              </td>
            </tr>
          ))
        }
      </table>

      <h3 style='margin:18px 0 6px'>{T('packages.targets', 'Live sites')}</h3>
      <div class='cms-hint' style='margin-bottom:6px'>
        {T('packages.targetsHint', 'Where releases go. The live site takes them with a token of its Access tokens page; lupine-cms release <file> --to=<address> does the same from a command line.')}
      </div>
      <table class='cms-table cms-targets' style='width:100%;font-size:12px'>
        {() =>
          state().targets.map((t) => (
            <tr>
              <td><b>{t.name}</b></td>
              <td class='cms-code'>{t.url}</td>
              <td class={t.hasKey ? 'cms-hint' : 'cms-error'}>{t.hasKey ? T('packages.hasKey', 'key kept') : T('packages.noKey', 'no key')}</td>
              <td style='text-align:right;white-space:nowrap'>
                <button class='cms-btn small' onClick={() => editTarget(t)}>{T('packages.settings', 'Settings')}</button>
                <button class='cms-btn small danger' onClick={() => void removeTarget(t)}>×</button>
              </td>
            </tr>
          ))
        }
      </table>
      <button class='cms-btn cms-target-new' style='margin-top:6px' onClick={() => editTarget()}>{T('packages.newTarget', 'New live site')}</button>
      <ModalHost />
    </div>
  );
};
