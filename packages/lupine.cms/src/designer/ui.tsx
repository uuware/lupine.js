/** @jsxImportSource lupine.web */
// Small parts of the designer's panels: a window over the page (modal), tabs, labelled rows, inputs.

import { createSignal, CssProps, VNode } from 'lupine.web';
import { addThemes, MessageBox, setThemePref, themePref, themes } from 'lupine.native.components';
import { addLnTexts, lang as lnLang, lnJa, lnZhHans, setLang as setLnLang, untrack } from 'lupine.core';
import { addCmsTexts, cmsText } from '../shared/i18n';
import { zhDesigner } from '../i18n/zh-designer';

addCmsTexts('zh', zhDesigner);

/** a text of the designer in its language: T('pages.deleteName', 'Delete {name}?', { name }); the English when the language
 *  has no text for the key */
export const T = (key: string, english: string, params?: { [name: string]: unknown }) => cmsText(key, english, designerLang(), params);
const [uiLang, setUiLang] = createSignal<string>((typeof navigator !== 'undefined' && navigator.language?.toLowerCase()) || 'en');
/** the language of the designer itself (not of the page): 'en', 'zh', or one added with addCmsTexts */
export const designerLang = uiLang;
// the controls of lupine.native.components in the designer (OK, Cancel, 20 / page …) speak its language too; not kept
// as the language of the site
let lnAdded = false;
const followDesigner = (code: string) => {
  if (typeof document === 'undefined') return;
  if (!lnAdded) {
    lnAdded = true;
    addLnTexts({ zh: lnZhHans, 'zh-Hans': lnZhHans, ja: lnJa });
  }
  if (lnLang() !== code) setLnLang(code, { keep: false });
};
followDesigner(uiLang());
// and its colors: the theme of the admin (lupine.web, data-theme), not the system's light or dark. A theme of the admin
// that the components don't have is light or dark, as its --color-scheme says. Not saved (only shown)
const followTheme = () => {
  const name = document.documentElement.getAttribute('data-theme');
  if (!name) return;
  if (!themes[name]) {
    const dark = getComputedStyle(document.documentElement).getPropertyValue('--color-scheme').trim() === 'dark';
    addThemes({ [name]: dark ? themes.dark : themes.light });
  }
  if (untrack(themePref) !== name) setThemePref(name, false);
};
if (typeof document !== 'undefined') {
  followTheme();
  addEventListener('updateTheme', followTheme);
}
export const setDesignerLang = (code: string) => {
  setUiLang(code);
  followDesigner(code);
};
/** is the designer in this language (zh for zh-cn too)? */
export const designerIn = (lang: string) => {
  const now = designerLang().toLowerCase();
  const l = lang.toLowerCase();
  return now === l || now.startsWith(`${l}-`);
};

// ---- a menu at a point (a right click)

export type MenuItem = { label: string; keys?: string; onClick: () => void; disabled?: boolean; danger?: boolean } | null;
const [menu, setMenu] = createSignal<{ x: number; y: number; items: MenuItem[] } | null>(null);
/** items: null is a line between groups */
export const openMenu = (x: number, y: number, items: MenuItem[]) => setMenu({ x, y, items });
export const closeMenu = () => setMenu(null);
export const MenuHost = () => (
  <>
    {() => {
      const m = menu();
      if (!m) return null;
      const h = m.items.reduce((s, it) => s + (it ? 28 : 9), 10);
      const x = Math.max(4, Math.min(m.x, window.innerWidth - 230));
      const y = Math.max(4, Math.min(m.y, window.innerHeight - h - 4));
      return (
        <div class='cms-menu-mask' onMouseDown={(e: any) => e.target === e.currentTarget && closeMenu()} onContextMenu={(e: any) => (e.preventDefault(), closeMenu())}>
          <div class='cms-menu' style={`left:${x}px;top:${y}px`}>
            {m.items.map((it) =>
              it ? (
                <button class={it.danger ? 'danger' : ''} disabled={it.disabled} onClick={() => (closeMenu(), it.onClick())}>
                  <span>{it.label}</span>
                  {it.keys ? <span class='keys'>{it.keys}</span> : null}
                </button>
              ) : (
                <hr />
              ),
            )}
          </div>
        </div>
      );
    }}
  </>
);

// ---- a window over the page

const [modal, setModal] = createSignal<VNode<any> | null>(null);
export const ModalHost = () => <>{() => modal()}</>;

export const closeModal = () => setModal(null);
/**
 * A window with a title, its content and buttons; ok: false keeps it open. Its first field gets the focus; enter: Enter in
 * a field (not in a text of lines) is OK.
 */
export const openModal = (o: { title: string; body: VNode<any> | (() => VNode<any>); ok?: () => boolean | void | Promise<boolean | void>; okText?: string | (() => string); wide?: boolean; enter?: boolean }) => {
  let busy = false;
  const ok = async () => {
    if (busy) return;
    busy = true;
    try {
      if (!o.ok || (await o.ok()) !== false) closeModal();
    } finally {
      busy = false;
    }
  };
  const keys = (e: any) => {
    if (e.key === 'Escape') closeModal();
    else if (o.enter && o.ok && e.key === 'Enter' && !e.isComposing && e.target?.tagName === 'INPUT') {
      e.preventDefault();
      void ok();
    }
  };
  // the first field, when the window has been drawn (not when one has the focus already)
  const focusFirst = (el: any) =>
    setTimeout(() => {
      if (!el || el.contains(document.activeElement)) return;
      el.querySelector('input:not([type=checkbox]):not([type=radio]):not([disabled]), textarea, select')?.focus();
    }, 40);
  setModal(
    <div class='cms-modal-mask' onClick={(e: any) => e.target === e.currentTarget && closeModal()}>
      <div class={`cms-modal${o.wide ? ' wide' : ''}`} onKeyDown={keys} ref={focusFirst}>
        <div class='cms-modal-title'>{o.title}</div>
        <div class='cms-modal-body'>{typeof o.body === 'function' ? o.body() : o.body}</div>
        <div class='cms-modal-buttons'>
          <button class='cms-btn' onClick={closeModal}>{T('ui.cancel', 'Cancel')}</button>
          {o.ok ? <button class='cms-btn primary' onClick={ok}>{o.okText || T('ui.ok', 'OK')}</button> : null}
        </div>
      </div>
    </div>,
  );
};

