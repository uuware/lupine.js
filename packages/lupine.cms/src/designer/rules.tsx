/** @jsxImportSource lupine.web */
// The checks of a collection (its prop rules): what a record must be, whoever writes it. Each is a check as in a
// flow; a form shows its message under the field before it sends, and the server refuses it anyway.

import { createSignal, untrack } from 'lupine.web';
import { CheckRule, checkRules, CheckType, FORMATS, namesOf } from '../shared/checks';
import { labelOf } from '../blocks/registry';
import type { CollectionDef } from '../shared/collections';
import { check } from '../shared/expr';
import { isI18n, Value } from '../shared/model';
import { textIn } from '../shared/values';
import { designerLang, Row, T } from './ui';

const TYPES: [CheckType, string][] = [
  ['check.required', 'Must have a value'],
  ['check.rule', 'A condition'],
  ['check.length', 'Length of a text'],
  ['check.range', 'A number between'],
  ['check.same', 'The same as another field'],
  ['check.format', 'A format'],
  ['check.email', 'An email address'],
];
const exprOf = (v: unknown) => (v && typeof v === 'object' && typeof (v as any).$expr === 'string' ? (v as any).$expr : typeof v === 'string' ? v.replace(/^\s*\{\{([\s\S]*)\}\}\s*$/, '$1').trim() : '');
const exprValue = (src: string): Value | undefined => (src.trim() ? { $expr: src.trim() } : undefined);
/** the text in the designer's language; the texts in other languages stay */
const withMessage = (old: unknown, text: string): Value | undefined => {
  const l = designerLang();
  if (isI18n(old)) return { ...old, [l]: text };
  return text ? (typeof old === 'string' && old ? text : { [l]: text }) : undefined;
};

