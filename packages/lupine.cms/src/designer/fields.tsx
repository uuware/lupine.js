/** @jsxImportSource lupine.web */
// The editors of the fields of a block: a text in the language being edited (the default language as its hint), an
// expression instead (fx), numbers, choices, colors of the theme, pictures, icons, links, lists as JSON.

import { createMemo, createSignal } from 'lupine.web';
import * as iconSet from 'lupine.core/icons';
import type { FieldDef } from '../blocks/registry';
import { labelOf } from '../blocks/registry';
import { check } from '../shared/expr';
import { isBind, isExpr, isI18n, isObject, isTextRef, SiteInfo, Value } from '../shared/model';
import { textIn, withText } from '../shared/values';
import { localized } from '../shared/i18n';
import { CodeModuleEditor } from './code-modules';
import { ds, ensureGlobal, formCollectionAround, namesAround, openCollections, openFlows, openMenus } from './store';
import { Swatch, swatchesOf } from '../shared/swatches';
import { openMediaLibrary } from './media';
import { closeModal, designerLang, editText, iconPathOf, openModal, SvgIcon, T } from './ui';

export const THEME_COLORS = [
  'primary', 'onPrimary', 'primaryBg', 'bg', 'bgSecondary', 'bgElevated', 'text', 'textSecondary', 'textTertiary', 'border', 'separator', 'link',
  'header', 'headerText', 'tabBar', 'sidebar', 'sidebarText', 'success', 'successBg', 'info', 'infoBg', 'warning', 'warningBg', 'error', 'errorBg',
];
/** the colors of the light theme, to show what a $name looks like */
const LIGHT: { [name: string]: string } = {
  primary: '#1677ff', onPrimary: '#ffffff', primaryBg: '#e8f1ff', bg: '#ffffff', bgSecondary: '#f2f2f7', bgElevated: '#ffffff', text: '#1c1c1e', textSecondary: '#6b6b70',
  textTertiary: '#9a9aa0', border: '#d1d1d6', separator: '#e5e5ea', link: '#1677ff', header: '#ffffff', headerText: '#1c1c1e', tabBar: '#f9f9f9', sidebar: '#f7f7f9',
  sidebarText: '#1c1c1e', success: '#2e9d4b', successBg: '#e7f6ec', info: '#1677ff', infoBg: '#e8f1ff', warning: '#d48806', warningBg: '#fff7e6', error: '#e5383b', errorBg: '#fdecec',
};
/** what a color value looks like in the panel */
export const swatchOf = (v: unknown): string => {
  if (typeof v !== 'string' || !v) return 'transparent';
  if (v[0] !== '$') return v;
  const own = ds.site().colors?.[v.slice(1)];
  if (typeof own === 'string') return own;
  if (own && typeof own === 'object') return own.light || own.dark || 'transparent';
  return LIGHT[v.slice(1)] || 'transparent';
};

const isDyn = (v: unknown) => isBind(v) || isExpr(v);
/** a value as the text of its expression */
const exprText = (v: unknown) => (isExpr(v) ? v.$expr : isBind(v) ? v.$bind : '');

