/** @jsxImportSource lupine.web */
// The panels on the right: the content of the selected node (its fields; of a global block the values it may change),
// its settings (name, shown when, by width, hidden, locked), and the settings of the page and of the site.

import { createMemo, createSignal } from 'lupine.web';
import type { FieldDef } from '../blocks/registry';
import { labelOf } from '../blocks/registry';
import { BREAKPOINTS, isObject, PageDoc, SiteInfo, Value } from '../shared/model';
import { BP_LABELS } from './style-panel';
import { openDataSources } from './data';
import { FieldEditor, LinkInput } from './fields';
import { call, ds, exposedName, globalDoc, loadPages, node, reloadAround, sampleParams, save, setDocField, setFrame, setProp, setSampleParams, toggleExposed, updateNode } from './store';
import { designerLang, editText, Group, Row, SvgIcon, T } from './ui';
import * as icons from 'lupine.core/icons';

const ic = (i: { readonly [name: string]: string }) => Object.values(i)[0];
import { openSiteSettingsFor } from './site';

const label = (l: unknown) => labelOf(l as any, designerLang()) || '';

/** a field is shown when the field it depends on has one of the values */
const shownIf = (id: string, f: FieldDef, all: FieldDef[]) => () => {
  if (!f.showIf) return true;
  const n = node(id);
  const dep = all.find((x) => x.name === f.showIf!.field);
  const v = n?.props?.[f.showIf.field] ?? dep?.default;
  return f.showIf.in.includes(v as any);
};

const FieldRow = (p: { id: string; f: FieldDef; all: FieldDef[] }) => {
  const f = p.f;
  const value = () => node(p.id)?.props?.[f.name];
  const visible = shownIf(p.id, f, p.all);
  return (
    <div data-field={f.name} style={() => (visible() ? '' : 'display:none')}>
      <Row label={label(f.label)} hint={label(f.hint) || f.name} set={() => value() !== undefined} onClear={() => setProp(p.id, f.name, undefined)} wide={f.type === 'list' && !!f.fields} extra={ds.doc()?.kind === 'global' || ds.doc()?.kind === 'card' ? <ExposeToggle id={p.id} f={f} /> : null}>
        <FieldEditor field={f} value={value} onChange={(v) => setProp(p.id, f.name, v)} />
        {f.hint ? <div class='cms-hint'>{label(f.hint)}</div> : null}
      </Row>
    </div>
  );
};

/** a global block: the pages that use it may change this field (each page its own value) */
const ExposeToggle = (p: { id: string; f: FieldDef }) => {
  const on = () => !!exposedName(p.id, p.f.name);
  const toggle = () => {
    const n = node(p.id);
    const block = n?.name || labelOf(ds.schemas()[n?.type || '']?.label, designerLang()) || n?.type || '';
    toggleExposed(p.id, p.f.name, `${block} · ${label(p.f.label) || p.f.name}`);
  };
  return (
    <button
      class={() => `cms-expose${on() ? ' on' : ''}`}
      data-testid={`expose:${p.f.name}`}
      title={() => (on() ? T('panels.pagesCanChangeThis', 'Pages can change this (press to stop)') : T('panels.letThePagesThat', 'Let the pages that use this global block change this'))}
      onClick={toggle}
    >
      <SvgIcon path={ic(icons.squarePen)} />
    </button>
  );
};

