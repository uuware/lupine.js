/** @jsxImportSource lupine.web */
// The settings of the site: its name, languages (the default first), the frame of pages that name none, its colors
// ($name in styles, light and dark), shared texts ($t) and the names of the languages; the code in the head of the web
// pages (devadmin), the text files at the root (app-ads.txt …) and the plugins of the app.

import { createSignal } from 'lupine.web';
import { isObject, SiteInfo, Value } from '../shared/model';
import { devFile } from '../shared/root-files';
import { swatchesOf, checkSwatches } from '../shared/swatches';
import { FieldEditor, swatchCss } from './fields';
import { call } from './store';
import { labelOf } from '../blocks/registry';
import { designerLang, editText, openModal, Row, T } from './ui';

export const openSiteSettingsFor = (current: () => SiteInfo, onSaved: (site: SiteInfo) => Promise<void>, framesOf?: () => { id: string; title: string }[]) => {
  let site: SiteInfo = JSON.parse(JSON.stringify(current()));
  const [error, setError] = createSignal('');
  const frames = framesOf ? framesOf() : [];
  const [dev, setDev] = createSignal(false);
  const [plugins, setPlugins] = createSignal<{ name: string; version: string; description: string; data: string[]; actions: string[]; collections: string[]; routes: boolean }[]>([]);
  void call('admin/me').then((me) => setDev(!!me.user?.roles?.includes('devadmin')));
  void call('admin/plugins').then((r) => r.status === 'ok' && setPlugins(r.plugins || []));
  const json = (key: 'texts' | 'colors' | 'langNames' | 'swatches' | 'palettes', title: string, hint?: string) => (
    <Row label={title} hint={hint}>
      <button class='cms-btn' onClick={() => editText({
        title, json: true, value: JSON.stringify(site[key] || {}, null, 2),
        onSave: (s) => {
          const v = s.trim() ? JSON.parse(s) : {};
          if (!isObject(v)) return T('siteSettings.anObjectIsNeeded', 'An object is needed');
          const next = { ...site, [key]: Object.keys(v).length ? v : undefined };
          const wrong = checkSwatches(next);
          if (wrong) return wrong;
          site = next;
          // the window of the site again (editText closed it)
          setTimeout(openAgain, 0);
        },
      })}>{T('siteSettings.edit', 'Edit…')} ({Object.keys(site[key] || {}).length})</button>
    </Row>
  );
  const openAgain = () =>
    openModal({
      title: T('siteSettings.siteSettings', 'Site settings'),
      body: () => (
        <div>
          <Row label={T('siteSettings.siteName', 'Site name')}>
            <FieldEditor field={{ name: 'name', type: 'text', label: 'name', bindable: false }} value={() => site.name as Value} onChange={(v) => (site = { ...site, name: v as any })} />
          </Row>
          <Row label={T('siteSettings.languages', 'Languages')} hint={T('siteSettings.theFirstIsThe', 'The first is the default (no prefix in the address)')}>
            <input class='cms-input cms-code' value={site.langs.join(', ')} onInput={(e: any) => (site = { ...site, langs: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) })} />
          </Row>
          <Row label={T('siteSettings.defaultFrame', 'Default frame')}>
            <select class='cms-input' onChange={(e: any) => (site = { ...site, defaultFrame: e.target.value || undefined })}>
              <option value='' selected={!site.defaultFrame}>{T('siteSettings.none', 'None')}</option>
              {frames.map((f) => <option value={f.id} selected={site.defaultFrame === f.id}>{f.title ? `${f.title} (${f.id})` : f.id}</option>)}
            </select>
          </Row>
          {json('colors', T('siteSettings.colorsName', 'Colors ($name)'))}
          {json('swatches', T('siteSettings.swatches', 'Swatches'), T('siteSettings.swatchesHint', 'Backgrounds with their texts: { "brand": { "light": "linear-gradient(135deg, #f97316, #db2777)", "dark": "#7c2d12", "text": "#fff" } }'))}
          <Row label=''>
            <div style='display:flex;flex-wrap:wrap;gap:4px'>
              {Object.entries(swatchesOf(site, site.palette)).map(([name, sw]) => (
                <span class='cms-swatch' title={`${labelOf(sw.label, designerLang()) || name} (${name})`} style={`background:${swatchCss(sw)}`} />
              ))}
            </div>
          </Row>
          {json('palettes', T('siteSettings.palettes', 'Palettes'), T('siteSettings.palettesHint', 'Other sets of colors and swatches: { "warm": { "label": "Warm", "colors": { "brand": "#ea580c" }, "swatches": { … } } }; the device can choose one (set local.palette)'))}
          <Row label={T('siteSettings.palette', 'Palette')} hint={T('siteSettings.paletteHint', 'Shown when the device has chosen none')}>
            <select class='cms-input' onChange={(e: any) => (site = { ...site, palette: e.target.value || undefined })}>
              <option value='' selected={!site.palette}>{T('siteSettings.none', 'None')}</option>
              {Object.entries(site.palettes || {}).map(([name, p]) => <option value={name} selected={site.palette === name}>{labelOf(p.label, designerLang()) || name}</option>)}
            </select>
          </Row>
          {json('texts', T('siteSettings.sharedTextsT', 'Shared texts ($t)'))}
          {json('langNames', T('siteSettings.namesOfTheLanguages', 'Names of the languages'))}
          <Row label={T('siteSettings.headCode', 'Code in the head')} hint={T('siteSettings.headCodeHint', 'Put into the <head> of every web page as it is (ads, analytics, verification tags); the apps leave it out. Only devadmin changes it.')}>
            {() =>
              dev() ? (
                <button class='cms-btn' onClick={() => editText({
                  title: T('siteSettings.headCode', 'Code in the head'), rows: 14, value: site.head || '',
                  onSave: (v) => {
                    site = { ...site, head: v.trim() ? v : undefined };
                    setTimeout(openAgain, 0);
                  },
                })}>{T('siteSettings.edit', 'Edit…')} ({(site.head || '').length})</button>
              ) : (
                <span class='cms-hint'>{site.head ? `${site.head.length} · ` : ''}{T('siteSettings.onlyDevadmin', 'Only devadmin changes it.')}</span>
              )
            }
          </Row>
          <Row label={T('siteSettings.rootFiles', 'Files at the root')} hint={T('siteSettings.rootFilesHint', 'app-ads.txt, ads.txt, .well-known/security.txt, a robots.txt of your own, google1234.html (devadmin)')}>
            <button class='cms-btn' onClick={() => openRootFiles(dev(), () => setTimeout(openAgain, 0))}>{T('siteSettings.edit', 'Edit…')}</button>
          </Row>
          {() =>
            plugins().length ? (
              <Row label={T('siteSettings.plugins', 'Plugins')} hint={T('siteSettings.pluginsHint', 'Code of the app that brings data, steps of flows and routes')}>
                <div style='display:flex;flex-direction:column;gap:4px'>
                  {plugins().map((p) => (
                    <div title={p.description}>
                      <b>{p.name}</b>{p.version ? ` ${p.version}` : ''}
                      <span class='cms-hint'>{[p.data.length ? `${T('siteSettings.pluginData', 'data')}: ${p.data.join(', ')}` : '', p.actions.length ? `${T('siteSettings.pluginSteps', 'steps')}: ${p.actions.join(', ')}` : '', p.collections.length ? `${T('siteSettings.pluginCollections', 'collections')}: ${p.collections.join(', ')}` : '', p.routes ? T('siteSettings.pluginRoutes', 'routes') : ''].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
                    </div>
                  ))}
                </div>
              </Row>
            ) : null
          }
          <div class='cms-error'>{error}</div>
        </div>
      ),
      ok: async () => {
        const r = await call('admin/site/save', { site });
        if (r.status !== 'ok') {
          setError(r.message || r.code);
          return false;
        }
        await onSaved(r.site);
      },
      okText: T('siteSettings.save', 'Save'),
    });
  openAgain();
};

