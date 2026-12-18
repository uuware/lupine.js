/** @jsxImportSource lupine.web */
// A filter of records as rows (a field, how, a value), all of them or any of them. A filter that rows can't show
// (nested) is edited as JSON. Values: $USER (the visitor), $NOW, $TODAY; with binds, =params.cat is { $bind: 'params.cat' }.

import { createSignal, untrack } from 'lupine.web';
import type { CollectionField, Filter } from '../shared/collections';
import { isBind, isObject } from '../shared/model';
import { Cond, filterOf, Op, rowsOf } from '../shared/filter-rows';
import { labelOf } from '../blocks/registry';
import { designerLang, T } from './ui';

export type FieldInfo = Pick<CollectionField, 'name' | 'type' | 'label' | 'options'>;

const OPS: [Op, string, string][] = [
  ['_eq', '等于', 'is'],
  ['_neq', '不等于', 'is not'],
  ['_lt', '小于', 'less than'],
  ['_lte', '不大于', 'at most'],
  ['_gt', '大于', 'more than'],
  ['_gte', '不小于', 'at least'],
  ['_contains', '包含', 'contains'],
  ['_starts', '开头是', 'starts with'],
  ['_ends', '结尾是', 'ends with'],
  ['_in', '是其中之一', 'is one of'],
  ['_null', '是空的', 'is empty'],
  ['_nnull', '不是空的', 'is not empty'],
];
/** the fields every record has */
export const SYSTEM_INFO: FieldInfo[] = [
  { name: 'id', type: 'int', label: { zh: 'ID', en: 'ID' } },
  { name: 'created_at', type: 'datetime', label: { zh: '创建时间', en: 'Created at' } },
  { name: 'updated_at', type: 'datetime', label: { zh: '修改时间', en: 'Changed at' } },
  { name: 'created_by', type: 'text', label: { zh: '创建者', en: 'Created by' } },
  { name: 'updated_by', type: 'text', label: { zh: '修改者', en: 'Changed by' } },
];

const numeric = (f: FieldInfo | undefined) => !!f && ['int', 'number', 'ref'].includes(f.type);
/** what is typed as a value of the field */
const valueOf = (text: string, f: FieldInfo | undefined, op: Op, binds: boolean): unknown => {
  const t = text.trim();
  if (binds && t.startsWith('=') && t.length > 1) return { $bind: t.slice(1).trim() };
  if (op === '_in') return t.split(',').map((x) => x.trim()).filter(Boolean).map((x) => (numeric(f) && x !== '' && !isNaN(Number(x)) ? Number(x) : x));
  if (numeric(f) && t !== '' && !isNaN(Number(t))) return Number(t);
  return t;
};
const textOf = (v: unknown) => (isBind(v) ? `=${v.$bind}` : Array.isArray(v) ? v.join(', ') : v === undefined || v === null ? '' : String(v));

