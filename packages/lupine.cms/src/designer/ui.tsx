/** @jsxImportSource lupine.web */
// Small parts of the designer's panels: a window over the page (modal), tabs, labelled rows, inputs.

import { createSignal, CssProps, VNode } from 'lupine.web';
import { addCmsTexts, cmsText } from '../shared/i18n';
import { zhDesigner } from '../i18n/zh-designer';

addCmsTexts('zh', zhDesigner);

/** a text of the designer in its language: T('pages.deleteName', 'Delete {name}?', { name }); the English when the language
 *  has no text for the key */
export const T = (key: string, english: string, params?: { [name: string]: unknown }) => cmsText(key, english, designerLang(), params);
const [uiLang, setUiLang] = createSignal<string>((typeof navigator !== 'undefined' && navigator.language?.toLowerCase()) || 'en');
/** the language of the designer itself (not of the page): 'en', 'zh', or one added with addCmsTexts */
export const designerLang = uiLang;
export const setDesignerLang = setUiLang;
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
/** a window with a title, its content and buttons; ok: false keeps it open */
export const openModal = (o: { title: string; body: VNode<any> | (() => VNode<any>); ok?: () => boolean | void | Promise<boolean | void>; okText?: string | (() => string); wide?: boolean }) => {
  const ok = async () => {
    if (!o.ok || (await o.ok()) !== false) closeModal();
  };
  setModal(
    <div class='cms-modal-mask' onClick={(e: any) => e.target === e.currentTarget && closeModal()}>
      <div class={`cms-modal${o.wide ? ' wide' : ''}`} onKeyDown={(e: any) => e.key === 'Escape' && closeModal()}>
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

// ---- tabs

export const Tabs = (p: { tabs: { key: string; label: string | (() => string) }[]; active: () => string; onChange: (key: string) => void }) => (
  <div class='cms-tabs'>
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

/** the parts of the panels (also of the list of the pages in the admin) */
export const panelCss: CssProps = {
  font: '13px/1.4 system-ui, -apple-system, "PingFang SC", sans-serif',
  color: '#1f2328',
  '--cms-blue': '#1677ff',
  '--cms-line': '#e1e4e8',
  '--cms-muted': '#6b7280',
  '*': { boxSizing: 'border-box' },
  button: { font: 'inherit', cursor: 'pointer' },
  '.cms-top': { height: '48px', display: 'flex', alignItems: 'center', gap: '8px', padding: '0 10px', background: '#fff', borderBottom: '1px solid var(--cms-line)', flexShrink: '0' },
  '.cms-top .title': { fontWeight: '600', maxWidth: '260px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  '.cms-top .sub': { color: 'var(--cms-muted)', fontSize: '12px' },
  '.cms-grow': { flex: '1' },
  '.cms-btn': { height: '30px', padding: '0 10px', border: '1px solid #d0d7de', borderRadius: '6px', background: '#fff', color: 'inherit', display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' },
  '.cms-btn:hover': { background: '#f3f4f6' },
  '.cms-btn.primary': { background: 'var(--cms-blue)', borderColor: 'var(--cms-blue)', color: '#fff' },
  '.cms-btn.on': { background: '#e8f1ff', borderColor: 'var(--cms-blue)', color: 'var(--cms-blue)' },
  '.cms-btn:disabled': { opacity: '.4', cursor: 'default' },
  '.cms-btn.small': { height: '24px', padding: '0 6px', fontSize: '12px' },
  '.cms-seg': { display: 'inline-flex', border: '1px solid #d0d7de', borderRadius: '6px', overflow: 'hidden' },
  '.cms-seg button': { height: '28px', padding: '0 8px', border: '0', borderRight: '1px solid #d0d7de', background: '#fff' },
  '.cms-seg button:last-child': { borderRight: '0' },
  '.cms-seg button.on': { background: '#e8f1ff', color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-state': { fontSize: '12px', color: 'var(--cms-muted)', minWidth: '64px', textAlign: 'right' },
  '.cms-state.error, .cms-state.conflict': { color: '#d1242f' },
  '.cms-main': { flex: '1', display: 'flex', minHeight: '0' },
  '.cms-left, .cms-right': { background: '#fff', display: 'flex', flexDirection: 'column', minHeight: '0', flexShrink: '0' },
  '.cms-left': { width: '250px', borderRight: '1px solid var(--cms-line)' },
  '.cms-right': { width: '320px', borderLeft: '1px solid var(--cms-line)' },
  '.cms-scroll': { flex: '1', overflow: 'auto', minHeight: '0' },
  '.cms-tabs': { display: 'flex', borderBottom: '1px solid var(--cms-line)', flexShrink: '0' },
  '.cms-tab': { flex: '1', height: '36px', border: '0', background: 'transparent', borderBottom: '2px solid transparent', color: 'var(--cms-muted)' },
  '.cms-tab.on': { color: 'var(--cms-blue)', borderBottomColor: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-stage': { flex: '1', overflow: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '16px', minWidth: '0' },
  '.cms-frame-box iframe': { border: '0', width: '100%', height: '100%', display: 'block' },
  '.cms-cat': { padding: '8px 10px 2px', fontSize: '11px', fontWeight: '600', color: 'var(--cms-muted)', textTransform: 'uppercase', letterSpacing: '.04em' },
  '.cms-blocks': { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '6px', padding: '6px 10px' },
  '.cms-block': { display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 8px', minWidth: '0', border: '1px solid var(--cms-line)', borderRadius: '6px', background: '#fff', cursor: 'grab', userSelect: 'none', fontSize: '12px' },
  '.cms-block:hover': { borderColor: 'var(--cms-blue)', color: 'var(--cms-blue)' },
  '.cms-block svg, .cms-icon': { width: '16px', height: '16px', flexShrink: '0', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' },
  '.cms-layer': { display: 'flex', alignItems: 'center', gap: '4px', height: '26px', paddingRight: '6px', cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none' },
  '.cms-layer:hover, .cms-layer.hover': { background: '#f3f4f6' },
  '.cms-layer.on': { background: '#e8f1ff', color: 'var(--cms-blue)' },
  '.cms-layer.drop-in': { outline: '2px solid var(--cms-blue)', outlineOffset: '-2px' },
  '.cms-layer.drop-before': { boxShadow: 'inset 0 2px 0 var(--cms-blue)' },
  '.cms-layer.drop-after': { boxShadow: 'inset 0 -2px 0 var(--cms-blue)' },
  '.cms-layer .tw': { width: '14px', textAlign: 'center', color: 'var(--cms-muted)', flexShrink: '0' },
  '.cms-layer .nm': { overflow: 'hidden', textOverflow: 'ellipsis', flexShrink: '0', maxWidth: '60%' },
  '.cms-layer .ty': { color: 'var(--cms-muted)', fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: '0' },
  '.cms-layer .off': { opacity: '.45' },
  '.cms-row': { display: 'flex', alignItems: 'flex-start', gap: '6px', padding: '4px 10px' },
  '.cms-row-label': { width: '96px', flexShrink: '0', paddingTop: '6px', color: '#444', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '12px' },
  '.cms-row-label .set': { color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-row-value': { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '4px' },
  '.cms-row.wide': { flexDirection: 'column', alignItems: 'stretch', gap: '2px' },
  '.cms-expose': { marginLeft: 'auto', width: '20px', height: '20px', padding: '0', border: '1px solid transparent', borderRadius: '4px', background: 'none', color: '#b0b7c0', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: '0' },
  '.cms-expose svg': { width: '13px', height: '13px' },
  '.cms-expose:hover': { color: 'var(--cms-blue)', borderColor: '#d0d7de' },
  '.cms-expose.on': { color: '#fff', background: 'var(--cms-blue)' },
  '.cms-row.wide .cms-row-label': { width: 'auto', paddingTop: '2px' },
  '.cms-langs': { display: 'flex', gap: '3px', fontSize: '10px' },
  '.cms-langs b': { fontWeight: '500', padding: '0 4px', borderRadius: '3px', border: '1px solid transparent', color: 'var(--cms-muted)', background: '#f2f2f4' },
  '.cms-langs b.has': { color: '#166534', background: '#dcfce7' },
  '.cms-langs b.cur': { borderColor: 'var(--cms-blue)' },
  '.cms-clear': { border: '0', background: 'transparent', color: '#999', padding: '0 2px', fontSize: '14px', lineHeight: '1' },
  '.cms-clear.off': { visibility: 'hidden' },
  '.cms-input': { width: '100%', height: '28px', padding: '3px 6px', border: '1px solid #d0d7de', borderRadius: '5px', font: 'inherit', background: '#fff', color: 'inherit' },
  'textarea.cms-input': { height: 'auto', resize: 'vertical', minHeight: '56px' },
  '.cms-input:focus': { outline: '0', borderColor: 'var(--cms-blue)', boxShadow: '0 0 0 2px #1677ff22' },
  '.cms-input.bad': { borderColor: '#d1242f' },
  '.cms-code': { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '12px' },
  '.cms-line': { display: 'flex', gap: '4px', alignItems: 'center' },
  '.cms-line > .cms-input': { flex: '1', minWidth: '0' },
  '.cms-fx': { height: '28px', width: '28px', border: '1px solid #d0d7de', borderRadius: '5px', background: '#fff', fontSize: '11px', fontStyle: 'italic', color: 'var(--cms-muted)', flexShrink: '0' },
  '.cms-line > .cms-input.cms-names': { flex: 'none', width: '58px', padding: '3px 2px', color: 'var(--cms-muted)', fontSize: '12px' },
  '.cms-fx.on': { background: '#fff7e6', borderColor: '#d48806', color: '#d48806' },
  '.cms-swatch': { width: '28px', height: '28px', borderRadius: '5px', border: '1px solid #d0d7de', flexShrink: '0', cursor: 'pointer' },
  '.cms-hint': { fontSize: '11px', color: 'var(--cms-muted)' },
  '.cms-error': { fontSize: '12px', color: '#d1242f' },
  '.cms-group': { borderBottom: '1px solid var(--cms-line)' },
  '.cms-group-title': { padding: '9px 10px', fontWeight: '600', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', userSelect: 'none' },
  '.cms-dot': { width: '6px', height: '6px', borderRadius: '3px', background: 'var(--cms-blue)', marginLeft: 'auto' },
  '.cms-bps': { display: 'flex', gap: '4px', padding: '8px 10px', borderBottom: '1px solid var(--cms-line)', alignItems: 'center', flexWrap: 'wrap' },
  '.cms-empty': { padding: '24px 16px', color: 'var(--cms-muted)', textAlign: 'center' },
  '.cms-stage > .cms-empty': { flex: '1', paddingTop: '80px' },
  '.cms-crumbs': { height: '28px', display: 'flex', alignItems: 'center', gap: '2px', padding: '0 10px', background: '#fff', borderTop: '1px solid var(--cms-line)', fontSize: '12px', overflow: 'hidden', whiteSpace: 'nowrap', flexShrink: '0' },
  '.cms-crumbs a': { color: 'var(--cms-muted)', cursor: 'pointer', padding: '2px 4px', borderRadius: '4px' },
  '.cms-crumbs a:hover': { background: '#f3f4f6', color: 'var(--cms-blue)' },
  '.cms-crumbs a.last': { color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-problems': { padding: '6px 10px', fontSize: '12px' },
  '.cms-problem': { padding: '3px 0', cursor: 'pointer' },
  '.cms-problem.error': { color: '#d1242f' },
  '.cms-problem.warning': { color: '#9a6700' },
  // a list on the left and the one chosen (data, flows); on a phone the list is on top
  '&.cms-split': { display: 'flex', minHeight: '480px', height: '100%' },
  '.cms-split-list': { width: '220px', borderRight: '1px solid var(--cms-line)', display: 'flex', flexDirection: 'column', flexShrink: '0' },
  '.cms-split-main': { flex: '1', minWidth: '0', display: 'flex', flexDirection: 'column' },
  '.cms-split-bar': { padding: '8px 12px', gap: '8px', borderBottom: '1px solid var(--cms-line)', flexWrap: 'wrap' },
  '.cms-nest': { margin: '6px 0 4px 18px', paddingLeft: '10px', borderLeft: '2px solid #e5e5ea' },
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
  '.cms-media-tile': { border: '1px solid #e5e5ea', borderRadius: '8px', padding: '6px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '3px', minWidth: '0' },
  '.cms-media-tile:hover': { borderColor: '#b5c8ef' },
  '.cms-media-tile.on': { borderColor: 'var(--cms-blue)', boxShadow: '0 0 0 2px rgba(22,119,255,.25)' },
  '.cms-media-tile img': { width: '100%', aspectRatio: '4 / 3', objectFit: 'contain', background: '#f3f4f6', borderRadius: '4px' },
  '.cms-media-tile .ph': { width: '100%', aspectRatio: '4 / 3', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f3f4f6', borderRadius: '4px', color: '#888', fontSize: '18px' },
  '.cms-media-tile .nm': { fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  '.cms-media-tile .sz': { fontSize: '10px', color: 'var(--cms-muted)' },
  '.cms-tpls': { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(138px, 1fr))', gap: '8px', padding: '0 10px 8px' },
  '.cms-tpl': { border: '1px solid #e5e5ea', borderRadius: '8px', padding: '6px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '4px' },
  '.cms-tpl:hover': { borderColor: '#b5c8ef' },
  '.cms-tpl.on': { borderColor: 'var(--cms-blue)', boxShadow: '0 0 0 2px rgba(22,119,255,.25)' },
  '.cms-tpl .lb': { fontSize: '11px', lineHeight: '14px', color: '#333' },
  '.cms-sketch': { height: '64px', display: 'flex', flexDirection: 'column', gap: '2px', padding: '3px', background: '#f1f5f9', borderRadius: '4px' },
  '.cms-sketch .r': { display: 'flex', gap: '2px', minHeight: '4px' },
  '.cms-sketch i': { borderRadius: '2px', border: '1px solid #e2e8f0', display: 'block' },
  '.cms-viewing': { display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 12px', background: '#fff7e6', borderBottom: '1px solid #ffd591', fontSize: '13px' },
  '.cms-main.viewing .cms-left': { pointerEvents: 'none' },
  '.cms-main.viewing .cms-left > :not(.cms-scroll), .cms-main.viewing .cms-left .cms-scroll > :not(.cms-layers)': { opacity: '0.45' },
  '.cms-main.viewing .cms-layers > .cms-hint.keys': { display: 'none' },
  '.cms-layer .chg': { marginLeft: 'auto', width: '16px', textAlign: 'center', fontWeight: '700', flexShrink: '0' },
  '.cms-layer .chg.removed': { color: '#d1242f' },
  '.cms-layer .chg.changed': { color: '#9a6700' },
  '.cms-layer .chg.moved': { color: 'var(--cms-blue)' },
  '.cms-main.viewing .cms-right': { pointerEvents: 'none', opacity: '0.45' },
  '.cms-menu-mask': { position: 'fixed', inset: '0', zIndex: '1100' },
  '.cms-menu': { position: 'fixed', width: '220px', padding: '5px 0', background: '#fff', borderRadius: '8px', boxShadow: '0 8px 28px rgba(0,0,0,.22)', border: '1px solid #e5e5ea', fontSize: '13px' },
  '.cms-menu button': { display: 'flex', width: '100%', height: '28px', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px', border: '0', background: 'none', cursor: 'pointer', color: '#222', textAlign: 'left' },
  '.cms-menu button:hover:not(:disabled)': { background: '#eef4ff' },
  '.cms-menu button:disabled': { color: '#bbb', cursor: 'default' },
  '.cms-menu button.danger': { color: '#d1242f' },
  '.cms-menu .keys': { color: '#999', fontSize: '11px' },
  '.cms-menu hr': { border: '0', borderTop: '1px solid #eee', margin: '4px 0' },
  '.cms-modal-mask': { position: 'fixed', inset: '0', background: 'rgba(0,0,0,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: '1000' },
  '.cms-modal': { background: '#fff', borderRadius: '10px', width: '460px', maxWidth: '94vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column', boxShadow: '0 12px 40px rgba(0,0,0,.25)' },
  '.cms-modal.wide': { width: '820px' },
  '.cms-modal-title': { padding: '12px 16px', fontWeight: '600', fontSize: '15px', borderBottom: '1px solid var(--cms-line)' },
  '.cms-modal-body': { padding: '12px 16px', overflow: 'auto', flex: '1' },
  '.cms-modal-buttons': { display: 'flex', justifyContent: 'flex-end', gap: '8px', padding: '10px 16px', borderTop: '1px solid var(--cms-line)' },
  '.cms-icons': { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(40px, 1fr))', gap: '4px', maxHeight: '52vh', overflow: 'auto', marginTop: '8px' },
  '.cms-icons button': { height: '40px', border: '1px solid transparent', borderRadius: '6px', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  '.cms-icons button:hover, .cms-icons button.on': { borderColor: 'var(--cms-blue)', background: '#e8f1ff' },
  '.cms-icons svg': { width: '22px', height: '22px', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' },
  '.cms-tokens': { display: 'flex', flexWrap: 'wrap', gap: '4px' },
  '.cms-token': { height: '22px', padding: '0 6px 0 2px', border: '1px solid #d0d7de', borderRadius: '11px', background: '#fff', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px' },
  '.cms-token i': { width: '16px', height: '16px', borderRadius: '8px', border: '1px solid #0002', display: 'inline-block' },
  '.cms-action': { border: '1px solid var(--cms-line)', borderRadius: '6px', margin: '6px 10px', padding: '6px 0' },
  '.cms-action-head': { display: 'flex', alignItems: 'center', gap: '6px', padding: '0 10px 4px', fontWeight: '600' },
  '.cms-table': { width: '100%', borderCollapse: 'collapse' },
  '.cms-table td, .cms-table th': { textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid var(--cms-line)', verticalAlign: 'middle' },
  '.cms-seg button.inh': { background: '#f6f8fa', color: '#57606a' },
  '.cms-seg .cms-icon': { verticalAlign: 'middle' },
  '.cms-mini': { height: '24px', padding: '2px 4px', fontSize: '12px', textAlign: 'center' },
  '.cms-mini.set': { borderColor: 'var(--cms-blue)', color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-pairs': { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 8px', padding: '4px 10px' },
  '.cms-pairs label': { display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px', color: '#57606a', minWidth: '0' },
  '.cms-pairs label.set span': { color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-pairs .cms-mini': { textAlign: 'left' },
  '.cms-box-model': { padding: '6px 10px' },
  '.cms-box-model .m, .cms-box-model .p': { position: 'relative', display: 'grid', gridTemplateColumns: '48px 1fr 48px', gridTemplateRows: 'auto auto auto', gap: '4px', alignItems: 'center', justifyItems: 'center', padding: '14px 6px 6px', borderRadius: '6px' },
  '.cms-box-model .m': { background: '#fff4e5', border: '1px dashed #f0b45a' },
  '.cms-box-model .p': { background: '#e9f5e9', border: '1px dashed #7cc47f', gridColumn: '2', gridRow: '2', width: '100%' },
  '.cms-box-model .c': { gridColumn: '2', gridRow: '2', width: '100%', minHeight: '22px', background: '#dbe9ff', borderRadius: '4px' },
  '.cms-box-model .t': { gridColumn: '1 / 4', gridRow: '1' },
  '.cms-box-model .b': { gridColumn: '1 / 4', gridRow: '3' },
  '.cms-box-model .l': { gridColumn: '1', gridRow: '2' },
  '.cms-box-model .r': { gridColumn: '3', gridRow: '2' },
  '.cms-box-model .cms-mini': { width: '44px' },
  '.cms-box-model .cap': { position: 'absolute', left: '6px', top: '1px', fontSize: '10px', color: '#8a6d3b', textTransform: 'uppercase' },
  '.cms-box-model .p > .cap': { color: '#3c763d' },
  '.cms-checks': { display: 'flex', flexDirection: 'column', gap: '2px', paddingTop: '4px' },
  '.cms-checks label': { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' },
  '.cms-panel-title': { padding: '10px 10px 6px', display: 'flex', alignItems: 'baseline', gap: '6px', fontSize: '14px' },
  '.cms-blocks.one': { gridTemplateColumns: 'minmax(0, 1fr)' },
  '.cms-tag': { display: 'inline-block', padding: '1px 8px', borderRadius: '10px', fontSize: '11px', whiteSpace: 'nowrap' },
  '.cms-tag.draft': { background: '#eaeef2', color: '#57606a' },
  '.cms-tag.changed': { background: '#fff8c5', color: '#7d4e00' },
  '.cms-tag.live': { background: '#dafbe1', color: '#116329' },
  '.cms-sched': { display: 'inline-flex', alignItems: 'center', height: '22px', padding: '0 8px', borderRadius: '11px', fontSize: '11px', whiteSpace: 'nowrap', background: '#fff7e6', border: '1px solid #ffd591', color: '#ad6800', cursor: 'pointer' },
  '.cms-sched.old': { borderStyle: 'dashed', color: '#d1242f' },
  '.cms-sched + .cms-sched': { marginLeft: '4px' },
  '.cms-btn.cms-split': { padding: '0 6px', marginLeft: '-6px', borderTopLeftRadius: '0', borderBottomLeftRadius: '0', borderLeft: '1px solid rgba(255,255,255,.45)' },
  '.cms-btn.primary.cms-main-btn': { borderTopRightRadius: '0', borderBottomRightRadius: '0' },
  '.cms-kind': { padding: '12px 0 6px', display: 'flex', gap: '8px', alignItems: 'baseline', fontSize: '14px' },
  '.cms-link': { color: 'var(--cms-blue)', cursor: 'pointer', fontWeight: '600' },
  '.cms-link:hover': { textDecoration: 'underline' },
  'a.cms-btn': { textDecoration: 'none' },
  '.cms-list': { display: 'flex', flexDirection: 'column', gap: '4px', width: '100%' },
  '.cms-list-row': { border: '1px solid var(--cms-line)', borderRadius: '6px', background: '#fafbfc' },
  '.cms-list-head': { display: 'flex', alignItems: 'center', gap: '4px', padding: '3px 4px 3px 6px', cursor: 'pointer', minWidth: '0' },
  '.cms-list-field': { padding: '2px 6px 6px', display: 'flex', flexDirection: 'column', gap: '2px' },
};

/** the designer: the whole window */
export const designerCss: CssProps = {
  position: 'fixed',
  inset: '0',
  display: 'flex',
  flexDirection: 'column',
  background: '#f0f1f4',
  ...panelCss,
  '.cms-frame-wrap': { flexShrink: '0', position: 'relative' },
  '.cms-frame-box': { background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.12)', transformOrigin: '0 0', position: 'absolute', left: '0', top: '0' },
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