/** puts text in where the cursor of an input is, as if it was typed */
export const insertAt = (el: HTMLInputElement | HTMLTextAreaElement | undefined, text: string) => {
  if (!el) return;
  const a = el.selectionStart ?? el.value.length;
  const b = el.selectionEnd ?? a;
  el.value = el.value.slice(0, a) + text + el.value.slice(b);
  el.focus();
  el.setSelectionRange(a + text.length, a + text.length);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

/** the data a block may use (around the selected block): picked, it is put in where the cursor is. Nothing (only lang
 *  and path): not shown */
const NamePicker = (p: { onPick: (name: string) => void; braces?: boolean; extra?: () => string[] }) => (
  <>
    {() => {
      const own = p.extra?.() || [];
      const names = [...new Set([...own, ...namesAround(ds.selected()[0])])];
      if (p.braces && !own.length && names.length <= 2) return null;
      return (
        <select
          class='cms-input cms-names' title={T('fields.insertDataOfThe', 'Insert data (of the page, the address, the item of a list)')}
          onChange={(e: any) => {
            const v = e.target.value;
            e.target.value = '';
            if (v) p.onPick(p.braces ? `{{${v}}}` : v);
          }}
        >
          <option value=''>{p.braces ? '{{ }}' : T('fields.data', 'Data')}</option>
          {names.map((n) => <option value={n}>{n}</option>)}
        </select>
      );
    }}
  </>
);

/** the expression of a value that is a binding or an expression; checks it as it is typed */
const ExprInput = (p: { value: () => unknown; onChange: (v: Value | undefined) => void; placeholder?: string; names?: () => string[] }) => {
  const [bad, setBad] = createSignal('');
  let el: HTMLInputElement | undefined;
  return (
    <>
      <div class='cms-line'>
        <input
          class={() => `cms-input cms-code${bad() ? ' bad' : ''}`} placeholder={p.placeholder || 'price * qty'} value={() => exprText(p.value())}
          ref={(x: any) => (el = x)}
          onInput={(e: any) => {
            const src = e.target.value;
            setBad(src ? check(src) || '' : '');
            p.onChange(src ? { $expr: src } : undefined);
          }}
        />
        <NamePicker onPick={(n) => insertAt(el, n)} extra={p.names} />
      </div>
      <div class='cms-error'>{bad}</div>
    </>
  );
};

/** an editor of one field. value: the stored value; onChange: undefined clears it (the block's default) */
export const FieldEditor = (p: {
  field: FieldDef;
  value: () => Value | undefined;
  onChange: (v: Value | undefined) => void;
  focus?: boolean;
  /** names of the moment, put first in the choice of data (record: after a form was sent) */
  names?: () => string[];
}) => {
  const f = p.field;
  const bindable = f.bindable ?? ['text', 'longtext', 'markdown', 'number', 'image', 'link', 'switch', 'select', 'color'].includes(f.type);
  // (a memo: the editor is made again when fx is switched, not at each change of the value)
  const fx = createMemo(() => isDyn(p.value()));
  const toggleFx = () => {
    const v = p.value();
    if (isDyn(v)) p.onChange(undefined);
    else p.onChange({ $expr: typeof v === 'string' ? JSON.stringify(v) : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '' });
  };
  const fxButton = bindable ? (
    <button class={() => `cms-fx${fx() ? ' on' : ''}`} title={T('fields.anExpressionOrData', 'An expression or data (item.name)')} onClick={toggleFx}>fx</button>
  ) : null;
  const plain = () => {
    switch (f.type) {
      case 'text':
      case 'longtext':
      case 'markdown':
        return <TextField field={f} value={p.value} onChange={p.onChange} focus={p.focus} names={p.names} />;
      case 'number':
        return (
          <input
            class='cms-input' type='number' min={f.min as any} max={f.max as any} step={(f.step as any) ?? 'any'}
            placeholder={f.default === undefined ? '' : String(f.default)} value={() => (typeof p.value() === 'number' ? String(p.value()) : '')}
            onInput={(e: any) => p.onChange(e.target.value === '' ? undefined : Number(e.target.value))}
          />
        );
      case 'switch':
        return (
          <label class='cms-line'>
            <input type='checkbox' checked={() => (p.value() === undefined ? f.default === true : p.value() === true)} onChange={(e: any) => p.onChange(e.target.checked)} />
          </label>
        );
      case 'select':
        return (
          <select class='cms-input' onChange={(e: any) => {
            const o = f.options?.find((x) => String(x.value) === e.target.value);
            p.onChange(o ? o.value : undefined);
          }}>
            {(f.options || []).map((o) => (
              <option value={String(o.value)} selected={() => String(p.value() ?? f.default) === String(o.value)}>{labelOf(o.label, designerLang())}</option>
            ))}
          </select>
        );
      case 'color':
        return <ColorInput value={() => p.value() as string | undefined} onChange={(v) => p.onChange(v)} placeholder={f.default as string} />;
      case 'image':
        return (
          <>
            <div class='cms-line'>
              <input class='cms-input' placeholder='https://… /assets/…' value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} onInput={(e: any) => p.onChange(e.target.value || undefined)} />
              <button class='cms-btn' title={T('fields.chooseFromTheMedia', 'Choose from the media library, or upload')} onClick={() => openMediaLibrary({ only: 'image', pick: (url) => p.onChange(url) })}>{T('fields.choose', 'Choose…')}</button>
            </div>
            <img
              src={() => (typeof p.value() === 'string' ? (p.value() as string) : '')}
              style={() => `${typeof p.value() === 'string' && p.value() ? '' : 'display:none;'}max-width:100%;max-height:90px;border-radius:4px;object-fit:contain;background:var(--cms-hover)`}
            />
          </>
        );
      case 'icon':
        return (
          <div class='cms-line'>
            <button class='cms-btn' onClick={() => pickIcon(p.value(), (v) => p.onChange(v))}>
              <SvgIcon path={() => iconPathOf(p.value() ?? f.default)} /> {T('fields.choose', 'Choose…')}
            </button>
            <button class='cms-btn small' onClick={() => p.onChange(undefined)}>×</button>
          </div>
        );
      case 'plain':
        return <input class='cms-input' value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} placeholder={typeof f.default === 'string' ? f.default : ''} onInput={(e: any) => p.onChange(e.target.value || undefined)} />;
      case 'collection':
        return <CollectionSelect value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} onChange={(v) => p.onChange(v || undefined)} />;
      case 'flow':
        return <FlowSelect value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} onChange={(v) => p.onChange(v || undefined)} only={['form']} />;
      case 'menu':
        return <MenuSelect value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} onChange={(v) => p.onChange(v || undefined)} />;
      case 'card':
        return <CardSelect value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} onChange={(v) => p.onChange(v || undefined)} />;
      case 'swatch':
        return <SwatchSelect value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} onChange={(v) => p.onChange(v || undefined)} />;
      case 'codeModule':
        return <CodeModuleEditor value={p.value} onChange={p.onChange} />;
      case 'formField':
        return <FormFieldSelect value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} onChange={(v) => p.onChange(v || undefined)} />;
      case 'link':
        return <LinkInput value={() => (typeof p.value() === 'string' ? (p.value() as string) : '')} onChange={(v) => p.onChange(v || undefined)} names={p.names} />;
      case 'expr':
        return <ExprInput value={() => ({ $expr: typeof p.value() === 'string' ? p.value() : exprText(p.value()) })} onChange={(v) => p.onChange(v && isExpr(v) ? v.$expr : undefined)} />;
      case 'list':
        if (f.fields?.length) return <ListEditor field={f} value={() => (Array.isArray(p.value()) ? (p.value() as Value[]) : Array.isArray(f.default) ? localized(f.default as Value[], ds.site().langs) : [])} onChange={p.onChange} />;
        return (
          <button class='cms-btn' onClick={() => editText({
            title: labelOf(f.label, designerLang()), json: true, value: JSON.stringify(p.value() ?? f.default ?? null, null, 2),
            onSave: (s) => p.onChange(s.trim() ? JSON.parse(s) : undefined),
          })}>{T('fields.edit', 'Edit…')} {() => summary(p.value())}</button>
        );
      default:
        return (
          <button class='cms-btn' onClick={() => editText({
            title: labelOf(f.label, designerLang()), json: true, value: JSON.stringify(p.value() ?? f.default ?? null, null, 2),
            onSave: (s) => p.onChange(s.trim() ? JSON.parse(s) : undefined),
          })}>{T('fields.edit', 'Edit…')} {() => summary(p.value())}</button>
        );
    }
  };
  return (
    <div class='cms-line' style='align-items:flex-start'>
      <div style='flex:1;min-width:0;display:flex;flex-direction:column;gap:4px'>{() => (fx() ? <ExprInput value={p.value} onChange={p.onChange} names={p.names} /> : plain())}</div>
      {fxButton}
    </div>
  );
};

