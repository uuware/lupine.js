/** @jsxImportSource lupine.web */
// The settings of the site: its name, languages (the default first), the frame of pages that name none, its colors
// ($name in styles, light and dark), shared texts ($t) and the names of the languages.

import { createSignal } from 'lupine.web';
import { isObject, SiteInfo, Value } from '../shared/model';
import { swatchesOf, checkSwatches } from '../shared/swatches';
import { FieldEditor, swatchCss } from './fields';
import { call } from './store';
import { labelOf } from '../blocks/registry';
import { designerLang, editText, openModal, Row, T } from './ui';

export const openSiteSettingsFor = (current: () => SiteInfo, onSaved: (site: SiteInfo) => Promise<void>, framesOf?: () => { id: string; title: string }[]) => {
  let site: SiteInfo = JSON.parse(JSON.stringify(current()));
  const [error, setError] = createSignal('');
  const frames = framesOf ? framesOf() : [];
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
