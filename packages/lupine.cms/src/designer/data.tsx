/** @jsxImportSource lupine.web */
// The data of a page: named sources that the server fetches before the page is shown (so search engines see it too).
// Records of a collection (a list with pages, or one record by the id in the address), fixed values, or a function of
// the app (defineData). Blocks use them by their names: { $bind: 'news' }, item.title in a List.

import { createSignal, untrack } from 'lupine.web';
import { DataSource, isBind, isObject, Value } from '../shared/model';
import { labelOf } from '../blocks/registry';
import { ds, openCollections } from './store';
import { designerLang, editText, openModal, Row, T } from './ui';
import { FilterEditor } from './filter';
import { FlowSelect } from './fields';

type Sources = { [name: string]: DataSource };
type CollectionSource = Extract<DataSource, { from: 'collection' }>;
const NAME = /^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/;

/** how a collection source takes its records */
const modeOf = (s: CollectionSource) => (s.id !== undefined ? 'id' : s.one ? 'one' : 'list');
/** the parameter of the address that an id binds to ('id' of { $bind: 'params.id' }) */
const paramOf = (v: Value | undefined) => (isBind(v) && v.$bind.startsWith('params.') ? v.$bind.slice(7) : '');

export const openDataSources = (value: Sources | undefined, onSave: (v: Sources | undefined) => void) => {
  let data: Sources = JSON.parse(JSON.stringify(value || {}));
  const [shape, setShape] = createSignal(0);
  const bump = () => setShape((n) => n + 1);
  const [error, setError] = createSignal('');
  const set = (name: string, s: DataSource, structural = false) => {
    data = { ...data, [name]: s };
    if (structural) bump();
  };
  const add = (from: DataSource['from']) => {
    let i = Object.keys(data).length + 1;
    let name = from === 'collection' ? (ds.collections()[0]?.name || 'records') : `data${i}`;
    while (data[name]) name = `${from === 'collection' ? 'records' : 'data'}${++i}`;
    const s: DataSource =
      from === 'collection'
        ? { from, collection: ds.collections()[0]?.name || '', limit: 20 }
        : from === 'static'
          ? { from, value: {} }
          : from === 'flow'
            ? { from, flow: ds.flows().find((f) => f.trigger === 'manual')?.name || '' }
            : { from: 'call', name: '' };
    set(name, s, true);
  };
  const rename = (old: string, name: string) => {
    if (name === old) return;
    if (!NAME.test(name)) return setError(T(`名字 ${name} 不行：字母、数字和 _`, `The name ${name} won't do: letters, digits and _`));
    if (data[name]) return setError(T(`已经有 ${name}`, `There is ${name} already`));
    setError('');
    data = Object.fromEntries(Object.entries(data).map(([k, v]) => (k === old ? [name, v] : [k, v])));
    bump();
  };

  const CollectionEditor = (p: { name: string }) => {
    const s = () => data[p.name] as CollectionSource;
    const patch = (x: Partial<CollectionSource>, structural = false) => {
      const next: any = { ...s(), ...x };
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      set(p.name, next, structural);
    };
    const def = () => ds.collections().find((c) => c.name === s().collection)?.def;
    const mode = untrack(() => modeOf(s()));
    return (
      <>
        <Row label={T('集合', 'Collection')}>
          <div class='cms-line'>
            <select class='cms-input cms-grow' onChange={(e: any) => patch({ collection: e.target.value }, true)}>
              {ds.collections().map((c) => <option value={c.name} selected={s().collection === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
            </select>
            <button class='cms-btn small' title={T('集合', 'Collections')} onClick={() => openCollections(s().collection)}>⋯</button>
          </div>
        </Row>
        <Row label={T('取', 'Takes')}>
          <select class='cms-input' onChange={(e: any) => {
            const m = e.target.value;
            if (m === 'id') patch({ id: { $bind: 'params.id' }, one: undefined, limit: undefined, page: undefined, notFound: true }, true);
            else if (m === 'one') patch({ id: undefined, one: true, limit: undefined, page: undefined, notFound: true }, true);
            else patch({ id: undefined, one: undefined, notFound: undefined, limit: 20 }, true);
          }}>
            <option value='list' selected={mode === 'list'}>{T('列表（分页：?page=2）', 'A list (pages: ?page=2)')}</option>
            <option value='id' selected={mode === 'id'}>{T('一条：按地址里的 id（/news/:id）', 'One: by the id in the address (/news/:id)')}</option>
            <option value='one' selected={mode === 'one'}>{T('一条：条件的第一条', 'One: the first that fits the filter')}</option>
          </select>
        </Row>
        {mode === 'id' ? (
          <Row label={T('地址参数', 'Address param')} hint={T('页面地址里的 :id', 'The :id in the address of the page')}>
            <input class='cms-input cms-code' value={paramOf(untrack(s).id) || 'id'} onInput={(e: any) => patch({ id: { $bind: `params.${e.target.value.trim() || 'id'}` } })} />
          </Row>
        ) : null}
        <Row label={T('条件', 'Filter')} hint={T('值可以是 =params.cat（地址参数）、$USER（当前用户）、$NOW、$TODAY', 'A value may be =params.cat (from the address), $USER (the visitor), $NOW, $TODAY')}>
          {() => {
            // made again for another collection (its fields)
            const c = s().collection;
            return untrack(() => <FilterEditor value={() => s().filter} onChange={(f) => patch({ filter: f })} fields={() => ds.collections().find((x) => x.name === c)?.def.fields || []} binds />);
          }}
        </Row>
        {mode !== 'id' ? (
          <Row label={T('排序', 'Order')} hint={T('-created_at, title（空：集合的顺序）', "-created_at, title (empty: the collection's)")}>
            <input class='cms-input cms-code' value={(untrack(s).sort || []).join(', ')} onInput={(e: any) => {
              const sort = e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean);
              patch({ sort: sort.length ? sort : undefined });
            }} />
          </Row>
        ) : null}
        {mode === 'list' ? (
          <Row label={T('每页', 'A page')}>
            <input class='cms-input' type='number' min='1' max='200' value={String(untrack(s).limit ?? 20)} onInput={(e: any) => patch({ limit: Number(e.target.value) || undefined })} />
          </Row>
        ) : null}
        {() =>
          (def()?.fields || []).some((f) => f.type === 'ref') ? (
            <Row label={T('展开关联', 'Expand references')} hint={T('关联字段给出 { id, title }', 'Reference fields as { id, title }')}>
              <div class='cms-line' style='flex-wrap:wrap'>
                {def()!.fields.filter((f) => f.type === 'ref').map((f) => (
                  <label class='cms-line'>
                    <input type='checkbox' checked={(untrack(s).expand || []).includes(f.name)} onChange={(e: any) => {
                      const now = new Set(s().expand || []);
                      if (e.target.checked) now.add(f.name);
                      else now.delete(f.name);
                      patch({ expand: now.size ? [...now] : undefined });
                    }} />
                    {f.name}
                  </label>
                ))}
              </div>
            </Row>
          ) : null
        }
        {mode !== 'list' ? (
          <Row label={T('没有时 404', '404 without it')}>
            <input type='checkbox' checked={!!untrack(s).notFound} onChange={(e: any) => patch({ notFound: e.target.checked || undefined })} />
          </Row>
        ) : null}
      </>
    );
  };

  const SourceEditor = (p: { name: string }) => {
    const s = untrack(() => data[p.name]);
    return (
      <div style='border:1px solid var(--cms-line);border-radius:8px;margin-bottom:10px;padding:4px 0'>
        <div class='cms-line' style='padding:4px 10px;gap:8px'>
          <input class='cms-input cms-code' style='width:160px;font-weight:600' value={p.name} onChange={(e: any) => rename(p.name, e.target.value.trim())} />
          <span class='cms-hint'>
            {s.from === 'collection' ? T('集合的记录', 'Records of a collection') : s.from === 'static' ? T('固定的值', 'Fixed values') : s.from === 'call' ? T('应用的函数（defineData）', "The app's function (defineData)") : s.from === 'flow' ? T('流程的回答（只运行读取的步骤）', "A flow's answer (its reading steps only)") : (s as DataSource).from}
          </span>
          <span class='cms-grow'></span>
          <span class='cms-hint cms-code'>{`{ $bind: '${p.name}' }`}</span>
          <button class='cms-btn small' title={T('删除', 'Remove')} onClick={() => {
            const { [p.name]: _, ...rest } = data;
            data = rest;
            bump();
          }}>×</button>
        </div>
        {s.from === 'collection' ? (
          <CollectionEditor name={p.name} />
        ) : s.from === 'static' ? (
          <Row label={T('值', 'Value')}>
            <button class='cms-btn' onClick={() => editText({
              title: `${p.name} (JSON)`, json: true, value: JSON.stringify((data[p.name] as any).value ?? null, null, 2),
              onSave: (t) => {
                set(p.name, { from: 'static', value: t.trim() ? JSON.parse(t) : null });
                setTimeout(show, 0);
              },
            })}>{T('编辑…', 'Edit…')}</button>
          </Row>
        ) : s.from === 'call' ? (
          <>
            <Row label={T('函数', 'Function')}>
              <input class='cms-input cms-code' value={(s as any).name || ''} placeholder='news.latest' onInput={(e: any) => set(p.name, { ...(data[p.name] as any), name: e.target.value.trim() })} />
            </Row>
            <Row label={T('参数', 'Arguments')}>
              <button class='cms-btn' onClick={() => editText({
                title: `${p.name}: ${T('参数', 'arguments')} (JSON)`, json: true, value: JSON.stringify((data[p.name] as any).args || {}, null, 2),
                onSave: (t) => {
                  set(p.name, { ...(data[p.name] as any), args: t.trim() ? JSON.parse(t) : undefined });
                  setTimeout(show, 0);
                },
              })}>{T('编辑…', 'Edit…')}</button>
            </Row>
            <Row label={T('没有时 404', '404 without it')} hint={T('函数什么也没给（null）：页面是「找不到」', 'The function gave nothing (null): the page is "not found"')}>
              <input type='checkbox' checked={!!(s as any).notFound} onChange={(e: any) => set(p.name, { ...(data[p.name] as any), notFound: e.target.checked || undefined })} />
            </Row>
          </>
        ) : s.from === 'flow' ? (
          <>
            <Row label={T('流程', 'Flow')} hint={T('手动运行的流程；访客要在它的「谁能运行」里', 'A flow run by hand; visitors must be in its "who may run it"')}>
              <FlowSelect value={() => String((data[p.name] as any).flow || '')} onChange={(v) => set(p.name, { ...(data[p.name] as any), flow: v })} only={['manual']} />
            </Row>
            <Row label={T('输入', 'Input')} hint={T('JSON；值可以用 {{params.id}}', 'JSON; values may use {{params.id}}')}>
              <button class='cms-btn' onClick={() => editText({
                title: `${p.name}: ${T('输入', 'input')} (JSON)`, json: true, value: JSON.stringify((data[p.name] as any).input || {}, null, 2),
                onSave: (t) => {
                  set(p.name, { ...(data[p.name] as any), input: t.trim() ? JSON.parse(t) : undefined });
                  setTimeout(show, 0);
                },
              })}>{T('编辑…', 'Edit…')}</button>
            </Row>
          </>
        ) : (
          <div class='cms-hint' style='padding:4px 10px'>{JSON.stringify(s)}</div>
        )}
      </div>
    );
  };

  const show = () =>
    openModal({
      title: T('页面的数据', 'The data of the page'),
      wide: true,
      body: () => (
        <div>
          <div class='cms-hint' style='padding:0 0 8px'>
            {T('服务器在显示页面之前取得这些数据。区块用名字使用：列表的“数据”填 { $bind: "名字" }，列表里用 item.字段。', 'The server fetches them before the page is shown. Blocks use them by name: a List takes { $bind: "name" }, inside it item.field.')}
          </div>
          {() => {
            shape();
            const names = Object.keys(untrack(() => data));
            return names.length ? names.map((name) => <SourceEditor name={name} />) : <div class='cms-hint'>{T('还没有数据。', 'No data yet.')}</div>;
          }}
          <div class='cms-error'>{error}</div>
          <div class='cms-line' style='gap:6px;margin-top:6px'>
            <button class='cms-btn small' disabled={!ds.collections().length} title={ds.collections().length ? '' : T('先建一个集合', 'Make a collection first')} onClick={() => add('collection')}>+ {T('集合的记录', 'Records of a collection')}</button>
            <button class='cms-btn small' onClick={() => add('static')}>+ {T('固定的值', 'Fixed values')}</button>
            <button class='cms-btn small' onClick={() => add('call')}>+ {T('应用的函数', "The app's function")}</button>
            <button class='cms-btn small' onClick={() => add('flow')}>+ {T('流程', 'A flow')}</button>
            <span class='cms-grow'></span>
            <button class='cms-btn small' onClick={() => editText({
              title: 'JSON', json: true, value: JSON.stringify(data, null, 2),
              onSave: (t) => {
                const v = t.trim() ? JSON.parse(t) : {};
                if (!isObject(v)) return T('需要一个对象', 'An object is needed');
                data = v as Sources;
                bump();
                setTimeout(show, 0);
              },
            })}>JSON…</button>
          </div>
        </div>
      ),
      ok: () => onSave(Object.keys(data).length ? data : undefined),
      okText: T('确定', 'OK'),
    });
  show();
};