/** a text in a window (long texts, JSON) */
export const editText = (o: { title: string; value: string; json?: boolean; rows?: number; onSave: (v: string) => void | string }) => {
  let value = o.value;
  const [error, setError] = createSignal('');
  openModal({
    title: o.title,
    wide: true,
    body: (
      <div>
        <textarea class='cms-input cms-code' rows={o.rows || 18} onInput={(e: any) => (value = e.target.value)} ref={(el: any) => setTimeout(() => el?.focus(), 30)}>
          {o.value}
        </textarea>
        <div class='cms-error'>{error}</div>
      </div>
    ),
    ok: () => {
      if (o.json) {
        try {
          JSON.parse(value || 'null');
        } catch (e: any) {
          setError(String(e.message));
          return false;
        }
      }
      const bad = o.onSave(value);
      if (typeof bad === 'string' && bad) {
        setError(bad);
        return false;
      }
    },
  });
};

// ---- questions in the style of the admin (a sheet from the bottom), not the browser's confirm, alert and prompt

/** a question: true when it is confirmed. destructive: the button in red (delete, drop) */
export const askSure = (message: string, o: { title?: string; okText?: string; destructive?: boolean } = {}): Promise<boolean> =>
  MessageBox.confirm({ title: o.title, message, okText: o.okText || T('ui.ok', 'OK'), cancelText: T('ui.cancel', 'Cancel'), destructive: o.destructive });