/** a reference to a global block: which one, and the values it may change (exposed) */
const RefPanel = (p: { id: string }) => {
  const ref = createMemo(() => node(p.id)?.ref || '');
  const globals = () => ds.pages().filter((x) => x.kind === 'global');
  const exposed = () => Object.entries(globalDoc(ref())?.exposed || {});
  return (
    <div>
      <Row label={T('panels.globalBlock', 'Global block')}>
        <select class='cms-input' value={ref} onChange={(e: any) => updateNode(p.id, (n) => ({ ...n, ref: e.target.value, overrides: undefined }))}>
          {globals().map((g) => <option value={g.id}>{g.title ? `${g.title} (${g.id})` : g.id}</option>)}
        </select>
        <a class='cms-hint' href={() => `?id=${encodeURIComponent(ref())}`}>{T('panels.editThisGlobalBlock', 'Edit this global block →')}</a>
      </Row>
      {() => {
        ds.globalsTick();
        const list = exposed();
        if (!list.length) return <div class='cms-hint' style='padding:4px 10px'>{T('panels.thisGlobalBlockLets', 'This global block lets nothing be changed.')}</div>;
        return list.map(([name, x]) => {
          const field = findField(globalDoc(ref())!, x.node, x.prop) || { name, type: 'text' as const, label: name };
          const value = () => node(p.id)?.overrides?.[name];
          return (
            <Row label={label(x.label) || name} set={() => value() !== undefined} onClear={() => setOverride(p.id, name, undefined)}>
              <FieldEditor field={{ ...field, name }} value={value} onChange={(v) => setOverride(p.id, name, v)} />
            </Row>
          );
        });
      }}
    </div>
  );
};
const findField = (doc: PageDoc, nodeId: string, prop: string): FieldDef | undefined => {
  let type = '';
  const walk = (n: any) => {
    if (n.id === nodeId) type = n.type;
    for (const list of Object.values(n.slots || {})) (list as any[]).forEach(walk);
  };
  walk(doc.root);
  return ds.schemas()[type]?.fields.find((f) => f.name === prop);
};
const setOverride = (id: string, name: string, v: Value | undefined) =>
  updateNode(id, (n) => {
    const o = { ...(n.overrides || {}) };
    if (v === undefined) delete o[name];
    else o[name] = v;
    return { ...n, overrides: Object.keys(o).length ? o : undefined };
  }, `ov:${id}:${name}`);

/** a block that may be pressed: where it goes (the first action of its press event, when that is all it does) */
const PressLink = (p: { id: string }) => {
  const list = () => node(p.id)?.events?.press;
  const simple = createMemo(() => {
    const l = list();
    return !l || !l.length || (l.length === 1 && l[0].action === 'go');
  });
  const setTo = (to: string) =>
    updateNode(p.id, (n) => {
      const events = { ...(n.events || {}) };
      if (to) events.press = [{ action: 'go', to }];
      else delete events.press;
      return { ...n, events: Object.keys(events).length ? events : undefined };
    }, `press:${p.id}`);
  return (
    <div data-field='$press'>
      {() =>
        simple() ? (
          <Row label={T('panels.goesTo', 'Goes to')} hint={T('panels.aPathOfThe', 'A path of the site or an address')} set={() => !!list()?.length} onClear={() => setTo('')}>
            <LinkInput value={() => {
              const a: any = list()?.[0];
              return a && typeof a.to === 'string' ? a.to : '';
            }} onChange={setTo} />
          </Row>
        ) : (
          <Row label={T('panels.whenPressed', 'When pressed')}>
            <span class='cms-hint'>{T('panels.severalActionsSeeEvents', 'Several actions: see Events')}</span>
          </Row>
        )
      }
    </div>
  );
};

/** the settings of a node that every block has */
const NodeSettings = (p: { id: string }) => {
  const n = () => node(p.id);
  const isRoot = createMemo(() => ds.doc()?.root.id === p.id);
  return (
    <Group title={T('panels.settingsOfThisElement', 'Settings of this element')} badge={() => !!(n()?.when || n()?.visible || n()?.hidden || n()?.name)}>
      <Row label={T('panels.name', 'Name')} hint={T('panels.shownInTheLayers', 'Shown in the layers')}>
        <input class='cms-input' value={() => n()?.name || ''} placeholder={() => label(ds.schemas()[n()?.type || '']?.label)}
          onInput={(e: any) => updateNode(p.id, (x) => ({ ...x, name: e.target.value || undefined }), `name:${p.id}`)} />
      </Row>
      <Row label={T('panels.shownWhen', 'Shown when')} hint={T('panels.anExpressionStateCount', 'An expression: state.count > 0')}>
        <FieldEditor field={{ name: 'when', type: 'expr', label: 'when' }} value={() => n()?.when} onChange={(v) => updateNode(p.id, (x) => ({ ...x, when: v === undefined || v === '' ? undefined : { $expr: String(v) } }), `when:${p.id}`)} />
      </Row>
      <Row label={T('panels.shownOn', 'Shown on')}>
        <div class='cms-checks'>
          {BREAKPOINTS.map((b) => (
            <label>
              <input type='checkbox' checked={() => shownAt(n()?.visible, b)} onChange={(e: any) => updateNode(p.id, (x) => ({ ...x, visible: setShown(x.visible, b, e.target.checked) }))} />
              {BP_LABELS[b]}
            </label>
          ))}
        </div>
      </Row>
      {() => (isRoot() ? null : (
        <>
          <Row label={T('panels.switchedOff', 'Switched off')} hint={T('panels.notShownAnywhereKept', 'Not shown anywhere, kept in the page')}>
            <input type='checkbox' checked={() => !!n()?.hidden} onChange={(e: any) => updateNode(p.id, (x) => ({ ...x, hidden: e.target.checked || undefined }))} />
          </Row>
          <Row label={T('panels.locked', 'Locked')} hint={T('panels.notMovedOrDeleted', 'Not moved or deleted by mistake')}>
            <input type='checkbox' checked={() => !!n()?.locked} onChange={(e: any) => updateNode(p.id, (x) => ({ ...x, locked: e.target.checked || undefined }))} />
          </Row>
        </>
      ))}
      <Row label='id'><span class='cms-hint cms-code'>{p.id}</span></Row>
    </Group>
  );
};
/** a width shows the node unless it, or the narrower widths before it, says no */
const shownAt = (v: { [b: string]: boolean | undefined } | undefined, b: string) => {
  let on = true;
  for (const x of BREAKPOINTS) {
    if (v?.[x] !== undefined) on = !!v[x];
    if (x === b) break;
  }
  return on;
};
const setShown = (v: any, b: string, on: boolean) => {
  // each width says what it is; the same as the narrower one: nothing
  const all: { [b: string]: boolean } = {};
  for (const x of BREAKPOINTS) all[x] = x === b ? on : shownAt(v, x);
  const out: { [b: string]: boolean } = {};
  let prev = true;
  for (const x of BREAKPOINTS) {
    if (all[x] !== prev) out[x] = all[x];
    prev = all[x];
  }
  return Object.keys(out).length ? out : undefined;
};