export const RulesRow = (p: { def: () => CollectionDef | null; change: (fn: (d: CollectionDef) => CollectionDef) => void }) => {
  const rules = () => p.def()?.rules || [];
  const fields = () => (p.def()?.fields || []).map((f) => f.name);
  // the rows are made again only when a rule comes, goes or becomes another kind (not while one is typed in)
  const [shape, setShape] = createSignal(0);
  const set = (fn: (l: CheckRule[]) => CheckRule[], again = false) => {
    p.change((d) => {
      const { rules: _, ...rest } = d;
      const next = fn([...(d.rules || [])]);
      return next.length ? { ...rest, rules: next } : rest;
    });
    if (again) setShape((n) => n + 1);
  };
  const One = (q: { i: number }) => {
    const now = () => rules()[q.i];
    const r = untrack(now)!;
    const patch = (more: Partial<CheckRule>, again = false) => set((l) => ((l[q.i] = { ...l[q.i], ...more }), l), again);
    const opt = (name: string, v: unknown) => {
      const opts: { [k: string]: any } = { ...(now()?.opts || {}) };
      if (v === undefined || v === '') delete opts[name];
      else opts[name] = v;
      patch({ opts });
    };
    const o = (r.opts || {}) as { [k: string]: any };
    const fieldSelect = (name: string, value: string, on: (v: string) => void) => (
      <select class='cms-input' title={name} onChange={(e: any) => on(e.target.value)}>
        <option value=''>{T('rules.field', '(field)')}</option>
        {untrack(fields).map((f) => <option value={f} selected={f === value}>{f}</option>)}
      </select>
    );
    const ExprBox = (e: { value: unknown; place: string; on: (v: Value | undefined) => void }) => {
      const [bad, setBad] = createSignal('');
      return (
        <div class='cms-grow'>
          <input class={() => `cms-input cms-code${bad() ? ' bad' : ''}`} placeholder={e.place} value={exprOf(e.value)} onInput={(ev: any) => {
            const src = ev.target.value;
            setBad(src.trim() ? check(src) || '' : '');
            e.on(exprValue(src));
          }} />
          <div class='cms-error'>{bad}</div>
        </div>
      );
    };
    const num = (name: string, place: string) => <input class='cms-input' type='number' placeholder={place} value={o[name] ?? ''} onInput={(e: any) => opt(name, e.target.value === '' ? undefined : Number(e.target.value))} />;
    // the field the error is shown under is the one that is checked
    const onField = (f: string) => {
      opt('field', f);
      if (r.type !== 'check.rule') opt('value', f ? `{{input.${f}}}` : undefined);
    };
    return (
      <div class='cms-rule' style='border:1px solid var(--cms-line);border-radius:6px;padding:6px 8px;display:flex;flex-direction:column;gap:6px'>
        <div class='cms-line' style='gap:6px'>
          <select class='cms-input' onChange={(e: any) => patch({ type: e.target.value, opts: {} }, true)}>
            {TYPES.map(([t, en]) => <option value={t} selected={t === r.type}>{T(`rules.type.${t.slice(6)}`, en)}</option>)}
          </select>
          {r.type === 'check.required' ? (
            <input class='cms-input cms-code cms-grow' placeholder={T('rules.fieldsPlace', 'fields: name, email')} value={namesOf(o.fields).join(', ')} onInput={(e: any) => opt('fields', namesOf(e.target.value))} />
          ) : fieldSelect(T('rules.under', 'The error is shown under it'), o.field || '', onField)}
          <button class='cms-btn small' title={T('rules.remove', 'Remove the check')} onClick={() => set((l) => l.filter((_, i) => i !== q.i), true)}>×</button>
        </div>
        {r.type === 'check.rule' ? <ExprBox value={o.cond} place='input.end >= input.start' on={(v) => opt('cond', v)} /> : null}
        {r.type === 'check.length' || r.type === 'check.range' ? <div class='cms-line' style='gap:6px'>{num('min', T('rules.atLeast', 'at least'))}{num('max', T('rules.atMost', 'at most'))}</div> : null}
        {r.type === 'check.same' ? fieldSelect(T('rules.other', 'The other field'), exprOf(o.other).replace(/^input\./, ''), (f) => opt('other', f ? `{{input.${f}}}` : undefined)) : null}
        {r.type === 'check.format' ? (
          <select class='cms-input' onChange={(e: any) => opt('format', e.target.value)}>
            <option value=''>{T('rules.format', '(format)')}</option>
            {Object.keys(FORMATS).map((f) => <option value={f} selected={f === o.format}>{f}</option>)}
          </select>
        ) : null}
        <div class='cms-line' style='gap:6px'>
          <span class='cms-hint'>{T('rules.onlyWhen', 'Only when')}</span>
          <ExprBox value={r.when} place='input.invoice' on={(v) => patch({ when: v })} />
        </div>
        <input class='cms-input' placeholder={labelOf(o.message, designerLang()) || T('rules.message', 'Message (empty: the usual one)')} value={textIn(o.message, designerLang())} onInput={(e: any) => opt('message', withMessage((now()?.opts as any)?.message, e.target.value))} />
      </div>
    );
  };
  const add = () =>
    set((l) => {
      let n = l.length + 1;
      while (l.some((x) => x.id === `rule${n}`)) n++;
      return [...l, { id: `rule${n}`, type: 'check.rule', opts: {} }];
    }, true);
  return (
    <Row label={T('rules.title', 'Checks')} hint={T('rules.hint', 'What a record must be, whoever writes it (a form, a flow, the API). input: the record as it will be. A form shows the message before it sends; the server refuses it anyway')}>
      <div style='display:flex;flex-direction:column;gap:8px'>
        {() => {
          shape();
          return untrack(rules).map((_, i) => <One i={i} />);
        }}
        {() => {
          const wrong = rules().length ? checkRules(rules(), new Set(fields())) : [];
          return wrong.length ? <div class='cms-error'>{wrong.map((x) => x.message).join(' · ')}</div> : null;
        }}
        <div><button class='cms-btn small' onClick={add}>{T('rules.add', '+ A check')}</button></div>
      </div>
    </Row>
  );
};
