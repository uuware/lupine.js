/** @jsxImportSource lupine.web */
// Site › Code modules. Devadmin: html with its scripts and the parameters it takes, each save a new version; a version
// that went wrong is switched off, or another one stands in for it. And the editor of the block Code module (whoever
// makes pages): which module, its version, the values of its parameters.

import { createSignal, onMount, untrack } from 'lupine.web';
import { CodeModuleDef, codeModuleProblem, CodeModuleRef, CodeModuleVersion, fillModule, MODULE_FIELD_TYPES, ModuleField, moduleProps, refOf } from '../shared/code-modules';
import { labelOf } from '../blocks/registry';
import type { Value } from '../shared/model';
import { call } from './store';
import { FieldEditor } from './fields';
import { askSure, designerLang, ModalHost, panelCss, Row, saveChecked, T } from './ui';
import { Column, ListTable } from './list-table';
import { when } from './pages';

type Version = Omit<CodeModuleVersion, 'html'>;
interface ModuleInfo {
  id: string;
  /** the newest first */
  versions: Version[];
  used: { v: number; page: string; published: boolean }[];
}
const [list, setList] = createSignal<ModuleInfo[]>([]);
const [mayWrite, setMayWrite] = createSignal(false);
let asked: Promise<unknown> | undefined;
const loadModules = async () => {
  const r = await call('admin/code-modules');
  if (r.status !== 'ok') return r;
  setList(r.modules || []);
  setMayWrite(!!r.mayWrite);
  return r;
};
/** asked once for the panels of the designer (again after a change here) */
const ensureModules = () => void (asked ??= loadModules());

const nameOf = (m: ModuleInfo) => m.versions[0]?.label || m.id;
const stateText = (v: Version) => (v.off ? T('modulesPanel.off', 'off') : v.replacedBy ? T('modulesPanel.replacedBy', '→ v{v}', { v: v.replacedBy }) : '');

const SAMPLE: CodeModuleDef = {
  id: 'my-widget',
  label: 'My widget',
  fields: [
    { name: 'title', type: 'text', label: 'Title', default: 'Hello' },
    { name: 'key', type: 'plain', label: 'Key', required: true, pattern: '[A-Za-z0-9-]{4,40}', default: 'demo-key' },
  ],
  html: `<h3>{{ title }}</h3>
<div class="my-widget"></div>
<script>
  // the values come from the module, never as {{ }} in a script
  const { props, set } = lupineModule();
  const box = document.currentScript.previousElementSibling;
  box.textContent = props.key;
</script>`,
};
const HELP = `{{ name }}          a parameter: in a text, or in an attribute in quotes: <a href="{{ link }}" data-id="{{ id }}">
                    its value is escaped; an address (href, src …) must be one
in a script         const { props, set } = lupineModule();     (before anything asynchronous)
  props.name        the value of a parameter: a text, a number, true or false, or null
  set(value)        in a form: the value of the field that the page chose (a captcha, a signature)

Refused when it is saved and when it is shown: {{ }} in a script, a style, an event attribute (onclick), a comment, an
attribute without quotes, the attributes of <script>, <link>, <iframe srcdoc> … A value goes there through props.
A value that a parameter doesn't take is replaced by its default; without a needed one nothing is shown.`;