export const ContentPanel = (p: { id: string }) => {
  const n = node(p.id);
  if (!n) return <PagePanel />;
  if (n.type === '$ref')
    return (
      <div>
        <RefPanel id={p.id} />
        <NodeSettings id={p.id} />
      </div>
    );
  const schema = ds.schemas()[n.type];
  if (!schema) return <div class='cms-empty'>{T('panels.unknownBlock', 'Unknown block: {type} (not defined by the app)', { type: n.type })}</div>;
  const groups: { [g: string]: FieldDef[] } = {};
  for (const f of schema.fields) (groups[f.group || ''] ||= []).push(f);
  const names = Object.keys(groups);
  return (
    <div>
      <div class='cms-panel-title'>
        <b>{label(schema.label)}</b> <span class='cms-hint'>{schema.type}</span>
      </div>
      {!schema.fields.length ? <div class='cms-hint' style='padding:4px 10px 10px'>{T('panels.thisBlockHasNo', 'This block has no fields: its look is in Style.')}</div> : null}
      {names.map((g, i) =>
        g ? (
          <Group title={g} open={i === 0}>
            {groups[g].map((f) => <FieldRow id={p.id} f={f} all={schema.fields} />)}
          </Group>
        ) : (
          groups[g].map((f) => <FieldRow id={p.id} f={f} all={schema.fields} />)
        ),
      )}
      {schema.events.includes('press') ? <PressLink id={p.id} /> : null}
      <NodeSettings id={p.id} />
    </div>
  );
};

// ---- the page

const paramsOf = (path: string) => (path.match(/:([A-Za-z_][\w]*)/g) || []).map((x) => x.slice(1));

