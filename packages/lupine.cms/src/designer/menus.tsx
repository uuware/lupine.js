/** @jsxImportSource lupine.web */
// Menus of the site (Site › Menus): a list of menus; a menu is a tree of items, each going to a page (with the values
// of its params: /news/:id), an address, the records of a collection, or nowhere (a title of a group); the texts in
// each language; who sees an item; a global block that it opens (a mega menu). A menu is a doc of kind menu (drafts,
// publishing, versions and language copies like a page); blocks (Menu, SideMenu, FooterMenu, MenuButton,
// Breadcrumb) name it. A save after someone else's asks first (saveChecked).

import { createSignal, onMount, untrack } from 'lupine.web';
import type { CmsNode, I18nText, MenuItemProps, MenuLink, PageDoc, SiteInfo, Value } from '../shared/model';
import { isI18n, isObject, newId } from '../shared/model';
import { ID_PATTERN } from '../shared/routes';
import { find, insert, move, remove, update, cloneNew, walk } from '../shared/tree';
import { labelOf } from '../blocks/registry';
import { call, CollectionInfo, loadCollections, ds, PageInfo } from './store';
import { pickIcon } from './fields';
import { askName, askSure, closeModal, designerLang, ModalHost, openModal, panelCss, Row, saveChecked, T, tell } from './ui';
import { Column, ListTable } from './list-table';
import { when } from './pages';

interface MenuRow extends PageInfo {
  count?: number;
}

/** the params of a path: /news/:id/:part → id, part */
const paramsOf = (path?: string) => (path || '').split('/').filter((x) => x[0] === ':' || x === '*').map((x) => (x === '*' ? 'rest' : x.slice(1)));

/** the name of a page: its title, or its id when the title is data (record.title) */
const pageName = (x: PageInfo) => (x.title && !/^[A-Za-z_$][\w$]*(\.[\w$]+)+$/.test(x.title) && x.title !== x.id ? `${x.title} (${x.id})` : x.id);

/** a text of a menu in a language (a string is the same in all) */
const textIn = (v: unknown, lang: string, langs: string[]): string => {
  if (typeof v === 'string') return v;
  if (isI18n(v)) return v[lang] ?? '';
  if (isObject(v) && typeof v.$expr === 'string') return `{{${v.$expr}}}`;
  return v === undefined || v === null ? '' : langs.length ? '' : String(v);
};
const shownText = (v: unknown, lang: string, langs: string[]) => {
  if (typeof v === 'string') return v;
  if (isI18n(v)) return v[lang] || v[langs[0]] || Object.values(v).find(Boolean) || '';
  if (isObject(v) && typeof v.$expr === 'string') return `{{${v.$expr}}}`;
  return '';
};