export const CmsCodeModulesPanel = (p: { initial?: string } = {}) => {
  const [current, setCurrent] = createSignal<string | null>(null);
  const [q, setQ] = createSignal('');
  const [error, setError] = createSignal('');
  const [message, setMessage] = createSignal('');
  // the module being written; base: the version it was opened with (0: a new one)
  const [edit, setEdit] = createSignal<{ m: CodeModuleDef; base: number } | null>(null);
  const [dirty, setDirty] = createSignal(false);
  const [tick, setTick] = createSignal(0);
  const [preview, setPreview] = createSignal('');
  const redraw = () => setTick(untrack(tick) + 1);

  const reload = async () => {
    const r: any = await loadModules();
    if (r.status !== 'ok') setError(r.message || r.code);
  };
  onMount(async () => {
    await reload();
    if (p.initial) void select(p.initial);
  });
  const found = () => list().filter((m) => !q() || `${m.id} ${nameOf(m)}`.toLowerCase().includes(q()));
  const info = () => list().find((m) => m.id === current());
  const leave = async () => !untrack(dirty) || askSure(T('modulesPanel.leaveUnsaved', 'The module is not saved. Leave it?'));

  const open = async (id: string, v?: number) => {
    setMessage('');
    setError('');
    setPreview('');
    setCurrent(id);
    setDirty(false);
    if (!untrack(mayWrite)) return void (setEdit(null), redraw());
    const r = await call(`admin/code-module?id=${encodeURIComponent(id)}${v ? `&v=${v}` : ''}`);
    if (r.status !== 'ok') return setError(r.message || r.code);
    const m = r.module as CodeModuleVersion;
    const newest = untrack(info)?.versions[0]?.version ?? m.version;
    setEdit({ m: { id: m.id, label: m.label, hint: m.hint, fields: m.fields || [], html: m.html, minHeight: m.minHeight }, base: newest });
    // an older version opened: saved, it is the newest
    setDirty(m.version !== newest);
    redraw();
  };
  const select = async (id: string) => void ((await leave()) && (await open(id)));
  const create = async () => {
    if (!(await leave())) return;
    let id = SAMPLE.id;
    for (let i = 2; untrack(list).some((m) => m.id === id); i++) id = `${SAMPLE.id}-${i}`;
    setCurrent('');
    setEdit({ m: { ...(JSON.parse(JSON.stringify(SAMPLE)) as CodeModuleDef), id }, base: 0 });
    setDirty(true);
    setError('');
    setMessage('');
    setPreview('');
    redraw();
  };
  const change = (patch: Partial<CodeModuleDef>, again = false) => {
    const e = untrack(edit);
    if (!e) return;
    setEdit({ ...e, m: { ...e.m, ...patch } });
    setDirty(true);
    if (again) redraw();
  };
  const save = async () => {
    const e = edit();
    if (!e) return;
    const problem = codeModuleProblem(clean(e.m));
    if (problem) return setError(problem);
    setError('');
    const r = await saveChecked((base?: number) => call('admin/code-module/save', { module: clean(e.m), base: base ?? e.base }), (x) => x.base);
    if (r.status !== 'ok') return setError(r.message || r.code);
    await reload();
    await open(r.module.id);
    setMessage(T('modulesPanel.saved', 'Saved as version {v}. Pages go on with the version they have until it is changed there.', { v: r.module.version }));
  };
  const clean = (m: CodeModuleDef): CodeModuleDef => ({
    ...m,
    fields: (m.fields || []).map((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== '' && v !== false)) as unknown as ModuleField).map((f) => ({ ...f, label: f.label || f.name })),
  });
  const setState = async (v: number, state: object) => {
    const r = await call('admin/code-module/state', { id: untrack(current), version: v, ...state });
    if (r.status !== 'ok') return setError(r.message || r.code);
    setError('');
    await reload();
    redraw();
  };
  const remove = async () => {
    const id = untrack(current);
    if (!id || !(await askSure(T('modulesPanel.deleteSure', 'Delete the module {id} with all its versions?', { id }), { destructive: true, okText: T('modulesPanel.delete', 'Delete') }))) return;
    const r = await call('admin/code-module/delete', { id });
    if (r.status !== 'ok') return setError(r.message || r.code);
    setEdit(null);
    setCurrent(null);
    setDirty(false);
    await reload();
    redraw();
  };
  // in a frame of its own origin (none): what it runs can't reach the admin
  /**
   * The html into the frame by way of the server (it answers it as a page without an origin): a frame written here would
   * have the rules of the admin's page, which allow no scripts in a page.
   */
  const showPreview = (html: string) => {
    const form = document.createElement('form');
    form.method = 'post';
    form.action = '/api/cms/admin/code-module/preview';
    form.target = 'cms-module-preview';
    form.hidden = true;
    const field = document.createElement('textarea');
    field.name = 'html';
    field.value = html;
    form.appendChild(field);
    document.body.appendChild(form);
    form.submit();
    form.remove();
  };
  const show = () => {
    const m = clean(edit()!.m);
    const problem = codeModuleProblem(m);
    if (problem) return setError(problem);
    setError('');
    try {
      // (one that is needed and has no default: empty here)
      const props = moduleProps((m.fields || []).map((f) => ({ ...f, required: false })), {});
      const shim = `<script>lupineModule=()=>({props:${JSON.stringify(props).replace(/</g, '\\u003c')},set:(v)=>console.log('set',v)})</script>`;
      setPreview(`<!doctype html><meta charset="utf-8"><body style="font:14px system-ui;margin:12px">${shim}${fillModule(m, props)}`);
    } catch (e: any) {
      setError(String(e?.message || e));
    }
  };

  const Fields = () => {
    const fields = () => untrack(edit)?.m.fields || [];
    const set = (i: number, patch: Partial<ModuleField>, again = false) => change({ fields: fields().map((f, j) => (j === i ? { ...f, ...patch } : f)) }, again);
    return (
      <div>
        <table class='cms-table' style='width:100%;font-size:12px'>
          <tr>
            <th style='text-align:left'>{T('modulesPanel.name', 'Name')}</th>
            <th style='text-align:left'>{T('modulesPanel.kind', 'Kind')}</th>
            <th style='text-align:left'>{T('modulesPanel.label', 'Label')}</th>
            <th style='text-align:left'>{T('modulesPanel.default', 'Default')}</th>
            <th style='text-align:left' title={T('modulesPanel.patternHint', 'A text: a regular expression that the whole value must be. A choice: the values, with commas. A number: from–to (1-10)')}>{T('modulesPanel.takes', 'Takes')}</th>
            <th title={T('modulesPanel.neededHint', 'Nothing is shown without it')}>{T('modulesPanel.needed', 'Needed')}</th>
            <th></th>
          </tr>
          {fields().map((f, i) => (
            <tr>
              <td><input class='cms-input cms-code' value={f.name} onInput={(e: any) => set(i, { name: e.target.value.trim() })} /></td>
              <td>
                <select class='cms-input' onChange={(e: any) => set(i, { type: e.target.value, options: undefined, pattern: undefined, min: undefined, max: undefined }, true)}>
                  {MODULE_FIELD_TYPES.map((k) => <option value={k} selected={f.type === k}>{k}</option>)}
                </select>
              </td>
              <td><input class='cms-input' value={labelOf(f.label, designerLang())} onInput={(e: any) => set(i, { label: e.target.value })} /></td>
              <td><input class='cms-input' value={f.default === undefined ? '' : typeof f.default === 'object' ? JSON.stringify(f.default) : String(f.default)} onInput={(e: any) => set(i, { default: e.target.value === '' ? undefined : f.type === 'number' ? Number(e.target.value) : f.type === 'switch' ? e.target.value === 'true' : e.target.value })} /></td>
              <td>
                {f.type === 'select' ? (
                  <input class='cms-input cms-code' placeholder='a, b, c' value={(f.options || []).map((o) => String(o.value)).join(', ')} onInput={(e: any) => set(i, { options: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean).map((x: string) => ({ value: x, label: x })) })} />
                ) : f.type === 'number' ? (
                  <input class='cms-input cms-code' placeholder='1-10' value={f.min === undefined && f.max === undefined ? '' : `${f.min ?? ''}-${f.max ?? ''}`} onInput={(e: any) => {
                    const m = /^\s*(\d*)\s*-\s*(\d*)\s*$/.exec(e.target.value);
                    set(i, { min: m?.[1] ? Number(m[1]) : undefined, max: m?.[2] ? Number(m[2]) : undefined });
                  }} />
                ) : f.type === 'text' || f.type === 'plain' ? (
                  <input class='cms-input cms-code' placeholder='[0-9]{6,12}' value={f.pattern || ''} onInput={(e: any) => set(i, { pattern: e.target.value || undefined })} />
                ) : null}
              </td>
              <td style='text-align:center'><input type='checkbox' checked={!!f.required} onChange={(e: any) => set(i, { required: e.target.checked || undefined })} /></td>
              <td><button class='cms-btn small' onClick={() => change({ fields: fields().filter((_, j) => j !== i) }, true)}>×</button></td>
            </tr>
          ))}
        </table>
        <button class='cms-btn small' style='margin-top:4px' onClick={() => change({ fields: [...fields(), { name: `param${fields().length + 1}`, type: 'text', label: '' }] }, true)}>+ {T('modulesPanel.addParam', 'Parameter')}</button>
      </div>
    );
  };

  const Versions = () => {
    const m = untrack(info);
    if (!m) return null;
    return (
      <div style='margin-top:14px;border-top:1px solid var(--cms-border);padding-top:10px'>
        <b>{T('modulesPanel.versions', 'Versions')}</b>
        <table class='cms-table cms-module-versions' style='width:100%;font-size:12px;margin-top:6px'>
          {m.versions.map((v) => {
            const pages = [...new Set(m.used.filter((u) => u.v === v.version).map((u) => u.page))];
            return (
              <tr>
                <td><b>v{v.version}</b> <span class='cms-hint'>{stateText(v)}</span></td>
                <td class='cms-hint'>{v.created_at ? when(v.created_at) : ''} · {v.created_by}</td>
                <td class='cms-hint' title={pages.join(', ')}>{pages.length ? T('modulesPanel.usedBy', 'shown by {n}: {pages}', { n: pages.length, pages: pages.slice(0, 3).join(', ') + (pages.length > 3 ? ' …' : '') }) : ''}</td>
                <td style='text-align:right;white-space:nowrap'>
                  {untrack(mayWrite) ? (
                    <>
                      <button class='cms-btn small' title={T('modulesPanel.openHint', 'Into the editor (saved, it is the newest version)')} onClick={async () => void ((await leave()) && (await open(m.id, v.version)))}>{T('modulesPanel.open', 'Open')}</button>{' '}
                      <select class='cms-input' style='width:auto;display:inline-block' title={T('modulesPanel.stateHint', 'What pages with this version show')} onChange={(e: any) => {
                        const x = e.target.value;
                        void setState(v.version, x === 'off' ? { off: true } : x ? { replacedBy: Number(x) } : {});
                      }}>
                        <option value=''>{T('modulesPanel.shows', 'shows itself')}</option>
                        <option value='off' selected={!!v.off}>{T('modulesPanel.showsNothing', 'shows nothing')}</option>
                        {m.versions.filter((x) => x.version !== v.version).map((x) => <option value={String(x.version)} selected={v.replacedBy === x.version}>{T('modulesPanel.showsOther', 'shows v{v}', { v: x.version })}</option>)}
                      </select>
                    </>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </table>
      </div>
    );
  };

  const Editor = () => {
    const m = () => untrack(edit)!.m;
    return (
      <div>
        <Row label='id' hint={T('modulesPanel.idHint', 'a-z 0-9 -: ad-banner. Pages know it by this')}>
          <input class='cms-input cms-code cms-module-id' value={m().id} disabled={untrack(edit)!.base > 0} onInput={(e: any) => change({ id: e.target.value.trim() })} />
        </Row>
        <Row label={T('modulesPanel.label', 'Label')}><input class='cms-input' value={m().label || ''} onInput={(e: any) => change({ label: e.target.value || undefined })} /></Row>
        <Row label={T('modulesPanel.hint', 'What it is for')}><input class='cms-input' value={m().hint || ''} onInput={(e: any) => change({ hint: e.target.value || undefined })} /></Row>
        <Row label={T('blocks.minHeight', 'Height at least')}><input class='cms-input' type='number' min='0' value={m().minHeight ?? ''} onInput={(e: any) => change({ minHeight: Number(e.target.value) || undefined })} /></Row>
        <Row label={T('modulesPanel.params', 'Parameters')} hint={T('modulesPanel.paramsHint', 'What the pages fill in')} wide><Fields /></Row>
        <Row label='HTML' wide>
          <textarea
            class='cms-input cms-code cms-module-html' rows={18} spellcheck={false} style='width:100%;font-size:12px;line-height:1.5;white-space:pre;tab-size:2'
            onInput={(e: any) => change({ html: e.target.value })}
            onKeyDown={(e: any) => {
              // Tab: two spaces (not the next field)
              if (e.key !== 'Tab' || e.shiftKey) return;
              e.preventDefault();
              const t = e.target as HTMLTextAreaElement;
              const at = t.selectionStart;
              t.value = t.value.slice(0, at) + '  ' + t.value.slice(t.selectionEnd);
              t.selectionStart = t.selectionEnd = at + 2;
              change({ html: t.value });
            }}
          >{m().html}</textarea>
          <details style='margin-top:4px'>
            <summary class='cms-hint' style='cursor:pointer'>{T('modulesPanel.howValuesGo', 'How the values get into it')}</summary>
            <pre class='cms-code' style='font-size:11px;white-space:pre-wrap;margin:4px 0'>{HELP}</pre>
          </details>
          <button class='cms-btn small' style='margin-top:6px' onClick={show}>{T('modulesPanel.preview', 'Preview with the defaults')}</button>
          {() => (preview() ? <iframe name='cms-module-preview' sandbox='allow-scripts' ref={(el: any) => el && setTimeout(() => showPreview(untrack(preview)), 0)} style='width:100%;height:220px;border:1px solid var(--cms-border);border-radius:6px;margin-top:6px;background:#fff'></iframe> : null)}
        </Row>
      </div>
    );
  };

  return (
    <div css={panelCss} class='cms-code-modules cms-split'>
      <div class='cms-split-list'>
        <div class='cms-line' style='padding:10px;gap:6px'>
          <b class='cms-grow'>{T('modulesPanel.modules', 'Code modules')}</b>
          {() => (mayWrite() ? <button class='cms-btn small cms-module-new' onClick={() => void create()}>+ {T('modulesPanel.new', 'New')}</button> : null)}
          <button class='cms-btn small' onClick={() => void reload()}>↻</button>
        </div>
        <div class='cms-line' style='padding:0 10px 6px'>
          <input class='cms-input' placeholder={T('pages.search', 'Search…')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} />
        </div>
        <div class='cms-split-rows'>
          <ListTable
            id='code-modules' narrow rows={found} rowKey={(m) => m.id} active={current} onRowPress={(m) => void select(m.id)}
            empty={T('modulesPanel.noneYet', 'None yet. Devadmin writes them; pages show them with the block Code module.')}
            columns={[
              {
                key: 'label', title: T('modulesPanel.module', 'Module'), sortable: true, value: (m) => nameOf(m),
                render: (m) => (
                  <div>
                    <div>{nameOf(m)}</div>
                    <div class='cms-hint cms-code'>{m.id} · v{m.versions[0]?.version}</div>
                  </div>
                ) as any,
              },
              { key: 'used', title: T('modulesPanel.pages', 'Pages'), width: 70, sortable: true, value: (m) => new Set(m.used.map((u) => u.page)).size },
            ] as Column<ModuleInfo>[]}
          />
        </div>
      </div>
      <div class='cms-split-main'>
        {() => {
          tick();
          const e = untrack(edit);
          const m = untrack(info);
          if (!e && !m) return <div class='cms-hint' style='padding:24px'>{T('modulesPanel.choose', 'Html with its scripts, for the web site: an ad, a map, the widget of another site. Devadmin writes it and says what it takes; whoever makes pages adds the block Code module and fills that in.')}</div>;
          return (
            <>
              <div class='cms-line cms-split-bar'>
                <b>{e ? e.m.id : m!.id}</b>
                <span class='cms-hint'>{m ? `v${m.versions[0]?.version}` : T('modulesPanel.new', 'New')}</span>
                <span class='cms-grow'></span>
                {e && m ? <button class='cms-btn small' style='color:var(--cms-red)' onClick={() => void remove()}>{T('modulesPanel.delete', 'Delete')}</button> : null}
                {e ? <button class='cms-btn small primary cms-module-save' disabled={() => !dirty()} onClick={() => void save()}>{m ? T('modulesPanel.saveVersion', 'Save as version {v}', { v: (m.versions[0]?.version || 0) + 1 }) : T('modulesPanel.save', 'Save')}</button> : null}
              </div>
              <div class='cms-error' style='padding:4px 12px'>{error}</div>
              <div class='cms-hint' style='padding:0 12px;color:var(--cms-green)'>{message}</div>
              <div style='flex:1;overflow:auto;padding:4px 12px 16px'>
                {e ? <Editor /> : <div class='cms-hint'>{m!.versions[0]?.hint}</div>}
                <Versions />
              </div>
            </>
          );
        }}
      </div>
      <ModalHost />
    </div>
  );
};

/** the prop module of the block Code module: which one, its version (a newer one is offered), its values */
export const CodeModuleEditor = (p: { value: () => unknown; onChange: (v: Value | undefined) => void }) => {
  ensureModules();
  const ref = () => refOf(p.value());
  const set = (r: CodeModuleRef | undefined) => p.onChange(r as unknown as Value | undefined);
  // made again only for another module or version (not while a value is typed in)
  const shape = () => `${ref()?.id || ''}@${ref()?.v || ''} ${list().length}`;
  let last = '';
  let kept: any;
  return (
    <div class='cms-code-module-editor' style='display:flex;flex-direction:column;gap:8px'>
      {() => {
        const now = shape();
        if (now === last) return kept;
        last = now;
        return (kept = untrack(() => {
          const r = ref();
          const m = list().find((x) => x.id === r?.id);
          const v = m?.versions.find((x) => x.version === r?.v);
          const newest = m?.versions[0];
          return (
            <>
              <select class='cms-input' onChange={(e: any) => {
                const next = list().find((x) => x.id === e.target.value)?.versions[0];
                set(next ? { id: next.id, v: next.version } : undefined);
              }}>
                <option value=''>{list().length ? T('modulesPanel.chooseOne', '(choose)') : T('modulesPanel.noModules', '(no code modules yet: devadmin writes them)')}</option>
                {list().map((x) => <option value={x.id} selected={x.id === r?.id}>{nameOf(x)}</option>)}
              </select>
              {r && !v ? <div class='cms-error'>{T('modulesPanel.gone', 'There is no module {id} v{v} any more.', { id: r.id, v: r.v })}</div> : null}
              {v?.hint ? <div class='cms-hint'>{v.hint}</div> : null}
              {r && newest && newest.version !== r.v ? (
                <div class='cms-line' style='gap:6px'>
                  <span class='cms-hint cms-grow'>{T('modulesPanel.older', 'v{v} is shown; v{newest} is there', { v: r.v, newest: newest.version })} {v ? stateText(v) : ''}</span>
                  <button class='cms-btn small' onClick={() => set({ ...ref()!, v: newest.version })}>{T('modulesPanel.useNewest', 'Use v{v}', { v: newest.version })}</button>
                </div>
              ) : null}
              {(v?.fields || []).map((f) => (
                <div>
                  <div class='cms-hint'>{labelOf(f.label, designerLang()) || f.name}{f.required ? ' *' : ''}</div>
                  <FieldEditor
                    field={{ ...f, bindable: true }} value={() => ref()?.values?.[f.name]}
                    onChange={(x) => {
                      const { [f.name]: _, ...rest } = ref()?.values || {};
                      const values = x === undefined || x === '' ? rest : { ...rest, [f.name]: x };
                      const { values: __, ...base } = ref()!;
                      set(Object.keys(values).length ? { ...base, values } : base);
                    }}
                  />
                  {f.hint ? <div class='cms-hint'>{labelOf(f.hint, designerLang())}</div> : null}
                </div>
              ))}
            </>
          );
        }));
      }}
    </div>
  );
};