export const PagePanel = () => {
  const d = () => ds.doc();
  const kind = d()?.kind;
  const [pathProblem, setPathProblem] = createSignal('');
  const checkPathNow = async (path: string) => {
    const r = await call(`admin/check-path?path=${encodeURIComponent(path)}`);
    const clash = ds.pages().find((x) => x.kind === 'page' && x.id !== d()?.id && x.path === path);
    setPathProblem(r.problem ? r.problem.message || r.problem.code || String(r.problem) : clash ? T('panels.sameAsPage', 'The same as page {id}', { id: clash.id }) : '');
  };
  const meta = (key: 'title' | 'description' | 'image') => () => d()?.meta?.[key];
  const setMeta = (key: 'title' | 'description' | 'image', v: Value | undefined) =>
    setDocField((x) => {
      const m: any = { ...(x.meta || {}) };
      if (v === undefined) delete m[key];
      else m[key] = v;
      return { ...x, meta: Object.keys(m).length ? m : undefined };
    }, `meta:${key}`);
  const frames = () => ds.pages().filter((x) => x.kind === 'frame');
  const paramList = createMemo(() => paramsOf(d()?.path || '').join(','));
  const params = () => paramList().split(',').filter(Boolean);
  return (
    <div>
      <div class='cms-panel-title'>
        <b>{kind === 'frame' ? T('panels.frame', 'Frame') : kind === 'global' ? T('panels.globalBlock', 'Global block') : kind === 'card' ? T('panels.card', 'Card') : T('panels.page', 'Page')}</b> <span class='cms-hint cms-code'>{d()?.id}</span>
      </div>
      {kind === 'page' ? (
        <>
          <Row label={T('panels.path', 'Path')} hint='/about  /news/:id  /docs/*'>
            <input class={() => `cms-input cms-code${pathProblem() ? ' bad' : ''}`} value={() => d()?.path ?? ''} placeholder={T('panels.shownByIdOnly', '(shown by id only)')}
              onInput={(e: any) => {
                const v = e.target.value;
                setDocField((x) => ({ ...x, path: v || undefined }), 'path');
                void checkPathNow(v);
              }} />
            <div class='cms-error'>{pathProblem}</div>
            {() => (params().length ? <div class='cms-hint'>{T('panels.params', 'Params: ')}{params().map((x) => `:${x}`).join(' ')}</div> : null)}
          </Row>
          <Row label={T('panels.title', 'Title')}>
            <FieldEditor field={{ name: 'title', type: 'text', label: 'title', bindable: true }} value={meta('title')} onChange={(v) => setMeta('title', v)} />
          </Row>
          <Row label={T('panels.description', 'Description')} hint={T('panels.forSearchEnginesAnd', 'For search engines and sharing')}>
            <FieldEditor field={{ name: 'description', type: 'longtext', label: 'description', bindable: true }} value={meta('description')} onChange={(v) => setMeta('description', v)} />
          </Row>
          <Row label={T('panels.shareImage', 'Share image')}>
            <FieldEditor field={{ name: 'image', type: 'image', label: 'image' }} value={meta('image')} onChange={(v) => setMeta('image', v)} />
          </Row>
          <Row label={T('panels.frame', 'Frame')} hint={T('panels.theHeaderMenusAnd', 'The header, menus and footer around the page')}>
            <select class='cms-input' value={() => d()?.frame ?? ''} onChange={(e: any) => void setFrame(e.target.value || undefined)}>
              <option value=''>{() => T('panels.defaultFrame', 'Default ({frame})', { frame: ds.site().defaultFrame || T('panels.none', 'none') })}</option>
              <option value='none'>{T('panels.noFrame', 'No frame')}</option>
              {() => frames().map((f) => <option value={f.id}>{f.title ? `${f.title} (${f.id})` : f.id}</option>)}
            </select>
          </Row>
          <Group title={T('panels.whoMaySeeIt', 'Who may see it')} badge={() => !!d()?.access}>
            <Row label={T('panels.onlySignedIn', 'Only signed in')}>
              <input type='checkbox' checked={() => !!d()?.access?.login} onChange={(e: any) => setDocField((x) => ({ ...x, access: accessOf({ ...x.access, login: e.target.checked || undefined }) }))} />
            </Row>
            <Row label={T('panels.roles', 'Roles')} hint={T('panels.separatedByCommasAny', 'Separated by commas: any of them')}>
              <input class='cms-input' value={() => (d()?.access?.roles || []).join(', ')} placeholder='member, staff'
                onInput={(e: any) => {
                  const roles = e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean);
                  setDocField((x) => ({ ...x, access: accessOf({ ...x.access, roles: roles.length ? roles : undefined }) }), 'roles');
                }} />
            </Row>
          </Group>
          <Group title={T('panels.adminMenu', 'In the admin menu')} badge={() => !!d()?.adminMenu}>
            <Row label={T('panels.showInTheAdmin', 'Show in the admin')} hint={T('panels.adminMenuHint', 'Under Manage in the admin menu; the page opens there. Only admins see it, unless "Who may see it" says otherwise. Published pages only.')}>
              <input type='checkbox' class='cms-admin-menu' checked={() => !!d()?.adminMenu} onChange={(e: any) => setDocField((x) => {
                const { adminMenu, ...rest } = x;
                return e.target.checked ? { ...rest, adminMenu: adminMenu || {}, ...(x.frame ? {} : { frame: 'none' }) } : rest;
              })} />
            </Row>
            {() =>
              d()?.adminMenu ? (
                <>
                  <Row label={T('panels.menuText', 'Text in the menu')} hint={T('panels.emptyTheTitle', 'Empty: the title of the page')}>
                    <FieldEditor field={{ name: 'label', type: 'text', label: 'label', bindable: false }} value={() => (d()?.adminMenu?.label ?? '') as any}
                      onChange={(v) => setDocField((x) => ({ ...x, adminMenu: { ...(x.adminMenu || {}), label: (v || undefined) as any } }), 'adminMenu.label')} />
                  </Row>
                  <Row label={T('panels.menuIcon', 'Icon')} hint='file, image, chat, database, user, calendar …'>
                    <input class='cms-input cms-code' value={() => d()?.adminMenu?.icon || ''}
                      onInput={(e: any) => setDocField((x) => ({ ...x, adminMenu: { ...(x.adminMenu || {}), icon: e.target.value.trim() || undefined } }), 'adminMenu.icon')} />
                  </Row>
                  <Row label={T('panels.menuOrder', 'Order')} hint={T('panels.smallerFirst', 'Smaller first')}>
                    <input class='cms-input' type='number' value={() => String(d()?.adminMenu?.order ?? '')}
                      onInput={(e: any) => setDocField((x) => ({ ...x, adminMenu: { ...(x.adminMenu || {}), order: e.target.value === '' ? undefined : Number(e.target.value) } }), 'adminMenu.order')} />
                  </Row>
                </>
              ) : null
            }
          </Group>
          {() =>
            params().length ? (
              <Group title={T('panels.paramsForThePreview', 'Params for the preview')} open>
                {params().map((name) => (
                  <Row label={`:${name}`}>
                    <input class='cms-input' value={sampleParams()[name] || ''} onChange={(e: any) => setSampleParams({ ...sampleParams(), [name]: e.target.value })} />
                  </Row>
                ))}
              </Group>
            ) : null
          }
        </>
      ) : null}
      {kind === 'card' ? (
        <Row label={T('panels.cardSample', 'Shown here with')} hint={T('panels.cardSampleHint', 'The first record of this collection is its item here (a List shows its own items)')}>
          <select class='cms-input' onChange={(e: any) => {
            const c = e.target.value;
            setDocField((x) => ({ ...x, sample: c ? { collection: c } : undefined }));
            void save().then(() => reloadAround());
          }}>
            <option value='' selected={() => !d()?.sample}>{T('panels.noSample', '(no record)')}</option>
            {() => ds.collections().map((c) => <option value={c.name} selected={() => d()?.sample?.collection === c.name}>{c.name}</option>)}
          </select>
        </Row>
      ) : null}
      {kind === 'global' || kind === 'card' ? (
        <Row label={T('panels.whatAUseMay', 'What a use may change')} hint={T('panels.whereItIsUsed', 'Where it is used, these may be changed')}>
          <button class='cms-btn' onClick={() => editText({
            title: T('panels.exposedJsonNameNode', 'Exposed (JSON): name → { node, prop, label }'), json: true,
            value: JSON.stringify(d()?.exposed || {}, null, 2),
            onSave: (s) => setDocField((x) => ({ ...x, exposed: s.trim() && s.trim() !== '{}' ? JSON.parse(s) : undefined })),
          })}>{T('panels.edit', 'Edit…')} {() => `(${Object.keys(d()?.exposed || {}).length})`}</button>
        </Row>
      ) : null}
      {kind !== 'global' && kind !== 'card' ? (
        <Row label={T('panels.data', 'Data')} hint={T('panels.fetchedOnTheServer', 'Fetched on the server before the page is shown: records of collections …')}>
          <button class='cms-btn' onClick={() => openDataSources(d()?.data, (v) => {
            setDocField((x) => ({ ...x, data: v }));
            // the canvas shows the data as it is saved: save, then fetch it again
            void save().then(() => reloadAround());
          })}>{T('panels.edit', 'Edit…')} {() => {
            const names = Object.keys(d()?.data || {});
            return names.length ? `(${names.join(', ')})` : '';
          }}</button>
        </Row>
      ) : null}
      <div style='padding:10px;display:flex;gap:6px;flex-wrap:wrap'>
        <button class='cms-btn' onClick={() => openSiteSettings()}>{T('panels.siteSettings', 'Site settings…')}</button>
      </div>
      <div class='cms-hint' style='padding:0 10px 10px'>{T('panels.clickSomethingOnThe', 'Click something on the page to edit it.')}</div>
    </div>
  );
};
const accessOf = (a: PageDoc['access']) => (a && (a.login || a.roles?.length) ? a : undefined);

export const openSiteSettings = () =>
  openSiteSettingsFor(ds.site, async (site) => {
    ds.setSite(site);
    await loadPages();
    void reloadAround();
  }, () => ds.pages().filter((x) => x.kind === 'frame'));