export const CmsMenusPanel = (p: { initial?: string } = {}) => {
  const [rows, setRows] = createSignal<MenuRow[]>([]);
  const [pages, setPages] = createSignal<PageInfo[]>([]);
  const [site, setSite] = createSignal<SiteInfo>({ langs: ['en'] });
  const [q, setQ] = createSignal('');
  const [current, setCurrent] = createSignal<string | null>(null);
  const [info, setInfo] = createSignal<(PageInfo & { isPublished?: boolean; changed?: boolean }) | null>(null);
  const [doc, setDoc] = createSignal<PageDoc | null>(null);
  const [dirty, setDirty] = createSignal(false);
  const [error, setError] = createSignal('');
  const [message, setMessage] = createSignal('');
  const [item, setItem] = createSignal<string | null>(null);
  // the tree drawn again (a change of its shape or of an item's text); the editor of the item again
  const [tick, setTick] = createSignal(0);
  const [formTick, setFormTick] = createSignal(0);
  const [preview, setPreview] = createSignal<MenuLink[] | null>(null);
  const [lang, setLang] = createSignal('');
  const bump = () => setTick(untrack(tick) + 1);
  const langs = () => site().langs;

  const reload = async () => {
    const r = await call('admin/pages');
    if (r.status !== 'ok') return setError(r.message || r.code);
    setSite(r.site);
    if (!untrack(lang) || !r.site.langs.includes(untrack(lang))) setLang(r.site.langs[0]);
    const all: PageInfo[] = r.pages;
    setPages(all);
    setRows(all.filter((x) => x.kind === 'menu'));
    void loadCollections();
  };
  const found = () => {
    const s = q();
    return rows().filter((m) => !s || `${m.id} ${m.title}`.toLowerCase().includes(s));
  };
  const mayDrop = async () => !untrack(dirty) || (await askSure(T('menus.dropChanges', 'Drop the changes of this menu?')));

  const select = async (id: string, force = false) => {
    if (!force && id === untrack(current)) return;
    if (!force && !(await mayDrop())) return;
    const r = await call(`admin/page?id=${encodeURIComponent(id)}`);
    if (r.status !== 'ok') return setError(r.message || r.code);
    const { draft, ...rest } = r.page;
    setCurrent(id);
    setInfo(rest);
    setDoc(draft);
    setDirty(false);
    setError('');
    setMessage('');
    setItem(null);
    bump();
    void showPreview();
  };
  onMount(() => {
    void reload().then(() => p.initial && select(p.initial));
  });

  // ---- changes of the doc

  const root = () => untrack(doc)!.root;
  const change = (fn: (root: CmsNode) => CmsNode, shape = true) => {
    const d = untrack(doc);
    if (!d) return;
    setDoc({ ...d, root: fn(d.root) });
    setDirty(true);
    if (shape) bump();
  };
  const props = (id: string): MenuItemProps => ((find(root(), id)?.node.props || {}) as MenuItemProps);
  const setProps = (id: string, next: Partial<MenuItemProps>, shape = true) =>
    change((r) => update(r, id, (n) => {
      const all: { [k: string]: unknown } = { ...(n.props || {}), ...next };
      for (const k of Object.keys(all)) if (all[k] === undefined || all[k] === '') delete all[k];
      return { ...n, props: all as { [k: string]: Value } };
    }), shape);
  const node = (id: string) => find(root(), id)?.node;

  const newItem = (o: Partial<MenuItemProps> = {}): CmsNode => ({ id: newId(), type: 'MenuItem', props: { to: 'page', ...o } as any, slots: { default: [] } });
  const add = (n: CmsNode, under?: string) => {
    const at = under ? under : untrack(item);
    const f = at ? find(root(), at) : undefined;
    // after the item that is selected (beside it), or into the one named
    if (under) change((r) => insert(r, under, 'default', n));
    else if (f && f.parent) change((r) => insert(r, f.parent!.id, f.slot!, n, f.index + 1));
    else change((r) => insert(r, 'root', 'default', n));
    setItem(n.id);
    setFormTick(untrack(formTick) + 1);
  };
  const moveBy = (id: string, how: 'up' | 'down' | 'in' | 'out') => {
    const f = find(root(), id);
    if (!f || !f.parent) return;
    const list = f.parent.slots?.default || [];
    if (how === 'up' && f.index > 0) change((r) => move(r, id, f.parent!.id, 'default', f.index - 1));
    else if (how === 'down' && f.index < list.length - 1) change((r) => move(r, id, f.parent!.id, 'default', f.index + 1));
    // into the item above it (its last sub item)
    else if (how === 'in' && f.index > 0) change((r) => move(r, id, list[f.index - 1].id, 'default'));
    // beside the item it is in (after it)
    else if (how === 'out' && f.parent.id !== 'root') {
      const up = find(root(), f.parent.id)!;
      change((r) => move(r, id, up.parent!.id, 'default', up.index + 1));
    }
  };
  const copy = (id: string) => {
    const f = find(root(), id);
    if (!f || !f.parent) return;
    const c = cloneNew(f.node);
    change((r) => insert(r, f.parent!.id, 'default', c, f.index + 1));
    setItem(c.id);
    setFormTick(untrack(formTick) + 1);
  };
  const del = async (id: string) => {
    const n = node(id);
    if (n?.slots?.default?.length && !(await askSure(T('menus.deleteWithSub', 'Delete this item and the items under it?'), { destructive: true }))) return;
    change((r) => remove(r, id));
    if (untrack(item) === id) setItem(null);
    setFormTick(untrack(formTick) + 1);
  };

  // ---- save, publish, new, copies, delete

  const save = async () => {
    const d = untrack(doc);
    const i = untrack(info);
    if (!d || !i) return false;
    setError('');
    // saved by someone else after it was opened here: asked whether to overwrite
    const r = await saveChecked((rev?: number) => call('admin/page/save', { doc: d, rev: rev ?? i.rev }), (x) => x.rev);
    if (r.status !== 'ok') {
      setError(r.code === 'conflict' ? `${r.message} (${r.by || ''} ${r.at ? when(r.at) : ''})` : r.message || r.code);
      return false;
    }
    setInfo({ ...i, rev: r.rev, changed: !!i.isPublished, updated_at: new Date().toISOString() });
    setDirty(false);
    setMessage(T('menus.saved', 'Saved (a draft: Publish makes it the one visitors see).'));
    void reload();
    void showPreview();
    return true;
  };
  const publish = async () => {
    if (untrack(dirty) && !(await save())) return;
    const i = untrack(info);
    if (!i) return;
    const r = await call('admin/page/publish', { id: i.id, rev: i.rev });
    if (r.status !== 'ok') return setError(r.message || r.code);
    setInfo({ ...i, pub_rev: i.rev, isPublished: true, changed: false });
    setMessage(T('menus.published', 'Published: visitors see it now.'));
    void reload();
  };
  const create = async () => {
    if (!(await mayDrop())) return;
    askName({
      title: T('menus.newMenu', 'New menu'),
      label: T('menus.id', 'Id'),
      hint: T('menus.idHint', 'Letters, digits, - and _: main, footer, docs. Blocks name the menu by it.'),
      placeholder: 'main',
      check: (id) => (!id ? T('menus.idFirst', 'An id first.') : !ID_PATTERN.test(id) || id.includes(':') ? T('menus.badId', 'Letters, digits, - and _.') : pages().some((x) => x.id === id) ? T('menus.idTaken', 'There is a page or a menu with this id.') : ''),
      done: async (id) => {
        const r = await call('admin/page/create', { id, kind: 'menu', title: id });
        if (r.status !== 'ok') return void setError(r.message || r.code);
        await reload();
        await select(id, true);
      },
    });
  };
  const langCopy = async () => {
    const i = untrack(info);
    if (!i || i.id.includes(':')) return;
    const others = langs().filter((l) => l !== langs()[0] && !pages().some((x) => x.id === `${l}:${i.id}`));
    if (!others.length) return tell(T('menus.noLangLeft', 'Every language has its copy already (or the site has one language).'));
    const [l, setL] = createSignal(others[0]);
    openModal({
      title: T('menus.langCopy', 'A copy for a language'),
      body: (
        <div>
          <p class='cms-hint'>{T('menus.langCopyHint', 'Usually the texts of each item are enough. A copy is a menu of its own for that language (other items): visitors in that language see it instead.')}</p>
          <select class='cms-input' onChange={(e: any) => setL(e.target.value)}>{others.map((x) => <option value={x}>{x}</option>)}</select>
        </div>
      ),
      ok: async () => {
        const id = `${untrack(l)}:${i.id}`;
        const r = await call('admin/page/create', { id, kind: 'menu', copyOf: i.id });
        if (r.status !== 'ok') return void setError(r.message || r.code);
        await reload();
        await select(id, true);
      },
    });
  };
  const removeMenu = async () => {
    const i = untrack(info);
    if (!i || !(await askSure(T('menus.deleteQ', 'Delete the menu {id}? Blocks that show it show their own items then.', { id: i.id }), { destructive: true }))) return;
    const r = await call('admin/page/delete', { id: i.id });
    if (r.status !== 'ok') return setError(r.message || r.code);
    setCurrent(null);
    setDoc(null);
    setInfo(null);
    setDirty(false);
    await reload();
  };
  const rename = () => {
    const d = untrack(doc);
    if (!d) return;
    const title = d.meta?.title;
    const values: { [l: string]: string } = {};
    for (const l of langs()) values[l] = textIn(title, l, langs());
    openModal({
      title: T('menus.title', 'The name of the menu'),
      body: (
        <div>
          {langs().map((l) => (
            <Row label={l}>
              <input class='cms-input' value={values[l]} onInput={(e: any) => (values[l] = e.target.value)} />
            </Row>
          ))}
        </div>
      ),
      ok: () => {
        const t: I18nText = {};
        for (const l of langs()) if (values[l]) t[l] = values[l];
        setDoc({ ...d, meta: { ...(d.meta || {}), title: Object.keys(t).length ? t : d.id } });
        setDirty(true);
        bump();
      },
    });
  };

  // ---- pages in bulk

  const addPages = () => {
    const chosen = new Set<string>();
    const list = pages().filter((x) => x.kind === 'page' && x.path && !x.id.includes(':'));
    openModal({
      title: T('menus.addPages', 'Add pages'),
      wide: true,
      body: (
        <div style='max-height:60vh;overflow:auto'>
          <p class='cms-hint'>{T('menus.addPagesHint', 'Each page chosen is an item (its title, which can be changed). An address with :id needs a value: set it on the item.')}</p>
          {list.map((x) => (
            <label class='cms-line' style='gap:8px;padding:3px 0'>
              <input type='checkbox' class='cms-add-page' data-id={x.id} onChange={(e: any) => (e.target.checked ? chosen.add(x.id) : chosen.delete(x.id))} />
              <span>{x.title || x.id}</span>
              <span class='cms-hint cms-code'>{x.path}</span>
            </label>
          ))}
        </div>
      ),
      okText: T('menus.add', 'Add'),
      ok: async () => {
        for (const id of list.filter((x) => chosen.has(x.id)).map((x) => x.id)) {
          const r = await call(`admin/page?id=${encodeURIComponent(id)}`);
          const t = r.status === 'ok' ? r.page.draft.meta?.title : undefined;
          // a title that is data ({{record.title}}) isn't a name: the id
          const label = typeof t === 'string' && !t.includes('{{') ? t : isI18n(t) ? t : id;
          add(newItem({ page: id, label: label as any }));
        }
      },
    });
  };

  // ---- the visitor's view (the drafts, in the language chosen)

  const showPreview = async () => {
    const i = untrack(info);
    if (!i) return setPreview(null);
    const r = await call(`admin/menu/view?id=${encodeURIComponent(i.id.replace(/^[^:]+:/, ''))}&lang=${encodeURIComponent(i.id.includes(':') ? i.id.split(':')[0] : untrack(lang))}`);
    setPreview(r.status === 'ok' ? r.menu.items : null);
  };

  // ---- the tree

  const summary = (pp: MenuItemProps): string => {
    const to = pp.to || (pp.page ? 'page' : pp.url ? 'url' : 'none');
    if (to === 'page') {
      const pg = pages().find((x) => x.id === pp.page);
      if (!pg) return pp.page ? `${pp.page} ?` : T('menus.noPageYet', 'no page yet');
      let path = pg.path || '';
      for (const [k, v] of Object.entries(pp.params || {})) path = path.replace(`:${k}`, shownText(v, lang(), langs()) || `:${k}`);
      return path + (pp.query ? `?${pp.query}` : '') + (pp.hash ? `#${pp.hash}` : '');
    }
    if (to === 'url') return pp.url || '?';
    if (to === 'records') return `${T('menus.records', 'Records')}: ${pp.collection || '?'} ×${pp.limit || 10}`;
    if (to === 'logout') return T('menus.signsOut', 'signs out');
    return T('menus.noLink', '(no link)');
  };
  const Tree = () => {
    const rowsOf = (list: CmsNode[] | undefined, depth: number): any[] =>
      (list || []).flatMap((n) => {
        const pp = (n.props || {}) as MenuItemProps;
        const label = shownText(pp.label, lang(), langs()) || (pp.to === 'records' ? '' : T('menus.noText', '(no text)'));
        return [
          <div
            class={() => `cms-menu-row${item() === n.id ? ' on' : ''}${n.hidden ? ' off' : ''}`} data-id={n.id}
            style={`padding-left:${8 + depth * 20}px`} onClick={() => (setItem(n.id), setFormTick(untrack(formTick) + 1))}
          >
            <span class='cms-grow'>
              {pp.icon ? '◆ ' : ''}
              <b>{label}</b> <span class='cms-hint cms-code'>{summary(pp)}</span>
              {pp.show && pp.show !== 'all' ? <span class='cms-tag'>{pp.show === 'guests' ? T('menus.guestsShort', 'not signed in') : T('menus.membersShort', 'signed in')}</span> : null}
              {pp.roles?.length ? <span class='cms-tag'>{pp.roles.join(',')}</span> : null}
              {pp.panel ? <span class='cms-tag'>{T('menus.panelShort', 'panel')}</span> : null}
              {n.hidden ? <span class='cms-tag'>{T('menus.offShort', 'off')}</span> : null}
            </span>
            <span class='cms-menu-tools' onClick={(e: any) => e.stopPropagation()}>
              <button class='cms-btn small' title={T('menus.up', 'Up')} onClick={() => moveBy(n.id, 'up')}>↑</button>
              <button class='cms-btn small' title={T('menus.down', 'Down')} onClick={() => moveBy(n.id, 'down')}>↓</button>
              <button class='cms-btn small' title={T('menus.outdent', 'Out of the item above (a level up)')} onClick={() => moveBy(n.id, 'out')}>←</button>
              <button class='cms-btn small' title={T('menus.indent', 'Into the item above (a sub item)')} onClick={() => moveBy(n.id, 'in')}>→</button>
              <button class='cms-btn small' title={T('menus.addSub', 'A sub item')} onClick={() => add(newItem({ label: '' }), n.id)}>+</button>
              <button class='cms-btn small' title={T('menus.copy', 'A copy')} onClick={() => copy(n.id)}>⧉</button>
              <button class='cms-btn small' style='color:var(--cms-red)' title={T('menus.delete', 'Delete')} onClick={() => void del(n.id)}>✕</button>
            </span>
          </div>,
          ...rowsOf(n.slots?.default, depth + 1),
        ];
      });
    return (
      <div class='cms-menu-tree'>
        {() => {
          tick();
          const d = doc();
          if (!d) return null;
          const list = d.root.slots?.default || [];
          return list.length ? rowsOf(list, 0) : <div class='cms-hint' style='padding:12px'>{T('menus.empty', 'No items yet: + Item, or + Pages… to take some pages at once.')}</div>;
        }}
      </div>
    );
  };

  // ---- the item's editor

  const TextsRow = (o: { id: string; name: 'label' | 'description' | 'badge'; label: string; hint?: string }) => {
    const v = props(o.id)[o.name];
    const values: { [l: string]: string } = {};
    for (const l of langs()) values[l] = textIn(v, l, langs());
    const set = () => {
      const t: I18nText = {};
      for (const l of langs()) if (values[l]) t[l] = values[l];
      setProps(o.id, { [o.name]: Object.keys(t).length ? (Object.keys(t).length === 1 && langs().length === 1 ? t[langs()[0]] : t) : undefined } as any, false);
      if (o.name === 'label') bump();
    };
    return (
      <Row label={o.label} hint={o.hint} wide>
        <div class='cms-lang-texts'>
          {langs().map((l) => (
            <label class='cms-line' style='gap:6px'>
              {langs().length > 1 ? <span class='cms-hint cms-code' style='width:42px'>{l}</span> : null}
              <input class={`cms-input cms-menu-${o.name}-${l}`} value={values[l]} onInput={(e: any) => ((values[l] = e.target.value), set())} />
            </label>
          ))}
        </div>
      </Row>
    );
  };

  // the records of a collection for a param (a page whose data takes a record by it: news/:id → the news)
  const pageDocs = new Map<string, Promise<PageDoc | null>>();
  const pageDoc = (id: string) => {
    if (!pageDocs.has(id)) pageDocs.set(id, call(`admin/page?id=${encodeURIComponent(id)}`).then((r) => (r.status === 'ok' ? (r.page.draft as PageDoc) : null)));
    return pageDocs.get(id)!;
  };
  const collectionOfParam = (d: PageDoc | null, param: string): string | null => {
    for (const s of Object.values(d?.data || {})) {
      if (s.from !== 'collection') continue;
      const id = (s as any).id;
      if (isObject(id) && id.$bind === `params.${param}`) return s.collection;
    }
    return null;
  };
  const RecordPick = (o: { collection: string; value: () => string; onPick: (id: string) => void }) => {
    const [list, setList] = createSignal<{ id: number; label: string }[]>([]);
    const def = ds.collections().find((c) => c.name === o.collection)?.def;
    void call(`admin/data/list?c=${encodeURIComponent(o.collection)}&limit=200&sort=-id`).then((r) => {
      if (r.status !== 'ok') return;
      const field = def?.titleField || 'id';
      setList((r.items || []).map((x: any) => ({ id: x.id, label: `${x.id} · ${shownText(x[field], lang(), langs()) || x[field] || ''}` })));
    });
    return (
      <select class='cms-input' style='flex:none;width:auto;max-width:50%' title={T('menus.pickRecord', 'A record of {c}', { c: o.collection })} onChange={(e: any) => e.target.value && o.onPick(e.target.value)}>
        <option value=''>{T('menus.pickRecordShort', 'a record…')}</option>
        {() => list().map((x) => <option value={String(x.id)} selected={() => o.value() === String(x.id)}>{x.label}</option>)}
      </select>
    );
  };

  const pageOptions = (selected: () => string | undefined, filter: (x: PageInfo) => boolean = () => true) => [
    <option value=''>{T('menus.choosePage', '(choose a page)')}</option>,
    ...pages()
      .filter((x) => x.kind === 'page' && x.path && !x.id.includes(':') && filter(x))
      .map((x) => <option value={x.id} selected={() => selected() === x.id}>{`${pageName(x)}  ${x.path}`}</option>),
  ];

  const ItemForm = () => (
    <div class='cms-menu-form'>
      {() => {
        formTick();
        const id = item();
        if (!id || !untrack(doc) || !node(id)) return <div class='cms-hint' style='padding:12px'>{T('menus.chooseItem', 'Choose an item to change it.')}</div>;
        return untrack(() => {
          const pp = props(id);
          const [to, setTo] = createSignal<string>(pp.to || (pp.page ? 'page' : pp.url ? 'url' : 'none'));
          const [page, setPage] = createSignal(pp.page || '');
          const [recordPage, setRecordPage] = createSignal(pp.recordPage || '');
          const [coll, setColl] = createSignal(pp.collection || '');
          const pathOf = (pid: string) => pages().find((x) => x.id === pid)?.path;
          const fields = (c: string) => (ds.collections().find((x: CollectionInfo) => x.name === c)?.def?.fields || []).map((f) => f.name);
          return (
            <div>
              <TextsRow id={id} name='label' label={T('menus.text', 'Text')} hint={T('menus.textHint', 'In each language; {{user.name}} shows data (who is signed in)')} />
              <Row label={T('menus.goesTo', 'Goes to')}>
                <select class='cms-input cms-menu-to' onChange={(e: any) => (setTo(e.target.value), setProps(id, { to: e.target.value }))}>
                  {[
                    ['page', T('menus.toPage', 'A page')],
                    ['url', T('menus.toUrl', 'An address')],
                    ['records', T('menus.toRecords', 'The records of a collection (an item each)')],
                    ['none', T('menus.toNone', 'Nowhere (a title of the items under it)')],
                    ['logout', T('menus.toLogout', 'Sign out')],
                  ].map(([v, l]) => <option value={v} selected={to() === v}>{l}</option>)}
                </select>
              </Row>
              {() =>
                to() === 'page' ? (
                  <>
                    <Row label={T('menus.page', 'Page')}>
                      <select class='cms-input cms-menu-page' onChange={(e: any) => (setPage(e.target.value), setProps(id, { page: e.target.value, params: undefined }))}>{pageOptions(page)}</select>
                    </Row>
                    {() => {
                      const pid = page();
                      const names = paramsOf(pathOf(pid));
                      if (!names.length) return null;
                      const doc0 = pageDoc(pid);
                      return names.map((name) => {
                        const [c, setC] = createSignal<string | null>(null);
                        void doc0.then((d) => setC(collectionOfParam(d, name)));
                        const value = () => textIn(props(id).params?.[name], lang(), []) || '';
                        let input: HTMLInputElement | undefined;
                        const setValue = (v: string) => setProps(id, { params: { ...(props(id).params || {}), [name]: v } }, true);
                        return (
                          <Row label={`:${name}`} hint={T('menus.paramHint', 'The value in the address (/news/12: 12); {{params.id}} takes the one of the page shown')}>
                            <div class='cms-line' style='gap:6px'>
                              <input ref={(el: any) => (input = el)} class={`cms-input cms-menu-param-${name}`} value={value()} onInput={(e: any) => setValue(e.target.value)} />
                              {() => (c() ? <RecordPick collection={c()!} value={value} onPick={(v) => (setValue(v), input && (input.value = v))} /> : null)}
                            </div>
                          </Row>
                        );
                      });
                    }}
                    <Row label={T('menus.query', 'After ?')} hint='tab=2&sort=new'>
                      <input class='cms-input' value={pp.query || ''} placeholder='tab=2' onInput={(e: any) => setProps(id, { query: e.target.value }, true)} />
                    </Row>
                    <Row label={T('menus.hash', 'After #')} hint={T('menus.hashHint', 'A place on the page (its anchor)')}>
                      <input class='cms-input' value={pp.hash || ''} onInput={(e: any) => setProps(id, { hash: e.target.value }, true)} />
                    </Row>
                  </>
                ) : to() === 'url' ? (
                  <Row label={T('menus.url', 'Address')} hint={T('menus.urlHint', '/about, or https://…')}>
                    <input class='cms-input cms-menu-url' value={pp.url || ''} placeholder='https://' onInput={(e: any) => setProps(id, { url: e.target.value }, true)} />
                  </Row>
                ) : to() === 'records' ? (
                  <>
                    <Row label={T('menus.collection', 'Collection')}>
                      <select class='cms-input cms-menu-collection' onChange={(e: any) => (setColl(e.target.value), setProps(id, { collection: e.target.value }))}>
                        <option value=''>{T('menus.chooseCollection', '(choose a collection)')}</option>
                        {ds.collections().map((c: CollectionInfo) => <option value={c.name} selected={coll() === c.name}>{`${labelOf(c.def.label, designerLang()) || c.name} (${c.name})`}</option>)}
                      </select>
                    </Row>
                    <Row label={T('menus.howMany', 'How many')}>
                      <input class='cms-input' type='number' min='1' max='50' value={String(pp.limit || 10)} onInput={(e: any) => setProps(id, { limit: Number(e.target.value) || undefined }, true)} />
                    </Row>
                    {() => (
                      <>
                        <Row label={T('menus.orderBy', 'In the order of')}>
                          <select class='cms-input' onChange={(e: any) => setProps(id, { sort: e.target.value ? [e.target.value] : undefined }, true)}>
                            <option value=''>{T('menus.defaultOrder', '(the collection\'s)')}</option>
                            {['id', 'created_at', 'updated_at', ...fields(coll())].flatMap((f) => [`-${f}`, f]).map((s) => <option value={s} selected={props(id).sort?.[0] === s}>{s[0] === '-' ? `${s.slice(1)} ↓` : `${s} ↑`}</option>)}
                          </select>
                        </Row>
                        <Row label={T('menus.textField', 'Text from')}>
                          <select class='cms-input' onChange={(e: any) => setProps(id, { labelField: e.target.value }, true)}>
                            <option value=''>{T('menus.titleField', '(the title field)')}</option>
                            {fields(coll()).map((f) => <option value={f} selected={props(id).labelField === f}>{f}</option>)}
                          </select>
                        </Row>
                      </>
                    )}
                    <Row label={T('menus.filter', 'Only these')} hint={T('menus.filterHint', 'A filter (JSON): {"status":"published"}')}>
                      <input class='cms-input cms-code' value={pp.filter ? JSON.stringify(pp.filter) : ''} placeholder='{"status":"published"}' onChange={(e: any) => {
                        try {
                          setProps(id, { filter: e.target.value ? JSON.parse(e.target.value) : undefined }, true);
                          setError('');
                        } catch (x: any) {
                          setError(String(x.message));
                        }
                      }} />
                    </Row>
                    <Row label={T('menus.recordPage', 'The page of a record')}>
                      <select class='cms-input' onChange={(e: any) => (setRecordPage(e.target.value), setProps(id, { recordPage: e.target.value }, true))}>{pageOptions(recordPage, (x) => paramsOf(x.path).length > 0)}</select>
                    </Row>
                    {() =>
                      paramsOf(pathOf(recordPage())).length > 1 ? (
                        <Row label={T('menus.recordParam', 'Its id goes into')}>
                          <select class='cms-input' onChange={(e: any) => setProps(id, { recordParam: e.target.value }, true)}>
                            {paramsOf(pathOf(recordPage())).map((x) => <option value={x} selected={(props(id).recordParam || 'id') === x}>{`:${x}`}</option>)}
                          </select>
                        </Row>
                      ) : null
                    }
                    <div class='cms-hint' style='padding:2px 0 6px'>{T('menus.recordsHint', 'With a text this item opens to the records; without one the records are items in its place.')}</div>
                  </>
                ) : null
              }
              {() =>
                to() === 'page' || to() === 'url' ? (
                  <Row label={T('menus.newWindow', 'In a new window')}>
                    <input type='checkbox' checked={!!pp.newWindow} onChange={(e: any) => setProps(id, { newWindow: e.target.checked || undefined }, false)} />
                  </Row>
                ) : null
              }
              <Row label={T('menus.icon', 'Icon')}>
                <div class='cms-line' style='gap:6px'>
                  <button class='cms-btn small' onClick={() => pickIcon(props(id).icon, (v) => (setProps(id, { icon: v as any }), setFormTick(untrack(formTick) + 1)))}>{pp.icon ? T('menus.changeIcon', 'Change…') : T('menus.chooseIcon', 'Choose…')}</button>
                  {pp.icon ? <button class='cms-btn small' onClick={() => (setProps(id, { icon: undefined }), setFormTick(untrack(formTick) + 1))}>×</button> : null}
                </div>
              </Row>
              <TextsRow id={id} name='description' label={T('menus.description', 'A line under it')} hint={T('menus.descriptionHint', 'Shown in a dropdown, a side menu, a panel')} />
              <TextsRow id={id} name='badge' label={T('menus.badge', 'Badge')} hint={T('menus.badgeHint', 'A short text beside it: New, 3')} />
              <Row label={T('menus.whoSees', 'Who sees it')}>
                <select class='cms-input' onChange={(e: any) => setProps(id, { show: e.target.value === 'all' ? undefined : e.target.value })}>
                  {[['all', T('menus.everybody', 'Everybody')], ['guests', T('menus.guests', 'Only those not signed in')], ['members', T('menus.members', 'Only those signed in')]].map(([v, l]) => (
                    <option value={v} selected={(pp.show || 'all') === v}>{l}</option>
                  ))}
                </select>
              </Row>
              <Row label={T('menus.roles', 'With a role')} hint={T('menus.rolesHint', 'Only with one of these roles (a comma between): admin, vip')}>
                <input class='cms-input' value={(pp.roles || []).join(', ')} onChange={(e: any) => setProps(id, { roles: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) })} />
              </Row>
              <Row label={T('menus.panel', 'Opens a panel')} hint={T('menus.panelHint', 'A global block shown when the item is opened (a mega menu), instead of the items under it')}>
                <select class='cms-input' onChange={(e: any) => setProps(id, { panel: e.target.value })}>
                  <option value=''>{T('menus.noPanel', '(no panel)')}</option>
                  {pages().filter((x) => x.kind === 'global' && !x.id.includes(':')).map((x) => <option value={x.id} selected={pp.panel === x.id}>{x.title && x.title !== x.id ? `${x.title} (${x.id})` : x.id}</option>)}
                </select>
              </Row>
              <Row label={T('menus.off', 'Switched off')} hint={T('menus.offHint', 'Kept here, not shown')}>
                <input type='checkbox' checked={!!node(id)?.hidden} onChange={(e: any) => change((r) => update(r, id, (n) => ({ ...n, hidden: e.target.checked || undefined })))} />
              </Row>
            </div>
          );
        });
      }}
    </div>
  );

  const Preview = () => {
    const list = (items: MenuLink[], depth: number): any[] =>
      items.flatMap((l) => [
        <div class='cms-menu-preview-row' style={`padding-left:${depth * 16}px`}>
          <span class={l.active ? 'on' : ''}>{l.label || '—'}</span> <span class='cms-hint cms-code'>{l.action === 'logout' ? '⇥' : l.href || ''}</span>
          {l.badge ? <span class='cms-tag'>{l.badge}</span> : null}
        </div>,
        ...list(l.items, depth + 1),
      ]);
    return (
      <div class='cms-menu-preview'>
        <div class='cms-line' style='gap:6px;margin-bottom:6px'>
          <b class='cms-grow'>{T('menus.preview', 'As a visitor sees it (saved)')}</b>
          {langs().length > 1 ? (
            <select class='cms-input' style='width:auto;flex:none' onChange={(e: any) => (setLang(e.target.value), bump(), setFormTick(untrack(formTick) + 1), void showPreview())}>
              {langs().map((l) => <option value={l} selected={lang() === l}>{l}</option>)}
            </select>
          ) : null}
        </div>
        <div class='cms-hint' style='margin-bottom:6px'>{T('menus.previewHint', 'Items of pages that are not published, or without a value they need, are not shown to visitors.')}</div>
        {() => (preview() ? (preview()!.length ? list(preview()!, 0) : <div class='cms-hint'>{T('menus.previewEmpty', '(nothing)')}</div>) : null)}
      </div>
    );
  };

  return (
    <div css={{ ...panelCss, ...menuCss }} class='cms-menus cms-split'>
      <div class='cms-split-list'>
        <div class='cms-line' style='padding:10px;gap:6px'>
          <b class='cms-grow'>{T('menus.menus', 'Menus')}</b>
          <button class='cms-btn small cms-menu-new' onClick={() => void create()}>+ {T('menus.new', 'New')}</button>
          <button class='cms-btn small' onClick={() => void reload()}>↻</button>
        </div>
        <div class='cms-line' style='padding:0 10px 6px'>
          <input class='cms-input' placeholder={T('pages.search', 'Search…')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} />
        </div>
        <div class='cms-split-rows'>
          <ListTable
            id='menus' narrow rows={found} rowKey={(m) => m.id} active={current} onRowPress={(m) => void select(m.id)}
            empty={T('menus.noMenusYet', 'No menus yet. A menu is made once and shown by blocks on pages: the header, a side, the footer.')}
            columns={[
              {
                key: 'title', title: T('menus.menu', 'Menu'), sortable: true, value: (m) => m.title || m.id,
                render: (m) => (
                  <div>
                    <div>{m.title || m.id}</div>
                    <div class='cms-hint cms-code'>{m.id}{m.isPublished === false ? '' : ''}</div>
                  </div>
                ) as any,
              },
              { key: 'updated_at', title: T('pages.updated', 'Updated'), width: 96, sortable: true, render: (m) => (<span class='cms-hint'>{when(m.updated_at)}</span>) as any },
            ] as Column<MenuRow>[]}
          />
        </div>
      </div>
      <div class='cms-split-main'>
        {() => {
          tick();
          const i = info();
          if (!i || !untrack(doc)) return <div class='cms-hint' style='padding:24px'>{T('menus.chooseOrMake', 'Choose a menu, or make one (+ New).')}</div>;
          return untrack(() => (
            <>
              <div class='cms-line cms-split-bar'>
                <b class='cms-menu-name' style='cursor:pointer' title={T('menus.rename', 'The name (in each language)')} onClick={rename}>{shownText(doc()!.meta?.title, lang(), langs()) || i.id}</b>
                <span class='cms-hint cms-code'>{i.id}</span>
                <span class='cms-tag'>{() => (info()?.isPublished ? (info()?.changed || dirty() ? T('menus.changedSince', 'changed since published') : T('menus.publishedState', 'published')) : T('menus.draft', 'draft'))}</span>
                <span class='cms-grow'></span>
                <button class='cms-btn small' onClick={() => void langCopy()} title={T('menus.langCopyHint', 'Usually the texts of each item are enough. A copy is a menu of its own for that language (other items): visitors in that language see it instead.')}>{T('menus.langCopyShort', 'Language copy…')}</button>
                <button class='cms-btn small' style='color:var(--cms-red)' onClick={() => void removeMenu()}>{T('menus.deleteMenu', 'Delete')}</button>
                <button class='cms-btn small cms-menu-save' disabled={() => !dirty()} onClick={() => void save()}>{T('menus.save', 'Save')}</button>
                <button class='cms-btn small primary cms-menu-publish' disabled={() => !dirty() && !!info()?.isPublished && !info()?.changed} onClick={() => void publish()}>{T('menus.publish', 'Publish')}</button>
              </div>
              <div class='cms-error' style='padding:4px 12px'>{error}</div>
              <div class='cms-hint' style='padding:0 12px;color:var(--cms-green)'>{message}</div>
              <div class='cms-menu-body'>
                <div class='cms-menu-left'>
                  <div class='cms-line' style='gap:6px;margin-bottom:6px'>
                    <button class='cms-btn small cms-menu-add' onClick={() => add(newItem({ label: '' }))}>+ {T('menus.item', 'Item')}</button>
                    <button class='cms-btn small cms-menu-add-pages' onClick={addPages}>+ {T('menus.pagesMany', 'Pages…')}</button>
                    <button class='cms-btn small' onClick={() => add(newItem({ to: 'records', limit: 5 } as any))}>+ {T('menus.recordsItem', 'Records')}</button>
                  </div>
                  <Tree />
                  <Preview />
                </div>
                <div class='cms-menu-right'>
                  <ItemForm />
                </div>
              </div>
            </>
          ));
        }}
      </div>
      <ModalHost />
    </div>
  );
};