/** a time of the server (ISO) as the designer shows it: 2026-12-15 19:26:03 */
export const timeText = (iso?: string) => {
  const t = iso ? new Date(iso) : null;
  if (!t || isNaN(t.getTime())) return iso || '?';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())}`;
};
/**
 * A save refused because someone saved after it was opened here (code conflict, with at and by of that save): asks
 * whether to overwrite it. true: save again over that save.
 */
export const askOverwrite = (r: { at?: string; by?: string }): Promise<boolean> =>
  askSure(T('ui.overwriteQ', 'It was saved at {at} by {by}, after you opened it here. Overwrite that with what is here?', { at: timeText(r.at), by: r.by || '?' }), {
    title: T('ui.savedMeanwhile', 'Saved by someone else'), okText: T('ui.overwrite', 'Overwrite'), destructive: true,
  });
/**
 * A save that asks before it overwrites a save in between: send(base) sends it (base: undefined the first time, then
 * what the conflict says is the latest: baseOf(answer)). The answer of the last try.
 */
export const saveChecked = async <A extends { status: string; code?: string; at?: string; by?: string },>(send: (base?: any) => Promise<A>, baseOf: (r: A) => unknown): Promise<A> => {
  const r = await send();
  if (r.status === 'ok' || r.code !== 'conflict' || (!r.at && !r.by)) return r;
  return (await askOverwrite(r)) ? send(baseOf(r)) : r;
};
/** something to read (what went wrong) */
export const tell = (message: string): Promise<void> => MessageBox.alert({ message, okText: T('ui.ok', 'OK') });

/**
 * The name of something new, in a window: it is checked while it is typed (check: '' when it is good, else what is wrong,
 * also for ''), Enter makes it. more: other parts of the window (a label, what it starts from); done: false keeps it open.
 */
export const askName = (o: {
  title: string;
  label: string;
  hint: string;
  placeholder?: string;
  check: (name: string) => string;
  more?: () => VNode<any>;
  okText?: string;
  done: (name: string) => boolean | void | Promise<boolean | void>;
}) => {
  const [name, setName] = createSignal('');
  const [shown, setShown] = createSignal(false);
  const problem = () => o.check(name());
  openModal({
    title: o.title,
    enter: true,
    body: () => (
      <div class='cms-ask-name'>
        <Row label={o.label} wide>
          <input
            class={() => `cms-input cms-code${shown() && problem() ? ' bad' : ''}`} placeholder={o.placeholder || ''} autocomplete='off' spellcheck={false}
            onInput={(e: any) => (setName(e.target.value.trim()), setShown(e.target.value.trim() !== ''))}
          />
          <div class={() => (shown() && problem() ? 'cms-error' : 'cms-hint')}>{() => (shown() && problem()) || o.hint}</div>
        </Row>
        {o.more ? o.more() : null}
      </div>
    ),
    ok: async () => {
      setShown(true);
      if (problem()) return false;
      return o.done(name());
    },
    okText: o.okText,
  });
};

// ---- tabs

/** tabs; class 'left': as wide as their texts, on the left (a list across the page) */
export const Tabs = (p: { tabs: { key: string; label: string | (() => string) }[]; active: () => string; onChange: (key: string) => void; class?: string }) => (
  <div class={p.class ? `cms-tabs ${p.class}` : 'cms-tabs'}>
    {p.tabs.map((t) => (
      <button class={() => `cms-tab${p.active() === t.key ? ' on' : ''}`} onClick={() => p.onChange(t.key)}>
        {t.label}
      </button>
    ))}
  </div>
);

// ---- rows of a panel

/** a label and its value; wide: the label above, the value across the whole panel (lists) */
export const Row = (p: { label: string; hint?: string; set?: () => boolean; onClear?: () => void; wide?: boolean; extra?: any; children?: any }) => (
  <div class={p.wide ? 'cms-row wide' : 'cms-row'}>
    <div class='cms-row-label' title={p.hint || ''}>
      <span class={() => (p.set?.() ? 'set' : '')}>{p.label}</span>
      {p.onClear ? <button class={() => `cms-clear${p.set?.() ? '' : ' off'}`} title={T('ui.clear', 'Clear')} onClick={p.onClear}>×</button> : null}
      {p.extra ?? null}
    </div>
    <div class='cms-row-value'>{p.children}</div>
  </div>
);

export const Group = (p: { title: string; open?: boolean; badge?: () => boolean; children?: any }) => {
  const [open, setOpen] = createSignal(p.open ?? false);
  return (
    <div class='cms-group'>
      <div class='cms-group-title' onClick={() => setOpen(!open())}>
        <span>{() => (open() ? '▾' : '▸')}</span> {p.title}
        <span class={() => (p.badge?.() ? 'cms-dot' : '')}></span>
      </div>
      <div style={() => (open() ? '' : 'display:none')}>{p.children}</div>
    </div>
  );
};

/** rows on a page of a long list (pages, collections, flows) */
/** the parts of the panels (also of the list of the pages in the admin) */
export const panelCss: CssProps = {
  font: '13px/1.4 system-ui, -apple-system, "PingFang SC", sans-serif',
  // the colors follow the theme of the admin (lupine.web: --primary-bg-color, --primary-color, --color-scheme), light
  // without one; the rest is mixed from them, so that the dark theme works too
  '--cms-bg': 'var(--primary-bg-color, #ffffff)',
  '--cms-text': 'var(--primary-color, #1f2328)',
  '--cms-blue': '#1677ff',
  // windows and menus over the page: white stays white, a dark page gets a lighter gray, so that they have an edge
  '--cms-raised': 'color-mix(in srgb, var(--cms-bg) 90%, #ffffff)',
  '--cms-line': 'color-mix(in srgb, var(--cms-text) 14%, var(--cms-bg))',
  '--cms-border': 'color-mix(in srgb, var(--cms-text) 24%, var(--cms-bg))',
  '--cms-label': 'color-mix(in srgb, var(--cms-text) 80%, var(--cms-bg))',
  '--cms-muted': 'color-mix(in srgb, var(--cms-text) 58%, var(--cms-bg))',
  '--cms-hover': 'color-mix(in srgb, var(--cms-text) 7%, var(--cms-bg))',
  '--cms-soft': 'color-mix(in srgb, var(--cms-text) 4%, var(--cms-bg))',
  '--cms-on': 'color-mix(in srgb, var(--cms-blue) 16%, var(--cms-bg))',
  '--cms-red': 'color-mix(in srgb, #e5383b 82%, var(--cms-text))',
  '--cms-green': 'color-mix(in srgb, #2e9d4b 80%, var(--cms-text))',
  '--cms-yellow': 'color-mix(in srgb, #d48806 80%, var(--cms-text))',
  '--cms-warn-bg': 'color-mix(in srgb, #faad14 14%, var(--cms-bg))',
  '--cms-warn-line': 'color-mix(in srgb, #faad14 45%, var(--cms-bg))',
  color: 'var(--cms-text)',
  colorScheme: 'var(--color-scheme, light)',
  '*': { boxSizing: 'border-box' },
  button: { font: 'inherit', cursor: 'pointer' },
  '.cms-top': { height: '48px', display: 'flex', alignItems: 'center', gap: '8px', padding: '0 10px', background: 'var(--cms-bg)', borderBottom: '1px solid var(--cms-line)', flexShrink: '0' },
  '.cms-top .title': { fontWeight: '600', maxWidth: '260px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  '.cms-top .sub': { color: 'var(--cms-muted)', fontSize: '12px' },
  '.cms-grow': { flex: '1' },
  '.cms-btn': { height: '30px', padding: '0 10px', border: '1px solid var(--cms-border)', borderRadius: '6px', background: 'var(--cms-bg)', color: 'inherit', display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' },
  '.cms-btn:hover': { background: 'var(--cms-hover)' },
  '.cms-btn.primary': { background: 'var(--cms-blue)', borderColor: 'var(--cms-blue)', color: '#fff' },
  '.cms-btn.on': { background: 'var(--cms-on)', borderColor: 'var(--cms-blue)', color: 'var(--cms-blue)' },
  '.cms-btn.danger': { borderColor: 'var(--cms-red)', color: 'var(--cms-red)', fontWeight: '600' },
  '.cms-btn.danger:hover:not(:disabled)': { background: 'var(--cms-red)', color: '#fff' },
  '.cms-danger': { marginTop: '28px', padding: '12px 16px', border: '1px solid var(--cms-red)', borderRadius: '8px' },
  '.cms-danger h3': { margin: '0 0 10px', color: 'var(--cms-red)' },
  '.cms-tbl-ok': { padding: '10px 12px', borderRadius: '6px', background: 'color-mix(in srgb, #1a7f37 12%, transparent)', color: 'color-mix(in srgb, #1a7f37 80%, var(--cms-text))' },
  '.cms-tbl-problems td': { verticalAlign: 'top' },
  '.cms-tbl-safe': { fontSize: '12px', color: 'color-mix(in srgb, #1a7f37 80%, var(--cms-text))' },
  '.cms-tbl-unsafe': { fontSize: '12px', color: 'var(--cms-red)', fontWeight: '600' },
  '.cms-tbl-sql': { display: 'flex', gap: '6px', alignItems: 'flex-start' },
  '.cms-tbl-sql pre': { margin: '0', flex: '1', whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: '11.5px', padding: '6px 8px', borderRadius: '4px', background: 'var(--cms-soft)', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
  '.cms-tbl-backups': { marginTop: '6px' },
  '.cms-renamed': { fontSize: '11px', color: 'var(--cms-blue)' },
  // the fields against the table: red where the table differs, gray for what the definition has no more
  // (shadows inside the cells: borders of collapsed tables give way to the row above)
  'tr.cms-field-bad > td': { background: 'color-mix(in srgb, var(--cms-red) 7%, transparent)', boxShadow: 'inset 0 1px 0 var(--cms-red), inset 0 -1px 0 var(--cms-red)' },
  'tr.cms-field-bad > td:first-child': { boxShadow: 'inset 2px 0 0 var(--cms-red), inset 0 1px 0 var(--cms-red), inset 0 -1px 0 var(--cms-red)' },
  'tr.cms-field-bad > td:last-child': { boxShadow: 'inset -1px 0 0 var(--cms-red), inset 0 1px 0 var(--cms-red), inset 0 -1px 0 var(--cms-red)' },
  '.cms-field-issue': { fontSize: '11px', color: 'var(--cms-red)' },
  'tr.cms-field-gone > td': { opacity: '0.55', background: 'var(--cms-soft)' },
  'tr.cms-field-gone .cms-code': { textDecoration: 'line-through' },
  'tr.cms-field-gone .cms-field-restore': { opacity: '1' },
  '.cms-pending': { display: 'flex', alignItems: 'center', gap: '8px', margin: '6px 12px 0', padding: '6px 10px', borderRadius: '6px', fontSize: '12.5px', background: 'color-mix(in srgb, #d97706 14%, transparent)', border: '1px solid color-mix(in srgb, #d97706 45%, transparent)' },
  '.cms-pending > span': { flex: '1' },
  '.cms-apply-list td': { verticalAlign: 'top' },
  '.cms-seg button.cms-tab-warn': { color: 'var(--cms-red)', fontWeight: '600' },
  '.cms-rebuild': { margin: '6px 0 12px', padding: '8px 10px', borderRadius: '6px', background: 'color-mix(in srgb, var(--cms-red) 6%, transparent)' },
  'tr.cms-apply-loses > td': { background: 'color-mix(in srgb, var(--cms-red) 7%, transparent)' },
  '.cms-btn:disabled': { opacity: '.4', cursor: 'default' },
  '.cms-btn.small': { height: '24px', padding: '0 6px', fontSize: '12px' },
  '.cms-seg': { display: 'inline-flex', border: '1px solid var(--cms-border)', borderRadius: '6px', overflow: 'hidden' },
  '.cms-seg button': { height: '28px', padding: '0 8px', border: '0', borderRight: '1px solid var(--cms-border)', background: 'var(--cms-bg)' },
  '.cms-seg button:last-child': { borderRight: '0' },
  '.cms-seg button.on': { background: 'var(--cms-on)', color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-state': { fontSize: '12px', color: 'var(--cms-muted)', minWidth: '64px', textAlign: 'right' },
  '.cms-state.error, .cms-state.conflict': { color: 'var(--cms-red)' },
  '.cms-main': { flex: '1', display: 'flex', minHeight: '0' },
  '.cms-left, .cms-right': { background: 'var(--cms-bg)', display: 'flex', flexDirection: 'column', minHeight: '0', flexShrink: '0' },
  '.cms-left': { width: '250px', borderRight: '1px solid var(--cms-line)' },
  '.cms-right': { width: '320px', borderLeft: '1px solid var(--cms-line)' },
  '.cms-scroll': { flex: '1', overflow: 'auto', minHeight: '0' },
  '.cms-tabs': { display: 'flex', borderBottom: '1px solid var(--cms-line)', flexShrink: '0' },
  '.cms-tab': { flex: '1', height: '36px', border: '0', background: 'transparent', borderBottom: '2px solid transparent', color: 'var(--cms-muted)' },
  '.cms-tab.on': { color: 'var(--cms-blue)', borderBottomColor: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-tabs.left': { padding: '0 10px', gap: '4px' },
  '.cms-tabs.left .cms-tab': { flex: '0 0 auto', padding: '0 14px', fontSize: '14px' },
  '.cms-stage': { flex: '1', overflow: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '16px', minWidth: '0' },
  '.cms-frame-box iframe': { border: '0', width: '100%', height: '100%', display: 'block' },
  '.cms-cat': { padding: '8px 10px 2px', fontSize: '11px', fontWeight: '600', color: 'var(--cms-muted)', textTransform: 'uppercase', letterSpacing: '.04em' },
  '.cms-blocks': { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '6px', padding: '6px 10px' },
  '.cms-block': { display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 8px', minWidth: '0', border: '1px solid var(--cms-line)', borderRadius: '6px', background: 'var(--cms-bg)', cursor: 'grab', userSelect: 'none', fontSize: '12px' },
  '.cms-block:hover': { borderColor: 'var(--cms-blue)', color: 'var(--cms-blue)' },
  '.cms-block svg, .cms-icon': { width: '16px', height: '16px', flexShrink: '0', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' },
  '.cms-layer': { display: 'flex', alignItems: 'center', gap: '4px', height: '26px', paddingRight: '6px', cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none' },
  '.cms-layer:hover, .cms-layer.hover': { background: 'var(--cms-hover)' },
  '.cms-layer.on': { background: 'var(--cms-on)', color: 'var(--cms-blue)' },
  '.cms-layer.drop-in': { outline: '2px solid var(--cms-blue)', outlineOffset: '-2px' },
  '.cms-layer.drop-before': { boxShadow: 'inset 0 2px 0 var(--cms-blue)' },
  '.cms-layer.drop-after': { boxShadow: 'inset 0 -2px 0 var(--cms-blue)' },
  '.cms-layer .tw': { width: '14px', textAlign: 'center', color: 'var(--cms-muted)', flexShrink: '0' },
  '.cms-layer .nm': { overflow: 'hidden', textOverflow: 'ellipsis', flexShrink: '0', maxWidth: '60%' },
  '.cms-layer .ty': { color: 'var(--cms-muted)', fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: '0' },
  '.cms-layer .off': { opacity: '.45' },
  '.cms-row': { display: 'flex', alignItems: 'flex-start', gap: '6px', padding: '4px 10px' },
  '.cms-row-label': { width: '96px', flexShrink: '0', paddingTop: '6px', color: 'var(--cms-label)', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '12px' },
  '.cms-row-label .set': { color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-row-value': { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '4px' },
  '.cms-row.wide': { flexDirection: 'column', alignItems: 'stretch', gap: '2px' },
  '.cms-expose': { marginLeft: 'auto', width: '20px', height: '20px', padding: '0', border: '1px solid transparent', borderRadius: '4px', background: 'none', color: 'var(--cms-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: '0' },
  '.cms-expose svg': { width: '13px', height: '13px' },
  '.cms-expose:hover': { color: 'var(--cms-blue)', borderColor: 'var(--cms-border)' },
  '.cms-expose.on': { color: '#fff', background: 'var(--cms-blue)' },
  '.cms-row.wide .cms-row-label': { width: 'auto', paddingTop: '2px' },
  '.cms-langs': { display: 'flex', gap: '3px', fontSize: '10px' },
  '.cms-langs b': { fontWeight: '500', padding: '0 4px', borderRadius: '3px', border: '1px solid transparent', color: 'var(--cms-muted)', background: 'var(--cms-hover)' },
  '.cms-langs b.has': { color: 'var(--cms-green)', background: 'color-mix(in srgb, #2e9d4b 18%, var(--cms-bg))' },
  '.cms-langs b.cur': { borderColor: 'var(--cms-blue)' },
  '.cms-clear': { border: '0', background: 'transparent', color: 'var(--cms-muted)', padding: '0 2px', fontSize: '14px', lineHeight: '1' },
  '.cms-clear.off': { visibility: 'hidden' },
  '.cms-input': { width: '100%', height: '28px', padding: '3px 6px', border: '1px solid var(--cms-border)', borderRadius: '5px', font: 'inherit', background: 'var(--cms-bg)', color: 'inherit' },
  'textarea.cms-input': { height: 'auto', resize: 'vertical', minHeight: '56px' },
  '.cms-input:focus': { outline: '0', borderColor: 'var(--cms-blue)', boxShadow: '0 0 0 2px #1677ff22' },
  '.cms-input.bad': { borderColor: 'var(--cms-red)' },
  '.cms-code': { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '12px' },
  '.cms-line': { display: 'flex', gap: '4px', alignItems: 'center' },
  '.cms-line > .cms-input': { flex: '1', minWidth: '0' },
  '.cms-fx': { height: '28px', width: '28px', border: '1px solid var(--cms-border)', borderRadius: '5px', background: 'var(--cms-bg)', fontSize: '11px', fontStyle: 'italic', color: 'var(--cms-muted)', flexShrink: '0' },
  '.cms-line > .cms-input.cms-names': { flex: 'none', width: '58px', padding: '3px 2px', color: 'var(--cms-muted)', fontSize: '12px' },
  '.cms-fx.on': { background: 'var(--cms-warn-bg)', borderColor: 'var(--cms-yellow)', color: 'var(--cms-yellow)' },
  '.cms-swatch': { width: '28px', height: '28px', borderRadius: '5px', border: '1px solid var(--cms-border)', flexShrink: '0', cursor: 'pointer', padding: '0' },
  '.cms-swatch.on': { outline: '2px solid var(--cms-blue)', outlineOffset: '1px' },
  '.cms-hint': { fontSize: '11px', color: 'var(--cms-muted)' },
  '.cms-error': { fontSize: '12px', color: 'var(--cms-red)' },
  '.cms-group': { borderBottom: '1px solid var(--cms-line)' },
  '.cms-group-title': { padding: '9px 10px', fontWeight: '600', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', userSelect: 'none' },
  '.cms-dot': { width: '6px', height: '6px', borderRadius: '3px', background: 'var(--cms-blue)', marginLeft: 'auto' },
  '.cms-bps': { display: 'flex', gap: '4px', padding: '8px 10px', borderBottom: '1px solid var(--cms-line)', alignItems: 'center', flexWrap: 'wrap' },
  '.cms-empty': { padding: '24px 16px', color: 'var(--cms-muted)', textAlign: 'center' },
  '.cms-stage > .cms-empty': { flex: '1', paddingTop: '80px' },
  '.cms-crumbs': { height: '28px', display: 'flex', alignItems: 'center', gap: '2px', padding: '0 10px', background: 'var(--cms-bg)', borderTop: '1px solid var(--cms-line)', fontSize: '12px', overflow: 'hidden', whiteSpace: 'nowrap', flexShrink: '0' },
  '.cms-crumbs a': { color: 'var(--cms-muted)', cursor: 'pointer', padding: '2px 4px', borderRadius: '4px' },
  '.cms-crumbs a:hover': { background: 'var(--cms-hover)', color: 'var(--cms-blue)' },
  '.cms-crumbs a.last': { color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-problems': { padding: '6px 10px', fontSize: '12px' },
  '.cms-problem': { padding: '3px 0', cursor: 'pointer' },
  '.cms-problem.error': { color: 'var(--cms-red)' },
  '.cms-problem.warning': { color: 'var(--cms-yellow)' },
  // a list on the left and the one chosen (data, flows); on a phone the list is on top
  '&.cms-split': { display: 'flex', minHeight: '480px', height: '100%' },
  '.cms-split-list': { width: '300px', borderRight: '1px solid var(--cms-line)', display: 'flex', flexDirection: 'column', flexShrink: '0' },
  '.cms-split-rows': { overflow: 'auto', flex: '1', padding: '0 10px 10px' },
  '.cms-split-main': { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column' },
  '.cms-split-bar': { padding: '8px 12px', gap: '8px', borderBottom: '1px solid var(--cms-line)', flexWrap: 'wrap' },
  '.cms-nest': { margin: '6px 0 4px 18px', paddingLeft: '10px', borderLeft: '2px solid var(--cms-line)' },
  '@media only screen and (max-width: 700px)': {
    '&.cms-split': { flexDirection: 'column', height: 'auto' },
    '.cms-split-list': { width: 'auto', maxHeight: '30vh', borderRight: '0', borderBottom: '1px solid var(--cms-line)' },
    '.cms-split-bar': { padding: '6px 8px' },
    '.cms-row': { padding: '4px 2px' },
    '.cms-row-label': { width: '72px' },
    '.cms-nest': { marginLeft: '4px', paddingLeft: '6px' },
    '.cms-step-head': { flexWrap: 'wrap' },
  },
  '.cms-media.over': { outline: '2px dashed var(--cms-blue)', outlineOffset: '4px', borderRadius: '6px' },
  '.cms-media-grid': { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(124px, 1fr))', gap: '10px', marginTop: '10px', maxHeight: '52vh', overflow: 'auto', padding: '2px' },
  '.cms-media-tile': { border: '1px solid var(--cms-line)', borderRadius: '8px', padding: '6px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '3px', minWidth: '0' },
  '.cms-media-tile:hover': { borderColor: 'color-mix(in srgb, var(--cms-blue) 45%, var(--cms-bg))' },
  '.cms-media-tile.on': { borderColor: 'var(--cms-blue)', boxShadow: '0 0 0 2px rgba(22,119,255,.25)' },
  '.cms-media-tile img': { width: '100%', aspectRatio: '4 / 3', objectFit: 'contain', background: 'var(--cms-hover)', borderRadius: '4px' },
  '.cms-media-tile .ph': { width: '100%', aspectRatio: '4 / 3', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--cms-hover)', borderRadius: '4px', color: 'var(--cms-muted)', fontSize: '18px' },
  '.cms-media-tile .nm': { fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  '.cms-media-tile .sz': { fontSize: '10px', color: 'var(--cms-muted)' },
  '.cms-tpls': { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(138px, 1fr))', gap: '8px', padding: '0 10px 8px' },
  '.cms-tpl': { border: '1px solid var(--cms-line)', borderRadius: '8px', padding: '6px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '4px' },
  '.cms-tpl:hover': { borderColor: 'color-mix(in srgb, var(--cms-blue) 45%, var(--cms-bg))' },
  '.cms-tpl.on': { borderColor: 'var(--cms-blue)', boxShadow: '0 0 0 2px rgba(22,119,255,.25)' },
  '.cms-tpl .lb': { fontSize: '11px', lineHeight: '14px', color: 'var(--cms-label)' },
  '.cms-sketch': { height: '64px', display: 'flex', flexDirection: 'column', gap: '2px', padding: '3px', background: 'var(--cms-soft)', borderRadius: '4px' },
  '.cms-sketch .r': { display: 'flex', gap: '2px', minHeight: '4px' },
  '.cms-sketch i': { borderRadius: '2px', border: '1px solid var(--cms-line)', display: 'block' },
  '.cms-viewing': { display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 12px', background: 'var(--cms-warn-bg)', borderBottom: '1px solid var(--cms-warn-line)', fontSize: '13px' },
  '.cms-main.viewing .cms-left': { pointerEvents: 'none' },
  '.cms-main.viewing .cms-left > :not(.cms-scroll), .cms-main.viewing .cms-left .cms-scroll > :not(.cms-layers)': { opacity: '0.45' },
  '.cms-main.viewing .cms-layers > .cms-hint.keys': { display: 'none' },
  '.cms-layer .chg': { marginLeft: 'auto', width: '16px', textAlign: 'center', fontWeight: '700', flexShrink: '0' },
  '.cms-layer .chg.removed': { color: 'var(--cms-red)' },
  '.cms-layer .chg.changed': { color: 'var(--cms-yellow)' },
  '.cms-layer .chg.moved': { color: 'var(--cms-blue)' },
  '.cms-main.viewing .cms-right': { pointerEvents: 'none', opacity: '0.45' },
  '.cms-menu-mask': { position: 'fixed', inset: '0', zIndex: '1100' },
  '.cms-menu': { position: 'fixed', width: '220px', padding: '5px 0', background: 'var(--cms-raised)', borderRadius: '8px', boxShadow: '0 8px 28px rgba(0,0,0,.22)', border: '1px solid var(--cms-border)', fontSize: '13px' },
  '.cms-menu button': { display: 'flex', width: '100%', height: '28px', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px', border: '0', background: 'none', cursor: 'pointer', color: 'var(--cms-text)', textAlign: 'left' },
  '.cms-menu button:hover:not(:disabled)': { background: 'var(--cms-on)' },
  '.cms-menu button:disabled': { color: 'var(--cms-muted)', opacity: '.6', cursor: 'default' },
  '.cms-menu button.danger': { color: 'var(--cms-red)' },
  '.cms-menu .keys': { color: 'var(--cms-muted)', fontSize: '11px' },
  '.cms-menu hr': { border: '0', borderTop: '1px solid var(--cms-line)', margin: '4px 0' },
  '.cms-modal-mask': { position: 'fixed', inset: '0', background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: '1000' },
  '.cms-modal': { background: 'var(--cms-raised)', border: '1px solid var(--cms-border)', borderRadius: '10px', width: '460px', maxWidth: '94vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column', boxShadow: '0 12px 40px rgba(0,0,0,.25)' },
  '.cms-modal.wide': { width: '820px' },
  '.cms-modal-title': { padding: '12px 16px', fontWeight: '600', fontSize: '15px', borderBottom: '1px solid var(--cms-line)' },
  '.cms-modal-body': { padding: '12px 16px', overflow: 'auto', flex: '1' },
  '.cms-modal-buttons': { display: 'flex', justifyContent: 'flex-end', gap: '8px', padding: '10px 16px', borderTop: '1px solid var(--cms-line)' },
  '.cms-icons': { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(40px, 1fr))', gap: '4px', maxHeight: '52vh', overflow: 'auto', marginTop: '8px' },
  '.cms-icons button': { height: '40px', border: '1px solid transparent', borderRadius: '6px', background: 'var(--cms-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  '.cms-icons button:hover, .cms-icons button.on': { borderColor: 'var(--cms-blue)', background: 'var(--cms-on)' },
  '.cms-icons svg': { width: '22px', height: '22px', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' },
  '.cms-tokens': { display: 'flex', flexWrap: 'wrap', gap: '4px' },
  '.cms-token': { height: '22px', padding: '0 6px 0 2px', border: '1px solid var(--cms-border)', borderRadius: '11px', background: 'var(--cms-bg)', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px' },
  '.cms-token i': { width: '16px', height: '16px', borderRadius: '8px', border: '1px solid #0002', display: 'inline-block' },
  '.cms-action': { border: '1px solid var(--cms-line)', borderRadius: '6px', margin: '6px 10px', padding: '6px 0' },
  '.cms-action-head': { display: 'flex', alignItems: 'center', gap: '6px', padding: '0 10px 4px', fontWeight: '600' },
  '.cms-table': { width: '100%', borderCollapse: 'collapse' },
  '.cms-table td, .cms-table th': { textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid var(--cms-line)', verticalAlign: 'middle' },
  '.cms-seg button.inh': { background: 'var(--cms-soft)', color: 'var(--cms-muted)' },
  '.cms-seg .cms-icon': { verticalAlign: 'middle' },
  '.cms-mini': { height: '24px', padding: '2px 4px', fontSize: '12px', textAlign: 'center' },
  '.cms-mini.set': { borderColor: 'var(--cms-blue)', color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-pairs': { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 8px', padding: '4px 10px' },
  '.cms-pairs label': { display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px', color: 'var(--cms-muted)', minWidth: '0' },
  '.cms-pairs label.set span': { color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-pairs .cms-mini': { textAlign: 'left' },
  '.cms-box-model': { padding: '6px 10px' },
  '.cms-box-model .m, .cms-box-model .p': { position: 'relative', display: 'grid', gridTemplateColumns: '48px 1fr 48px', gridTemplateRows: 'auto auto auto', gap: '4px', alignItems: 'center', justifyItems: 'center', padding: '14px 6px 6px', borderRadius: '6px' },
  '.cms-box-model .m': { background: 'color-mix(in srgb, #f0b45a 16%, var(--cms-bg))', border: '1px dashed #f0b45a' },
  '.cms-box-model .p': { background: 'color-mix(in srgb, #7cc47f 16%, var(--cms-bg))', border: '1px dashed #7cc47f', gridColumn: '2', gridRow: '2', width: '100%' },
  '.cms-box-model .c': { gridColumn: '2', gridRow: '2', width: '100%', minHeight: '22px', background: 'color-mix(in srgb, #1677ff 22%, var(--cms-bg))', borderRadius: '4px' },
  '.cms-box-model .t': { gridColumn: '1 / 4', gridRow: '1' },
  '.cms-box-model .b': { gridColumn: '1 / 4', gridRow: '3' },
  '.cms-box-model .l': { gridColumn: '1', gridRow: '2' },
  '.cms-box-model .r': { gridColumn: '3', gridRow: '2' },
  '.cms-box-model .cms-mini': { width: '44px' },
  '.cms-box-model .cap': { position: 'absolute', left: '6px', top: '1px', fontSize: '10px', color: 'var(--cms-yellow)', textTransform: 'uppercase' },
  '.cms-box-model .p > .cap': { color: 'var(--cms-green)' },
  '.cms-checks': { display: 'flex', flexDirection: 'column', gap: '2px', paddingTop: '4px' },
  '.cms-checks label': { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' },
  '.cms-panel-title': { padding: '10px 10px 6px', display: 'flex', alignItems: 'baseline', gap: '6px', fontSize: '14px' },
  '.cms-blocks.one': { gridTemplateColumns: 'minmax(0, 1fr)' },
  '.cms-tag': { display: 'inline-block', padding: '1px 8px', borderRadius: '10px', fontSize: '11px', whiteSpace: 'nowrap' },
  '.cms-tag.draft': { background: 'var(--cms-hover)', color: 'var(--cms-muted)' },
  '.cms-tag.changed': { background: 'color-mix(in srgb, #d4a72c 22%, var(--cms-bg))', color: 'var(--cms-yellow)' },
  '.cms-tag.live': { background: 'color-mix(in srgb, #2e9d4b 18%, var(--cms-bg))', color: 'var(--cms-green)' },
  '.cms-sched': { display: 'inline-flex', alignItems: 'center', height: '22px', padding: '0 8px', borderRadius: '11px', fontSize: '11px', whiteSpace: 'nowrap', background: 'var(--cms-warn-bg)', border: '1px solid var(--cms-warn-line)', color: 'var(--cms-yellow)', cursor: 'pointer' },
  '.cms-sched.old': { borderStyle: 'dashed', color: 'var(--cms-red)' },
  '.cms-sched + .cms-sched': { marginLeft: '4px' },
  '.cms-btn.cms-split': { padding: '0 6px', marginLeft: '-6px', borderTopLeftRadius: '0', borderBottomLeftRadius: '0', borderLeft: '1px solid rgba(255,255,255,.45)' },
  '.cms-btn.cms-main-btn': { borderTopRightRadius: '0', borderBottomRightRadius: '0' },
  // a white one: the line between is the right edge of the main button
  '.cms-btn.cms-split:not(.primary)': { borderLeft: '0' },
  '.cms-kind': { padding: '12px 0 6px', display: 'flex', gap: '8px', alignItems: 'baseline', fontSize: '14px' },
  '.cms-link': { color: 'var(--cms-blue)', cursor: 'pointer', fontWeight: '600' },
  '.cms-link:hover': { textDecoration: 'underline' },
  'a.cms-btn': { textDecoration: 'none' },
  '.cms-list': { display: 'flex', flexDirection: 'column', gap: '4px', width: '100%' },
  '.cms-list-row': { border: '1px solid var(--cms-line)', borderRadius: '6px', background: 'var(--cms-soft)' },
  '.cms-list-head': { display: 'flex', alignItems: 'center', gap: '4px', padding: '3px 4px 3px 6px', cursor: 'pointer', minWidth: '0' },
  '.cms-list-field': { padding: '2px 6px 6px', display: 'flex', flexDirection: 'column', gap: '2px' },
  // choices in a window (what a new flow starts from)
  '.cms-static-pages': { display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '260px', overflow: 'auto', padding: '2px 0' },
  '.cms-choices': { display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '2px' },
  '.cms-choice': { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', border: '1px solid var(--cms-line)', borderRadius: '6px', cursor: 'pointer' },
  '.cms-choice:hover': { borderColor: 'color-mix(in srgb, var(--cms-blue) 45%, var(--cms-bg))' },
  '.cms-choice.on': { borderColor: 'var(--cms-blue)', background: 'var(--cms-on)' },
  '.cms-choice input': { margin: '0', accentColor: 'var(--cms-blue)' },
  '.cms-ask-name .cms-row': { padding: '4px 0' },
  // a notice (members switched off …)
  '.cms-notice': { padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--cms-warn-line)', background: 'var(--cms-warn-bg)', lineHeight: '1.5' },
};

/** the designer: the whole window */
export const designerCss: CssProps = {
  position: 'fixed',
  inset: '0',
  display: 'flex',
  flexDirection: 'column',
  background: 'color-mix(in srgb, var(--cms-text) 6%, var(--cms-bg))',
  ...panelCss,
  '.cms-frame-wrap': { flexShrink: '0', position: 'relative' },
  '.cms-frame-box': { background: 'var(--cms-bg)', boxShadow: '0 1px 4px rgba(0,0,0,.12)', transformOrigin: '0 0', position: 'absolute', left: '0', top: '0' },
  '.cms-toast': { position: 'fixed', right: '340px', bottom: '40px', background: '#1f2328', color: '#fff', padding: '8px 14px', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,.25)', zIndex: '900', maxWidth: '420px' },
};

/** an icon (24 x 24 path data) as svg */
export const SvgIcon = (p: { path?: string | (() => string); class?: string }) => (
  <svg viewBox='0 0 24 24' class={p.class || 'cms-icon'}>
    <path d={p.path || ''}></path>
  </svg>
);
export const iconPathOf = (icon: unknown): string => {
  if (!icon) return '';
  if (typeof icon === 'string') return '';
  for (const k of Object.keys(icon as object)) return (icon as any)[k];
  return '';
};