export const FilterEditor = (p: { value: () => unknown; onChange: (f: Filter | undefined) => void; fields: () => FieldInfo[]; binds?: boolean }) => {
  const first = rowsOf(untrack(p.value));
  const [json, setJson] = createSignal(first === null);
  const [any, setAny] = createSignal(first?.any || false);
  let rows: Cond[] = first?.rows || [];
  const [shape, setShape] = createSignal(0);
  const bump = () => setShape((n) => n + 1);
  const [bad, setBad] = createSignal('');
  const emit = () => p.onChange(filterOf(any(), rows));
  const field = (name: string) => [...p.fields(), ...SYSTEM_INFO].find((f) => f.name === name);
  const setRow = (i: number, patch: Partial<Cond>, structural = false) => {
    rows = rows.map((r, j) => (j === i ? { ...r, ...patch } : r));
    emit();
    if (structural) bump();
  };
  const Row = (q: { i: number }) => {
    const r = rows[q.i];
    const f = field(r.field);
    const valueInput = () => {
      if (r.op === '_null' || r.op === '_nnull') return <span class='cms-grow'></span>;
      if (f?.type === 'bool' && r.op === '_eq')
        return (
          <select class='cms-input cms-grow' onChange={(e: any) => setRow(q.i, { value: e.target.value === 'true' })}>
            <option value='true' selected={r.value === true}>{T('是', 'yes')}</option>
            <option value='false' selected={r.value === false}>{T('否', 'no')}</option>
          </select>
        );
      if (f?.type === 'select' && f.options?.length && (r.op === '_eq' || r.op === '_neq') && !isBind(r.value))
        return (
          <select class='cms-input cms-grow' onChange={(e: any) => setRow(q.i, { value: e.target.value })}>
            {f.options.map((o) => <option value={o.value} selected={r.value === o.value}>{labelOf(o.label, designerLang()) || o.value}</option>)}
          </select>
        );
      return (
        <input
          class='cms-input cms-code cms-grow' value={textOf(r.value)}
          placeholder={r.op === '_in' ? 'a, b, c' : p.binds ? T('值；=params.id 取地址参数；$USER 当前用户', 'a value; =params.id from the address; $USER the visitor') : T('值；$USER 当前用户', 'a value; $USER the visitor')}
          onInput={(e: any) => setRow(q.i, { value: valueOf(e.target.value, field(rows[q.i].field), rows[q.i].op, !!p.binds) })}
        />
      );
    };
    return (
      <div class='cms-line' style='gap:4px;margin-bottom:4px'>
        <select class='cms-input' style='width:130px;flex:none' onChange={(e: any) => {
          const nf = field(e.target.value);
          setRow(q.i, { field: e.target.value, value: nf?.type === 'bool' ? true : nf?.type === 'select' ? nf.options?.[0]?.value ?? '' : rows[q.i].value }, true);
        }}>
          {[...p.fields(), ...SYSTEM_INFO].map((x) => <option value={x.name} selected={x.name === r.field}>{labelOf(x.label, designerLang()) || x.name}</option>)}
        </select>
        <select class='cms-input' style='width:110px;flex:none' onChange={(e: any) => setRow(q.i, { op: e.target.value as Op, value: e.target.value === '_null' || e.target.value === '_nnull' ? true : rows[q.i].value }, true)}>
          {OPS.map(([op, zh, en]) => <option value={op} selected={op === r.op}>{T(zh, en)}</option>)}
        </select>
        {valueInput()}
        <button class='cms-btn small' onClick={() => {
          rows = rows.filter((_, j) => j !== q.i);
          emit();
          bump();
        }}>×</button>
      </div>
    );
  };
  return (
    <div class='cms-filter'>
      {() =>
        json() ? (
          <>
            <input
              class='cms-input cms-code' value={untrack(p.value) ? JSON.stringify(untrack(p.value)) : ''} placeholder='{"price": {"_lt": 100}}'
              onInput={(e: any) => {
                const t = e.target.value.trim();
                if (!t) return (setBad(''), p.onChange(undefined));
                try {
                  const v = JSON.parse(t);
                  if (!isObject(v)) throw new Error('{ }');
                  setBad('');
                  p.onChange(v as Filter);
                } catch (x: any) {
                  setBad(String(x?.message || x));
                }
              }}
            />
            <div class='cms-line'>
              <div class='cms-error cms-grow'>{bad}</div>
              <button class='cms-btn small' onClick={() => {
                const back = rowsOf(p.value());
                if (!back) return setBad(T('这个条件太复杂，只能用 JSON', 'This filter is too complex for rows: JSON only'));
                rows = back.rows;
                setAny(back.any);
                setJson(false);
                bump();
              }}>{T('按行编辑', 'As rows')}</button>
            </div>
          </>
        ) : (
          <>
            {() => {
              shape();
              const list = untrack(() => rows);
              if (!list.length) return <div class='cms-hint'>{T('所有记录', 'All records')}</div>;
              return (
                <>
                  {list.length > 1 ? (
                    <div class='cms-seg' style='margin-bottom:4px'>
                      <button class={() => (any() ? '' : 'on')} onClick={() => (setAny(false), emit())}>{T('全部满足', 'All of these')}</button>
                      <button class={() => (any() ? 'on' : '')} onClick={() => (setAny(true), emit())}>{T('任一满足', 'Any of these')}</button>
                    </div>
                  ) : null}
                  {list.map((_, i) => <Row i={i} />)}
                </>
              );
            }}
            <div class='cms-line' style='gap:6px'>
              <button class='cms-btn small' onClick={() => {
                const f = p.fields()[0] || SYSTEM_INFO[0];
                rows = [...rows, { field: f.name, op: '_eq', value: f.type === 'bool' ? true : f.type === 'select' ? f.options?.[0]?.value ?? '' : '' }];
                emit();
                bump();
              }}>+ {T('条件', 'Condition')}</button>
              <button class='cms-btn small' onClick={() => setJson(true)}>JSON</button>
            </div>
          </>
        )
      }
    </div>
  );
};