const menuCss = {
  '.cms-menu-body': { flex: '1', overflow: 'auto', display: 'flex', gap: '16px', padding: '8px 12px 16px', alignItems: 'flex-start' },
  '.cms-menu-left': { flex: '1 1 380px', minWidth: '0' },
  '.cms-menu-right': { flex: '1 1 360px', minWidth: '0', position: 'sticky', top: '0' },
  '.cms-menu-tree': { border: '1px solid var(--cms-line)', borderRadius: '8px', overflow: 'hidden' },
  '.cms-menu-row': { display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 8px', borderTop: '1px solid var(--cms-line)', cursor: 'pointer', minHeight: '34px' },
  '.cms-menu-row:first-child': { borderTop: '0' },
  '.cms-menu-row:hover': { background: 'var(--cms-hover)' },
  '.cms-menu-row.on': { background: 'var(--cms-on)' },
  '.cms-menu-row.off b': { textDecoration: 'line-through', opacity: '0.6' },
  '.cms-menu-tools': { display: 'flex', gap: '2px', opacity: '0.35' },
  '.cms-menu-row:hover .cms-menu-tools, .cms-menu-row.on .cms-menu-tools': { opacity: '1' },
  '.cms-menu-tools .cms-btn': { padding: '0 6px', minWidth: '24px' },
  '.cms-tag': { fontSize: '11px', padding: '0 6px', borderRadius: '8px', background: 'var(--cms-hover)', marginLeft: '6px', whiteSpace: 'nowrap' },
  '.cms-menu-preview': { marginTop: '14px', padding: '10px', border: '1px dashed var(--cms-line)', borderRadius: '8px' },
  '.cms-menu-preview-row': { padding: '2px 0' },
  '.cms-menu-preview-row .on': { color: 'var(--cms-blue)', fontWeight: '600' },
  '.cms-lang-texts': { display: 'flex', flexDirection: 'column', gap: '4px', width: '100%' },
  '@media only screen and (max-width: 900px)': { '.cms-menu-body': { flexDirection: 'column' }, '.cms-menu-right': { position: 'static', width: '100%' } },
};