/** a flow of the site (and a way to its editor); forms: those that forms send to */
export const FlowSelect = (p: { value: () => string; onChange: (v: string) => void; only?: string[] }) => (
  <div class='cms-line'>
    <select class='cms-input cms-grow' onChange={(e: any) => p.onChange(e.target.value)}>
      <option value='' selected={() => !p.value()}>{T('fields.noFlow', '(no flow)')}</option>
      {() =>
        ds.flows()
          .filter((f) => !p.only || p.only.includes(f.trigger) || f.name === p.value())
          .map((f) => <option value={f.name} selected={() => p.value() === f.name}>{`${labelOf(f.label as any, designerLang()) || f.name} (${f.name})`}</option>)
      }
    </select>
    <button class='cms-btn small' title={T('fields.flows', 'Flows')} onClick={() => openFlows(p.value() || undefined)}>⋯</button>
  </div>
);

/** a collection of the site (and a way to its editor) */
const CollectionSelect = (p: { value: () => string; onChange: (v: string) => void }) => (
  <div class='cms-line'>
    <select class='cms-input cms-grow' onChange={(e: any) => p.onChange(e.target.value)}>
      <option value='' selected={() => !p.value()}>{T('fields.chooseACollection', '(choose a collection)')}</option>
      {() =>
        ds.collections().map((c) => (
          <option value={c.name} selected={() => p.value() === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>
        ))
      }
    </select>
    <button class='cms-btn small' title={T('fields.collections', 'Collections')} onClick={() => openCollections(p.value() || undefined)}>⋯</button>
  </div>
);

/** a menu of the site (none: the block's own items); ⋯ opens Site › Menus (in a new tab) */
const MenuSelect = (p: { value: () => string; onChange: (v: string) => void }) => (
  <div class='cms-line'>
    <select class='cms-input cms-grow' onChange={(e: any) => p.onChange(e.target.value)}>
      <option value='' selected={() => !p.value()}>{T('fields.ownItems', '(its own items)')}</option>
      {() =>
        ds
          .pages()
          .filter((x) => x.kind === 'menu' && !x.id.includes(':'))
          .map((m) => <option value={m.id} selected={() => p.value() === m.id}>{m.title && m.title !== m.id ? `${m.title} (${m.id})` : m.id}</option>)
      }
      {() => (p.value() && !ds.pages().some((x) => x.id === p.value()) ? <option value={p.value()} selected>{`${p.value()} ?`}</option> : null)}
    </select>
    <button class='cms-btn small' title={T('fields.menus', 'Menus')} onClick={() => openMenus(p.value() || undefined)}>⋯</button>
  </div>
);

/** a card of the site (a document of kind card); the canvas gets it at once */
export const CardSelect = (p: { value: () => string; onChange: (v: string) => void }) => (
  <select class='cms-input' onChange={(e: any) => {
    p.onChange(e.target.value);
    if (e.target.value) void ensureGlobal(e.target.value);
  }}>
    <option value='' selected={() => !p.value()}>{T('fields.noCard', '(none)')}</option>
    {() =>
      ds
        .pages()
        .filter((x) => x.kind === 'card' && !x.id.includes(':'))
        .map((c) => <option value={c.id} selected={() => p.value() === c.id}>{c.title && c.title !== c.id ? `${c.title} (${c.id})` : c.id}</option>)
    }
    {() => (p.value() && !ds.pages().some((x) => x.id === p.value()) ? <option value={p.value()} selected>{`${p.value()} ?`}</option> : null)}
  </select>
);

/** what a swatch looks like in the designer (a color of the theme: the designer's own color) */
export const swatchCss = (s: Swatch | undefined) => {
  const v = s?.light || '';
  if (!v) return 'transparent';
  if (v[0] === '$') return v === '$primary' ? 'var(--cms-blue)' : 'var(--cms-hover)';
  return v;
};

/** a swatch of the site: the built in ones and the site's, as chips; a second row: another swatch in dark mode
 *  ('sunset/night', as a music app's cards have a background for each theme) */
export const SwatchSelect = (p: { value: () => string; onChange: (v: string) => void; site?: () => SiteInfo | undefined }) => {
  const all = () => swatchesOf(p.site ? p.site() : ds.site());
  const light = () => p.value().split('/')[0] || '';
  const dark = () => p.value().split('/')[1] || '';
  const put = (l: string, d: string) => p.onChange(l ? (d && d !== l ? `${l}/${d}` : l) : '');
  const chips = (now: () => string, pick: (n: string) => void, none: string) => (
    <div style='display:flex;flex-wrap:wrap;gap:4px'>
      <button class={() => `cms-swatch${!now() ? ' on' : ''}`} title={none} style='background:transparent' onClick={() => pick('')}>×</button>
      {() =>
        Object.entries(all()).map(([name, sw]) => (
          <button
            class={() => `cms-swatch${now() === name ? ' on' : ''}`} title={`${labelOf(sw.label, designerLang()) || name} (${name})`}
            style={`background:${swatchCss(sw)}`} onClick={() => pick(name)}
          />
        ))
      }
    </div>
  );
  return (
    <div>
      {chips(light, (n) => put(n, dark()), T('fields.noSwatch', 'None'))}
      {() =>
        light() ? (
          <div style='margin-top:6px'>
            <div class='cms-hint'>{T('fields.swatchDark', 'In dark mode (× : the same)')}</div>
            {chips(dark, (n) => put(light(), n), T('fields.swatchSame', 'The same'))}
          </div>
        ) : null
      }
    </div>
  );
};

/** a field of the collection of the Form around the selected block */
const FormFieldSelect = (p: { value: () => string; onChange: (v: string) => void }) => {
  const fields = () => formCollectionAround(ds.selected()[0])?.fields || [];
  return (
    <>
      {() =>
        fields().length ? (
          <select class='cms-input' onChange={(e: any) => p.onChange(e.target.value)}>
            <option value='' selected={() => !p.value()}>{T('fields.chooseAField', '(choose a field)')}</option>
            {fields().map((f) => (
              <option value={f.name} selected={() => p.value() === f.name}>{`${labelOf(f.label, designerLang()) || f.name} (${f.name})`}</option>
            ))}
          </select>
        ) : (
          <>
            <input class='cms-input' value={p.value} onInput={(e: any) => p.onChange(e.target.value)} />
            <div class='cms-hint'>{T('fields.putItInA', 'Put it in a Form with a collection')}</div>
          </>
        )
      }
    </>
  );
};

/** a row of a list as a few words (its first text) */
const rowSummary = (row: unknown, lang: string): string => {
  if (!isObject(row)) return '';
  for (const v of Object.values(row)) {
    if (typeof v === 'string' && v) return v;
    if (isI18n(v)) return textIn(v, lang) || Object.values(v)[0] || '';
  }
  return '';
};

/** the rows of a list field, each with the fields of a row; opened one at a time */
const ListEditor = (p: { field: FieldDef; value: () => Value[]; onChange: (v: Value[] | undefined) => void }) => {
  const sub = p.field.fields || [];
  const count = createMemo(() => p.value().length);
  const [open, setOpen] = createSignal(-1);
  const setRow = (i: number, name: string, v: Value | undefined) => {
    const list = [...p.value()];
    const row: { [k: string]: Value } = { ...((isObject(list[i]) ? list[i] : {}) as object) } as any;
    if (v === undefined) delete row[name];
    else row[name] = v;
    list[i] = row;
    p.onChange(list);
  };
  const move = (i: number, d: number) => {
    const list = [...p.value()];
    const to = i + d;
    if (to < 0 || to >= list.length) return;
    [list[i], list[to]] = [list[to], list[i]];
    p.onChange(list);
    if (open() === i) setOpen(to);
  };
  const add = () => {
    const row: { [k: string]: Value } = {};
    for (const f of sub) if (f.default !== undefined && f.type !== 'list') row[f.name] = localized(f.default, ds.site().langs);
    p.onChange([...p.value(), row]);
    setOpen(p.value().length - 1);
  };
  return (
    <div class='cms-list'>
      {() =>
        Array.from({ length: count() }, (_, i) => (
          <div class='cms-list-row'>
            <div class='cms-list-head' onClick={() => setOpen(open() === i ? -1 : i)}>
              <span class='cms-hint'>{() => (open() === i ? '▾' : '▸')}</span>
              <span class='cms-grow' style='overflow:hidden;text-overflow:ellipsis;white-space:nowrap'>{() => rowSummary(p.value()[i], ds.lang()) || `#${i + 1}`}</span>
              <button class='cms-btn small' title={T('fields.up', 'Up')} onClick={(e: any) => (e.stopPropagation(), move(i, -1))}>↑</button>
              <button class='cms-btn small' title={T('fields.down', 'Down')} onClick={(e: any) => (e.stopPropagation(), move(i, 1))}>↓</button>
              <button class='cms-btn small' title={T('fields.remove', 'Remove')} onClick={(e: any) => {
                e.stopPropagation();
                setOpen(-1);
                p.onChange(p.value().filter((_, j) => j !== i));
              }}>×</button>
            </div>
            <div style={() => (open() === i ? '' : 'display:none')}>
              {sub.map((f) => (
                <div class='cms-list-field'>
                  <div class='cms-hint'>{labelOf(f.label, designerLang())}</div>
                  <FieldEditor field={f} value={() => (isObject(p.value()[i]) ? ((p.value()[i] as any)[f.name] as Value) : undefined)} onChange={(v) => setRow(i, f.name, v)} />
                </div>
              ))}
            </div>
          </div>
        ))
      }
      <button class='cms-btn small' onClick={add}>+ {T('fields.addOne', 'Add one')}</button>
    </div>
  );
};

const summary = (v: unknown) => (Array.isArray(v) ? `(${v.length})` : isObject(v) ? `(${Object.keys(v).length})` : '');

/** a text in the language being edited; the default language's text is the hint when this one is empty */
const TextField = (p: { field: FieldDef; value: () => Value | undefined; onChange: (v: Value | undefined) => void; focus?: boolean; names?: () => string[] }) => {
  const f = p.field;
  const def = () => ds.site().langs[0] || 'en';
  const shown = () => {
    const v = p.value();
    if (isTextRef(v)) return '';
    return textIn(v, ds.lang());
  };
  const hint = () => {
    const v = p.value() ?? f.default;
    if (isTextRef(v)) return `$t: ${v.$t}`;
    if (ds.lang() !== def() && isI18n(v)) return (v as any)[def()] || '';
    if (ds.lang() !== def() && typeof v === 'string') return v;
    return isI18n(f.default) ? (f.default as any)[ds.lang()] || '' : '';
  };
  const set = (text: string) => {
    const v = p.value();
    p.onChange(withText(isTextRef(v) ? undefined : v, ds.lang(), text, def()));
  };
  let input: HTMLInputElement | HTMLTextAreaElement | undefined;
  const focus = (el: any) => ((input = el), p.focus && setTimeout(() => (el?.focus(), el?.select?.()), 60));
  const picker = <NamePicker braces onPick={(n) => insertAt(input, n)} extra={p.names} />;
  // the languages of the site: those with a text of their own are green, the one being edited has a frame
  const langBadge = () =>
    ds.site().langs.length > 1 ? (
      <span class='cms-langs' title={T('fields.greenHasAText', 'Green: has a text in this language; framed: the language being edited')}>
        {ds.site().langs.map((l) => {
          const has = () => {
            const v = p.value();
            return isI18n(v) ? !!(v as any)[l] : typeof v === 'string' && !!v && l === def();
          };
          return <b class={() => `${has() ? 'has' : ''}${l === ds.lang() ? ' cur' : ''}`}>{l}</b>;
        })}
      </span>
    ) : null;
  if (f.type === 'text')
    return (
      <>
        <div class='cms-line'>
          <input class='cms-input' value={shown} placeholder={hint} onInput={(e: any) => set(e.target.value)} ref={focus} />
          {picker}
        </div>
        {langBadge()}
      </>
    );
  return (
    <>
      <textarea class={`cms-input${f.type === 'markdown' ? ' cms-code' : ''}`} rows={f.type === 'markdown' ? 6 : 3} value={shown} placeholder={hint} onInput={(e: any) => set(e.target.value)} ref={focus}></textarea>
      <div class='cms-line'>
        {langBadge()}
        <span class='cms-grow'></span>
        {picker}
        <button class='cms-btn small' onClick={() => editText({ title: `${labelOf(f.label, designerLang())} (${ds.lang()})`, value: shown(), onSave: (s) => set(s) })}>⤢</button>
      </div>
    </>
  );
};

/** a color: #hex, or one of the theme or the site ($primary, $brand) */
export const ColorInput = (p: { value: () => string | undefined; onChange: (v: string | undefined) => void; placeholder?: string | (() => string | undefined) }) => {
  const ph = () => (typeof p.placeholder === 'function' ? p.placeholder() : p.placeholder);
  const choose = () => {
    const own = Object.keys(ds.site().colors || {});
    openModal({
      title: T('fields.color', 'Color'),
      body: (
        <div style='display:flex;flex-direction:column;gap:10px'>
          <div class='cms-hint'>{T('fields.colorsOfTheTheme', 'Colors of the theme follow light and dark.')}</div>
          <div class='cms-tokens'>
            {[...own, ...THEME_COLORS].map((name) => (
              <button class='cms-token' onClick={() => (p.onChange(`$${name}`), closeModal())}>
                <i style={`background:${swatchOf(`$${name}`)}`}></i>${name}
              </button>
            ))}
          </div>
          <div class='cms-line'>
            <input type='color' value={() => (/^#[0-9a-f]{6}$/i.test(p.value() || '') ? p.value() : '#000000')} onChange={(e: any) => (p.onChange(e.target.value), closeModal())} />
            <span class='cms-hint'>{T('fields.orAColorOf', 'or a color of your own')}</span>
          </div>
        </div>
      ),
    });
  };
  return (
    <div class='cms-line'>
      <span class='cms-swatch' style={() => `background:${swatchOf(p.value() || ph())}`} onClick={choose}></span>
      <input class='cms-input' value={() => p.value() || ''} placeholder={() => ph() || '#fff  $primary'} onInput={(e: any) => p.onChange(e.target.value || undefined)} />
    </div>
  );
};

/** a path of the site, with the paths of the pages to choose from */
export const LinkInput = (p: { value: () => string; onChange: (v: string) => void; names?: () => string[] }) => {
  const id = `cms-paths-${Math.random().toString(36).slice(2, 7)}`;
  let el: HTMLInputElement | undefined;
  return (
    <>
      <div class='cms-line'>
        <input class='cms-input' list={id} value={p.value} placeholder='/about  https://…' ref={(x: any) => (el = x)} onInput={(e: any) => p.onChange(e.target.value)} />
        <NamePicker braces onPick={(n) => insertAt(el, n)} extra={p.names} />
      </div>
      <datalist id={id}>{() => knownPaths().map((path) => <option value={path}></option>)}</datalist>
    </>
  );
};
const [knownPaths, setKnownPaths] = createSignal<string[]>([]);
export { setKnownPaths };

// ---- the icons of lupine.core

const allIcons = (): [string, string][] => {
  const out: [string, string][] = [];
  for (const key of Object.keys(iconSet)) {
    const v = (iconSet as any)[key];
    if (v && typeof v === 'object') for (const name of Object.keys(v)) if (typeof v[name] === 'string') out.push([name, v[name]]);
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]));
};
let iconCache: [string, string][] | null = null;

export const pickIcon = (now: unknown, onChange: (v: Value | undefined) => void) => {
  const list = (iconCache ??= allIcons());
  const [q, setQ] = createSignal('');
  const current = iconPathOf(now);
  openModal({
    title: T('fields.icon', 'Icon'),
    wide: true,
    body: (
      <div>
        <input class='cms-input' placeholder={T('fields.searchHomeArrowUser', 'Search: home, arrow, user …')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} ref={(el: any) => setTimeout(() => el?.focus(), 30)} />
        <div class='cms-icons'>
          {() =>
            list
              .filter(([name]) => !q() || name.includes(q()))
              .slice(0, 400)
              .map(([name, path]) => (
                <button title={name} class={path === current ? 'on' : ''} onClick={() => (onChange({ [name]: path }), closeModal())}>
                  <SvgIcon path={path} />
                </button>
              ))
          }
        </div>
      </div>
    ),
  });
};
