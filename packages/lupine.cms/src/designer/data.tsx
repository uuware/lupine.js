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
const modeOf = (s: CollectionSource) => (s.key ? 'key' : s.id !== undefined ? 'id' : s.one ? 'one' : 'list');
type AggregateSource = Extract<DataSource, { from: 'aggregate' }>;
const list = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean);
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
    let name = from === 'collection' ? (ds.collections()[0]?.name || 'records') : from === 'aggregate' ? 'stats' : from === 'slots' ? 'slots' : from === 'history' ? 'history' : `data${i}`;
    while (data[name]) name = `${from === 'collection' ? 'records' : 'data'}${++i}`;
    const s: DataSource =
      from === 'collection'
        ? { from, collection: ds.collections()[0]?.name || '', limit: 20 }
        : from === 'aggregate'
          ? { from, collection: ds.collections()[0]?.name || '', measures: { count: 'count' } }
        : from === 'history'
          ? { from, collection: ds.collections().find((c) => c.def.history)?.name || '', id: { $bind: 'params.id' } }
        : from === 'slots'
          ? { from, day: { $bind: 'params.day' }, hours: '09:00-18:00', duration: 30, step: 15 }
        : from === 'static'
          ? { from, value: {} }
          : from === 'flow'
            ? { from, flow: ds.flows().find((f) => f.trigger === 'manual')?.name || '' }
            : { from: 'call', name: '' };
    set(name, s, true);
  };
  const rename = (old: string, name: string) => {
    if (name === old) return;
    if (!NAME.test(name)) return setError(T('data.theNameNameWon', "The name {name} won't do: letters, digits and _", { name }));
    if (data[name]) return setError(T('data.thereIsNameAlready', 'There is {name} already', { name }));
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
        <Row label={T('data.collection', 'Collection')}>
          <div class='cms-line'>
            <select class='cms-input cms-grow' onChange={(e: any) => patch({ collection: e.target.value }, true)}>
              {ds.collections().map((c) => <option value={c.name} selected={s().collection === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
            </select>
            <button class='cms-btn small' title={T('data.collections', 'Collections')} onClick={() => openCollections(s().collection)}>⋯</button>
          </div>
        </Row>
        <Row label={T('data.takes', 'Takes')}>
          <select class='cms-input' onChange={(e: any) => {
            const m = e.target.value;
            if (m === 'id') patch({ id: { $bind: 'params.id' }, one: undefined, key: undefined, limit: undefined, page: undefined, notFound: true }, true);
            else if (m === 'one') patch({ id: undefined, one: true, key: undefined, limit: undefined, page: undefined, notFound: true }, true);
            else if (m === 'key') {
              const field = def()?.byKey?.field || 'code';
              patch({ id: undefined, one: undefined, search: undefined, neighbors: undefined, limit: undefined, page: undefined, count: undefined, notFound: true, key: { value: { $bind: `params.${field}` } }, fields: undefined }, true);
            } else patch({ id: undefined, one: undefined, key: undefined, notFound: undefined, neighbors: undefined, limit: 20 }, true);
          }}>
            <option value='list' selected={mode === 'list'}>{T('data.aListPagesPage', 'A list (pages: ?page=2)')}</option>
            <option value='id' selected={mode === 'id'}>{T('data.oneByTheId', 'One: by the id in the address (/news/:id)')}</option>
            <option value='one' selected={mode === 'one'}>{T('data.oneTheFirstThat', 'One: the first that fits the filter')}</option>
            <option value='key' selected={mode === 'key'}>{T('data.oneByKey', 'One: by a code of its own in the address, for whoever has it (/o/:code)')}</option>
          </select>
        </Row>
        {mode === 'key' ? (
          <>
            <Row label={T('data.keyField', 'Its code')} hint={T('data.keyFieldHint2', 'The collection says which field is the code and what whoever has it gets (the collection › Read by a code)')}>
              <div class='cms-line'>
                <span class='cms-grow cms-code'>
                  {() => (def()?.byKey ? `${def()!.byKey!.field} → ${def()!.byKey!.fields.join(', ')}` : T('data.noByKey', 'The collection is not read by a code yet'))}
                </span>
                <button class='cms-btn small' onClick={() => openCollections(s().collection)}>⋯</button>
              </div>
            </Row>
            <Row label={T('data.addressParam', 'Address param')}>
              <input class='cms-input cms-code' value={paramOf(untrack(s).key?.value) || 'code'} onInput={(e: any) => patch({ key: { value: { $bind: `params.${e.target.value.trim() || 'code'}` } } })} />
            </Row>
            <Row label={T('data.onlyFields', 'Only these fields')} hint={T('data.onlyFieldsHint2', 'Some of those the code gives: field, field … (empty: all of them)')}>
              <input class='cms-input cms-code' value={(untrack(s).fields || []).join(', ')} onInput={(e: any) => patch({ fields: list(e.target.value).length ? list(e.target.value) : undefined })} />
            </Row>
          </>
        ) : null}
        {mode === 'id' ? (
          <Row label={T('data.addressParam', 'Address param')} hint={T('data.theIdInThe', 'The :id in the address of the page')}>
            <input class='cms-input cms-code' value={paramOf(untrack(s).id) || 'id'} onInput={(e: any) => patch({ id: { $bind: `params.${e.target.value.trim() || 'id'}` } })} />
          </Row>
        ) : null}
        {mode === 'list' ? (
          <Row label={T('data.search', 'Search')} hint={T('data.searchHint', 'Words of the address (?q=) in any of these fields: q | title, author')}>
            <input class='cms-input cms-code' placeholder='q | title, author' value={untrack(s).search ? `${paramOf(untrack(s).search!.q) || 'q'} | ${untrack(s).search!.fields.join(', ')}` : ''} onInput={(e: any) => {
              const [q, f] = String(e.target.value).split('|');
              const fields = list(f || '');
              patch({ search: q?.trim() && fields.length ? { q: { $bind: `params.${q.trim()}` }, fields } : undefined });
            }} />
          </Row>
        ) : null}
        {mode === 'id' || mode === 'one' ? (
          <Row label={T('data.countView', 'A view')} hint={T('data.countViewHint', 'The page shows the record: its fields that count views add one (once a visitor in 10 minutes)')}>
            <input type='checkbox' checked={!!untrack(s).count} onChange={(e: any) => patch({ count: e.target.checked || undefined })} />
          </Row>
        ) : null}
        {mode === 'id' || mode === 'one' ? (
          <Row label={T('data.neighbors', 'Before and after')} hint={T('data.neighborsHint', 'prev and next by a field, within the same value of another: n | book (the chapters of a book)')}>
            <input class='cms-input cms-code' placeholder='n | book' value={untrack(s).neighbors ? `${untrack(s).neighbors!.by}${untrack(s).neighbors!.within ? ' | ' + untrack(s).neighbors!.within : ''}` : ''} onInput={(e: any) => {
              const [by, within] = String(e.target.value).split('|').map((x) => x.trim());
              patch({ neighbors: by ? { by, ...(within ? { within } : {}) } : undefined });
            }} />
          </Row>
        ) : null}
        <Row label={T('data.filter', 'Filter')} hint={T('data.aValueMayBe', 'A value may be =params.cat (from the address), $USER (the visitor), $NOW, $TODAY')}>
          {() => {
            // made again for another collection (its fields)
            const c = s().collection;
            return untrack(() => <FilterEditor value={() => s().filter} onChange={(f) => patch({ filter: f })} fields={() => ds.collections().find((x) => x.name === c)?.def.fields || []} binds />);
          }}
        </Row>
        {mode !== 'id' ? (
          <Row label={T('data.order', 'Order')} hint={T('data.createdAtTitleEmpty', "-created_at, title (empty: the collection's)")}>
            <input class='cms-input cms-code' value={(untrack(s).sort || []).join(', ')} onInput={(e: any) => {
              const sort = e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean);
              patch({ sort: sort.length ? sort : undefined });
            }} />
          </Row>
        ) : null}
        {mode === 'list' ? (
          <Row label={T('data.aPage', 'A page')}>
            <input class='cms-input' type='number' min='1' max='200' value={String(untrack(s).limit ?? 20)} onInput={(e: any) => patch({ limit: Number(e.target.value) || undefined })} />
          </Row>
        ) : null}
        {() =>
          (def()?.fields || []).some((f) => f.type === 'ref') ? (
            <Row label={T('data.expandReferences', 'Expand references')} hint={T('data.referenceFieldsAsId', 'Reference fields as { id, title }')}>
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
          <Row label={T('data.n404WithoutIt', '404 without it')}>
            <input type='checkbox' checked={!!untrack(s).notFound} onChange={(e: any) => patch({ notFound: e.target.checked || undefined })} />
          </Row>
        ) : null}
        <Row label={T('data.live', 'Live')} hint={T('data.liveHint', 'Loaded again when the collection changes on the server (what others do)')}>
          <input type='checkbox' checked={untrack(s).live === true} onChange={(e: any) => patch({ live: e.target.checked || undefined })} />
        </Row>
      </>
    );
  };

  const AggregateEditor = (p: { name: string }) => {
    const s = () => data[p.name] as AggregateSource;
    const patch = (x: Partial<AggregateSource>, structural = false) => {
      const next: any = { ...s(), ...x };
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      set(p.name, next, structural);
    };
    const measures = untrack(() => Object.entries(s().measures || { count: 'count' }));
    return (
      <>
        <Row label={T('data.collection', 'Collection')}>
          <select class='cms-input' onChange={(e: any) => patch({ collection: e.target.value }, true)}>
            {ds.collections().map((c) => <option value={c.name} selected={s().collection === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
          </select>
        </Row>
        <Row label={T('data.filter', 'Filter')} hint={T('data.aValueMayBe', 'A value may be =params.cat (from the address), $USER (the visitor), $NOW, $TODAY')}>
          {() => {
            const c = s().collection;
            return untrack(() => <FilterEditor value={() => s().filter} onChange={(f) => patch({ filter: f })} fields={() => ds.collections().find((x) => x.name === c)?.def.fields || []} binds />);
          }}
        </Row>
        <Row label={T('data.groupBy', 'Group by')} hint={T('data.groupByHint', 'Fields; a time by day, week, month, year: status, created_at:day. Empty: one row of the whole')}>
          <input class='cms-input cms-code' value={(untrack(s).group || []).join(', ')} onInput={(e: any) => patch({ group: list(e.target.value).length ? list(e.target.value) : undefined })} />
        </Row>
        <Row label={T('data.measures', 'Work out')} hint={T('data.measuresHint', 'name = count | sum:field | avg:field | min:field | max:field | distinct:field, one a line')}>
          <textarea class='cms-input cms-code' rows={3} onInput={(e: any) => {
            const out: { [k: string]: string } = {};
            for (const line of String(e.target.value).split('\n')) {
              const [k, v] = line.split('=').map((x) => x.trim());
              if (k && v) out[k] = v;
            }
            patch({ measures: Object.keys(out).length ? out : undefined });
          }}>{measures.map(([k, v]) => `${k} = ${v}`).join('\n')}</textarea>
        </Row>
        <Row label={T('data.order', 'Order')} hint={T('data.aggregateSortHint', 'By a group or what is worked out: -sales')}>
          <input class='cms-input cms-code' value={(untrack(s).sort || []).join(', ')} onInput={(e: any) => patch({ sort: list(e.target.value).length ? list(e.target.value) : undefined })} />
        </Row>
        <Row label={T('data.atMost', 'At most')}>
          <input class='cms-input' type='number' min='1' max='1000' value={String(untrack(s).limit ?? '')} onInput={(e: any) => patch({ limit: Number(e.target.value) || undefined })} />
        </Row>
      </>
    );
  };

  // a value of a source: '=staff.hours' is the value of the page's data (a bind), else the text or the number
  const valueText = (v: unknown) => (isObject(v) && typeof (v as any).$bind === 'string' ? `=${(v as any).$bind}` : v == null ? '' : String(v));
  const textValue = (t: string): Value | undefined => {
    const x = t.trim();
    if (!x) return undefined;
    if (x.startsWith('=')) return { $bind: x.slice(1).trim() };
    return /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : x;
  };
  const HistoryEditor = (p: { name: string }) => {
    const s = () => data[p.name] as Extract<DataSource, { from: 'history' }>;
    const patch = (x: object) => set(p.name, { ...s(), ...x } as DataSource);
    return (
      <>
        <Row label={T('data.collection', 'Collection')} hint={T('data.historyHint', 'One that keeps the history of its records')}>
          <select class='cms-input' onChange={(e: any) => patch({ collection: e.target.value })}>
            {ds.collections().filter((c) => c.def.history).map((c) => <option value={c.name} selected={untrack(s).collection === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
          </select>
        </Row>
        <Row label={T('data.historyId', 'Of the record')}>
          <input class='cms-input cms-code' placeholder='=params.id' value={valueText(untrack(s).id)} onInput={(e: any) => patch({ id: textValue(e.target.value) ?? { $bind: 'params.id' } })} />
        </Row>
      </>
    );
  };
  const SlotsEditor = (p: { name: string }) => {
    const s = () => data[p.name] as Extract<DataSource, { from: 'slots' }>;
    const patch = (x: object, structural = false) => {
      const next: any = { ...s(), ...x };
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      set(p.name, next, structural);
    };
    const input = (key: 'day' | 'hours' | 'duration' | 'step' | 'lead', placeholder: string) => (
      <input class='cms-input cms-code' placeholder={placeholder} value={valueText(untrack(s)[key])} onInput={(e: any) => patch({ [key]: textValue(e.target.value) })} />
    );
    const taken = () => s().taken;
    return (
      <>
        <Row label={T('data.slotsDay', 'Day')} hint={T('data.slotsDayHint', '=params.day (YYYY-MM-DD in the address); empty: today')}>{input('day', '=params.day')}</Row>
        <Row label={T('data.slotsHours', 'Hours of work')} hint={T('data.slotsHoursHint', "09:00-12:00, 13:00-18:00 every day, or a field with { mon: '09:00-18:00', sat: '10:00-14:00', '2026-12-25': '' }: =staff.hours")}>{input('hours', '=staff.hours')}</Row>
        <Row label={T('data.slotsDuration', 'Minutes long')}>{input('duration', '=service.duration')}</Row>
        <Row label={T('data.slotsStep', 'A start every … minutes')}>{input('step', '15')}</Row>
        <Row label={T('data.slotsLead', 'Not sooner than … minutes')}>{input('lead', '60')}</Row>
        <Row label={T('data.slotsAll', 'The booked ones too')} hint={T('data.slotsAllHint', 'free: false (a timetable); else only the free ones')}>
          <input type='checkbox' checked={!!untrack(s).all} onChange={(e: any) => patch({ all: e.target.checked || undefined })} />
        </Row>
        <Row label={T('data.slotsTaken', 'Booked in')} hint={T('data.slotsTakenHint2', 'A collection whose times may not overlap: its start and end, without those that do not count (only their times are read)')}>
          <select class='cms-input' onChange={(e: any) => patch({ taken: e.target.value ? { collection: e.target.value, ...(taken()?.filter ? { filter: taken()!.filter } : {}) } : undefined }, true)}>
            <option value='' selected={!untrack(taken)}>{T('data.none', '(none)')}</option>
            {ds.collections().filter((c) => c.def.noOverlap || c.name === untrack(taken)?.collection).map((c) => <option value={c.name} selected={untrack(taken)?.collection === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
          </select>
        </Row>
        {untrack(taken) ? (
          <Row label={T('data.slotsSame', 'The same resource')} hint={T('data.slotsSameHint', 'Its fields of the same (noOverlap): { staff: =params.staff }; other fields are not used')}>
            {() => {
              const c = taken()?.collection;
              const same = () => ds.collections().find((x) => x.name === c)?.def;
              return untrack(() => <FilterEditor value={() => taken()?.filter} onChange={(f) => patch({ taken: { ...taken()!, filter: f } })} fields={() => (same()?.fields || []).filter((f) => same()?.noOverlap?.same?.includes(f.name))} binds />);
            }}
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
            {s.from === 'collection' ? T('data.recordsOfACollection', 'Records of a collection') : s.from === 'aggregate' ? T('data.countsAndSums', 'Counts and sums of a collection') : s.from === 'static' ? T('data.fixedValues', 'Fixed values') : s.from === 'call' ? T('data.theAppSFunction', "The app's function (defineData)") : s.from === 'flow' ? T('data.aFlowSAnswer', "A flow's answer (its reading steps only)") : s.from === 'slots' ? T('data.slots', 'Times that may be booked') : s.from === 'history' ? T('data.history', 'The changes of a record') : (s as DataSource).from}
          </span>
          <span class='cms-grow'></span>
          <span class='cms-hint cms-code'>{`{ $bind: '${p.name}' }`}</span>
          <button class='cms-btn small' title={T('data.remove', 'Remove')} onClick={() => {
            const { [p.name]: _, ...rest } = data;
            data = rest;
            bump();
          }}>×</button>
        </div>
        {s.from === 'collection' ? (
          <CollectionEditor name={p.name} />
        ) : s.from === 'aggregate' ? (
          <AggregateEditor name={p.name} />
        ) : s.from === 'slots' ? (
          <SlotsEditor name={p.name} />
        ) : s.from === 'history' ? (
          <HistoryEditor name={p.name} />
        ) : s.from === 'static' ? (
          <Row label={T('data.value', 'Value')}>
            <button class='cms-btn' onClick={() => editText({
              title: `${p.name} (JSON)`, json: true, value: JSON.stringify((data[p.name] as any).value ?? null, null, 2),
              onSave: (t) => {
                set(p.name, { from: 'static', value: t.trim() ? JSON.parse(t) : null });
                setTimeout(show, 0);
              },
            })}>{T('data.edit', 'Edit…')}</button>
          </Row>
        ) : s.from === 'call' ? (
          <>
            <Row label={T('data.function', 'Function')}>
              <input class='cms-input cms-code' value={(s as any).name || ''} placeholder='news.latest' onInput={(e: any) => set(p.name, { ...(data[p.name] as any), name: e.target.value.trim() })} />
            </Row>
            <Row label={T('data.arguments', 'Arguments')}>
              <button class='cms-btn' onClick={() => editText({
                title: `${p.name}: ${T('data.arguments2', 'arguments')} (JSON)`, json: true, value: JSON.stringify((data[p.name] as any).args || {}, null, 2),
                onSave: (t) => {
                  set(p.name, { ...(data[p.name] as any), args: t.trim() ? JSON.parse(t) : undefined });
                  setTimeout(show, 0);
                },
              })}>{T('data.edit', 'Edit…')}</button>
            </Row>
            <Row label={T('data.n404WithoutIt', '404 without it')} hint={T('data.theFunctionGaveNothing', 'The function gave nothing (null): the page is "not found"')}>
              <input type='checkbox' checked={!!(s as any).notFound} onChange={(e: any) => set(p.name, { ...(data[p.name] as any), notFound: e.target.checked || undefined })} />
            </Row>
          </>
        ) : s.from === 'flow' ? (
          <>
            <Row label={T('data.flow', 'Flow')} hint={T('data.aFlowRunBy', 'A flow run by hand; visitors must be in its "who may run it"')}>
              <FlowSelect value={() => String((data[p.name] as any).flow || '')} onChange={(v) => set(p.name, { ...(data[p.name] as any), flow: v })} only={['manual']} />
            </Row>
            <Row label={T('data.input', 'Input')} hint={T('data.jsonValuesMayUse', 'JSON; values may use {{params.id}}')}>
              <button class='cms-btn' onClick={() => editText({
                title: `${p.name}: ${T('data.input2', 'input')} (JSON)`, json: true, value: JSON.stringify((data[p.name] as any).input || {}, null, 2),
                onSave: (t) => {
                  set(p.name, { ...(data[p.name] as any), input: t.trim() ? JSON.parse(t) : undefined });
                  setTimeout(show, 0);
                },
              })}>{T('data.edit', 'Edit…')}</button>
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
      title: T('data.theDataOfThe', 'The data of the page'),
      wide: true,
      body: () => (
        <div>
          <div class='cms-hint' style='padding:0 0 8px'>
            {T('data.theServerFetchesThem', 'The server fetches them before the page is shown. Blocks use them by name: a List takes { $bind: "name" }, inside it item.field.')}
          </div>
          {() => {
            shape();
            const names = Object.keys(untrack(() => data));
            return names.length ? names.map((name) => <SourceEditor name={name} />) : <div class='cms-hint'>{T('data.noDataYet', 'No data yet.')}</div>;
          }}
          <div class='cms-error'>{error}</div>
          <div class='cms-line' style='gap:6px;margin-top:6px'>
            <button class='cms-btn small' disabled={!ds.collections().length} title={ds.collections().length ? '' : T('data.makeACollectionFirst', 'Make a collection first')} onClick={() => add('collection')}>+ {T('data.recordsOfACollection', 'Records of a collection')}</button>
            <button class='cms-btn small' disabled={!ds.collections().length} onClick={() => add('aggregate')}>+ {T('data.countsAndSums2', 'Counts and sums')}</button>
            <button class='cms-btn small' onClick={() => add('slots')}>+ {T('data.slots2', 'Times to book')}</button>
            {ds.collections().some((c) => c.def.history) ? <button class='cms-btn small' onClick={() => add('history')}>+ {T('data.history', 'The changes of a record')}</button> : null}
            <button class='cms-btn small' onClick={() => add('static')}>+ {T('data.fixedValues', 'Fixed values')}</button>
            <button class='cms-btn small' onClick={() => add('call')}>+ {T('data.theAppSFunction2', "The app's function")}</button>
            <button class='cms-btn small' onClick={() => add('flow')}>+ {T('data.aFlow', 'A flow')}</button>
            <span class='cms-grow'></span>
            <button class='cms-btn small' onClick={() => editText({
              title: 'JSON', json: true, value: JSON.stringify(data, null, 2),
              onSave: (t) => {
                const v = t.trim() ? JSON.parse(t) : {};
                if (!isObject(v)) return T('data.anObjectIsNeeded', 'An object is needed');
                data = v as Sources;
                bump();
                setTimeout(show, 0);
              },
            })}>JSON…</button>
          </div>
        </div>
      ),
      ok: () => onSave(Object.keys(data).length ? data : undefined),
      okText: T('data.ok', 'OK'),
    });
  show();
};