// ---- the text files at the root: a name and a text each
const openRootFiles = async (dev: boolean, back: () => void) => {
  const r = await call('admin/site/files');
  let files: { name: string; text: string }[] = r.status === 'ok' ? r.files || [] : [];
  const [list, setList] = createSignal(files);
  const [error, setError] = createSignal(r.status === 'ok' ? '' : r.message || r.code);
  const set = (i: number, f: Partial<{ name: string; text: string }>) => (files = files.map((x, j) => (j === i ? { ...x, ...f } : x)));
  openModal({
    title: T('siteSettings.rootFiles', 'Files at the root'),
    wide: true,
    body: () => (
      <div>
        <div class='cms-hint' style='margin-bottom:8px'>
          {T('siteSettings.rootFilesIntro', 'Served at the root of the site: https://your.site/app-ads.txt. Letters, digits, . _ -, ending with .txt, .html, .xml or .json; .html ones only devadmin writes.')}
        </div>
        {() =>
          list().map((f, i) => (
            <div style='display:flex;flex-direction:column;gap:4px;margin-bottom:10px'>
              <div style='display:flex;gap:6px'>
                <input class='cms-input cms-code' value={f.name} placeholder='app-ads.txt' disabled={!dev && devFile(f.name)} onInput={(e: any) => set(i, { name: e.target.value.trim() })} />
                <button class='cms-btn' disabled={!dev && devFile(f.name)} onClick={() => setList((files = files.filter((_, j) => j !== i)))}>×</button>
              </div>
              <textarea class='cms-input cms-code' rows={4} disabled={!dev && devFile(f.name)} onInput={(e: any) => set(i, { text: e.target.value })}>{f.text}</textarea>
            </div>
          ))
        }
        <button class='cms-btn' onClick={() => setList((files = [...files, { name: '', text: '' }]))}>+ {T('siteSettings.addFile', 'A file')}</button>
        <div class='cms-error'>{error}</div>
      </div>
    ),
    ok: async () => {
      const keep = files.filter((f) => f.name || f.text);
      const saved = await call('admin/site/files/save', { files: dev ? keep : keep.filter((f) => !devFile(f.name)) });
      if (saved.status !== 'ok') {
        setError(saved.message || saved.code);
        return false;
      }
      back();
    },
    okText: T('siteSettings.save', 'Save'),
  });
};
