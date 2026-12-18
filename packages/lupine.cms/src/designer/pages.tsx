/** @jsxImportSource lupine.web */
// The pages of the site, in the admin: pages, frames (around pages) and global blocks (shared parts). Make one (empty,
// a copy, a copy for another language), open it in the designer, publish it, take it back, delete it.

import { createSignal, onMount } from 'lupine.web';
import { ID_PATTERN } from '../shared/routes';
import { call, PageInfo, Schedule } from './store';
import { openSchedule, scheduleOld, scheduleText } from './schedule';
import { askSure, designerLang, MenuHost, MenuItem, ModalHost, openMenu, openModal, panelCss, Row, T, Tabs, tell } from './ui';
import { Column, ListTable } from './list-table';
import { labelOf } from '../blocks/registry';
import { PAGE_TEMPLATES } from '../templates/pages';
import { openSiteSettingsFor } from './site';
import { openMediaLibrary } from './media';
import { openStaticExport } from './static-export';
import { exportParts, openPartsExport } from './export-parts';

export interface PagesOptions {
  /** the designer: ?id= is added */
  designUrl?: string;
}

const KINDS: { kind: PageInfo['kind']; one: () => string; label: () => string; hint: () => string }[] = [
  { kind: 'page', one: () => T('pages.page', 'Page'), label: () => T('pages.pages', 'Pages'), hint: () => T('pages.pagesWithAnAddress', 'Pages with an address') },
  { kind: 'frame', one: () => T('pages.frame', 'Frame'), label: () => T('pages.frames', 'Frames'), hint: () => T('pages.whatIsAroundPages', 'What is around pages: header, menus, footer. The page goes into its Slot.') },
  { kind: 'global', one: () => T('pages.globalBlock', 'Global block'), label: () => T('pages.globalBlocks', 'Global blocks'), hint: () => T('pages.partsThatPagesShare', 'Parts that pages share: change once, changed everywhere.') },
  { kind: 'card', one: () => T('pages.card', 'Card'), label: () => T('pages.cards', 'Cards'), hint: () => T('pages.cardsHint', 'How a List shows each item (its data: item); a List or a record chooses one.') },
];

/** a time of the server as a short local one: 12-14 21:06 (another year: 2025-12-14) */
export const when = (iso: string) => {
  const d = new Date(iso);
  if (!iso || isNaN(d.getTime())) return iso || '';
  const two = (n: number) => String(n).padStart(2, '0');
  const day = d.getFullYear() === new Date().getFullYear() ? `${two(d.getMonth() + 1)}-${two(d.getDate())}` : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  return `${day} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

export const CmsPagesPanel = (p: PagesOptions = {}) => {
  const designUrl = p.designUrl || '/admin/cms';
  const [pages, setPages] = createSignal<PageInfo[]>([]);
  const [site, setSite] = createSignal<any>({ langs: ['en'] });
  const [error, setError] = createSignal('');
  const [q, setQ] = createSignal('');
  // the list shown (a tab: pages, frames or global blocks); kept in the browser (and each list's sort and page size)
  const kept = (key: string, fallback: string) => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  };
  const keep = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // no storage: only for now
    }
  };
  const [tab, setTab] = createSignal<PageInfo['kind']>(KINDS.some((k) => k.kind === kept('cms.pages.tab', '')) ? (kept('cms.pages.tab', '') as PageInfo['kind']) : 'page');
  const [schedules, setSchedules] = createSignal<Schedule[]>([]);
  const reload = async () => {
    const r = await call('admin/pages');
    if (r.status !== 'ok') return setError(r.message || r.code);
    setError('');
    setPages(r.pages);
    setSite(r.site);
    setSchedules(r.schedules || []);
  };
  onMount(() => void reload());
  const schedule = (x: PageInfo, action: Schedule['action']) =>
    openSchedule({ id: x.id, action, schedules: schedules().filter((s) => s.page_id === x.id), rev: () => x.rev, done: () => void reload() });
  const design = (id: string) => window.open(`${designUrl}?id=${encodeURIComponent(id)}`, `cms-${id}`);
  /** a call of the server (publish, delete …), asked first when sure is given */
  const act = async (path: string, body: object, sure?: { text: string; okText: string; destructive?: boolean }) => {
    if (sure && !(await askSure(sure.text, { okText: sure.okText, destructive: sure.destructive }))) return;
    const r = await call(path, body);
    if (r.status !== 'ok') void tell(r.message || r.code);
    await reload();
  };
  /** the menu of ⋯: more of what a page can do */
  const more = (x: PageInfo, e: any) => {
    const r = e.currentTarget.getBoundingClientRect();
    const items: MenuItem[] = [
      { label: T('pages.publishAtATime', 'Publish at a time…'), onClick: () => schedule(x, 'publish') },
      ...(x.pub_rev || schedules().some((s) => s.page_id === x.id && s.action === 'publish') ? [{ label: T('pages.takeOfflineAtA', 'Take offline at a time…'), onClick: () => schedule(x, 'unpublish') }] : []),
      null,
      { label: T('pages.copy', 'Copy'), onClick: () => create(x.kind, x) },
      ...(x.kind === 'page' && !x.id.includes(':') ? site().langs.slice(1).map((l: string) => ({ label: T('pages.copyForLang', 'Copy for {lang}', { lang: l }), onClick: () => create(x.kind, x, l) })) : []),
      { label: T('pages.export', 'Export'), onClick: () => void exportParts('pages', [x.id]) },
      null,
      { label: T('pages.delete', 'Delete'), danger: true, onClick: () => void act('admin/page/delete', { id: x.id }, { text: T('pages.deleteId', 'Delete {id}?', { id: x.id }), okText: T('pages.delete', 'Delete'), destructive: true }) },
    ];
    openMenu(Math.max(4, r.right - 220), r.bottom + 4, items);
  };
  const status = (x: PageInfo) =>
    !x.pub_rev ? <span class='cms-tag draft'>{T('pages.draft', 'Draft')}</span> : x.pub_rev !== x.rev ? <span class='cms-tag changed'>{T('pages.publishedChanged', 'Published · changed')}</span> : <span class='cms-tag live'>{T('pages.published', 'Published')}</span>;

  const create = (kind: PageInfo['kind'], copyOf?: PageInfo, lang?: string) => {
    const base = copyOf ? copyOf.id.replace(/^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?:/, '') : '';
    let id = lang ? `${lang}:${base}` : copyOf ? `${base}-copy` : '';
    let path = lang ? copyOf?.path || '' : copyOf ? (copyOf.path ? `${copyOf.path}-copy` : '') : kind === 'page' ? '/' : '';
    let title = copyOf?.title || '';
    const [err, setErr] = createSignal('');
    // what it starts with (not for copies)
    const templates = copyOf ? [] : PAGE_TEMPLATES.filter((x) => x.kind === kind);
    const [tpl, setTpl] = createSignal(templates.find((x) => x.id === 'frame-hf')?.id || templates[0]?.id || '');
    openModal({
      wide: templates.length > 1,
      title: lang ? T('pages.copyFor', 'A copy for {lang}', { lang }) : copyOf ? T('pages.copy', 'Copy') : kind === 'page' ? T('pages.newPage', 'New page') : kind === 'frame' ? T('pages.newFrame', 'New frame') : T('pages.newGlobalBlock', 'New global block'),
      body: (
        <div>
          {lang ? <div class='cms-hint' style='padding:0 10px 8px'>{T('pages.copyShown', '{path} shows this copy instead of the texts of the page in {lang}: for pages with much content.', { path: `/${lang}${copyOf?.path === '/' ? '' : copyOf?.path || ''}`, lang })}</div> : null}
          <Row label='id' hint={T('pages.lettersDigits', 'Letters, digits, - _ .')}>
            <input class='cms-input cms-code' value={id} onInput={(e: any) => (id = e.target.value)} ref={(el: any) => setTimeout(() => el?.focus(), 30)} />
          </Row>
          {kind === 'page' && !lang ? (
            <Row label={T('pages.path', 'Path')} hint='/about  /news/:id'>
              <input class='cms-input cms-code' value={path} onInput={(e: any) => (path = e.target.value)} />
            </Row>
          ) : null}
          <Row label={T('pages.title', 'Title')}>
            <input class='cms-input' value={title} onInput={(e: any) => (title = e.target.value)} />
          </Row>
          {templates.length > 1 ? (
            <>
              <div class='cms-cat' style='padding:8px 10px 4px'>{T('pages.startWith', 'Start with')}</div>
              <div class='cms-tpls'>
                {templates.map((x) => (
                  <div class={() => `cms-tpl${tpl() === x.id ? ' on' : ''}`} onClick={() => setTpl(x.id)} title={labelOf(x.label, designerLang())}>
                    <Sketch rows={x.sketch} />
                    <div class='lb'>{labelOf(x.label, designerLang())}</div>
                  </div>
                ))}
              </div>
            </>
          ) : null}
          <div class='cms-error' style='padding:0 10px'>{err}</div>
        </div>
      ),
      ok: async () => {
        if (!ID_PATTERN.test(id)) {
          setErr(T('pages.theIdMayHave', 'The id may have letters, digits, - _ . (a copy for a language: en:home)'));
          return false;
        }
        const r = await call('admin/page/create', {
          id, kind, title: title || undefined, copyOf: copyOf?.id,
          path: kind === 'page' && !lang ? path || undefined : undefined,
          ...(() => {
            const x = templates.find((y) => y.id === tpl());
            return x ? { doc: { root: x.make(), ...(x.frameless ? { frame: 'none' } : {}) } } : {};
          })(),
        });
        if (r.status !== 'ok') {
          setErr(r.message || r.code);
          return false;
        }
        await reload();
        design(id);
      },
      okText: T('pages.makeAndOpen', 'Make and open'),
    });
  };

  return (
    <div css={panelCss} class='cms-pages'>
      <div class='cms-line' style='padding:10px;gap:8px;flex-wrap:wrap'>
        {() => <button class='cms-btn' data-testid='cms-pages-new' onClick={() => create(tab())}>+ {KINDS.find((k) => k.kind === tab())!.one()}</button>}
        <span class='cms-grow'></span>
        <input class='cms-input' style='max-width:220px' placeholder={T('pages.search', 'Search…')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} />
        <button class='cms-btn' onClick={() => openMediaLibrary()}>{T('pages.media', 'Media')}</button>
        <button class='cms-btn' title={T('pages.exportFilesHint', 'Pages as files for GitHub Pages and other hosts without a server')} onClick={() => openStaticExport(pages(), site())}>
          {T('pages.exportFiles', 'Export as a static site')}
        </button>
        <button
          class='cms-btn'
          title={T('pages.exportHint', 'Pages in a file, to import in Site › Export / import')}
          onClick={() => openPartsExport('pages', KINDS.flatMap((k) => pages().filter((x) => x.kind === k.kind).map((x) => ({ id: x.id, label: x.title || x.id, hint: [k.one(), x.id, x.path].filter(Boolean).join(' · ') }))))}
        >
          {T('pages.exportSome', 'Export…')}
        </button>
        <button class='cms-btn' onClick={() => openSiteSettingsFor(site, async (s) => setSite(s))}>{T('pages.siteSettings', 'Site settings')}</button>
        <button class='cms-btn' onClick={() => void reload()}>↻</button>
      </div>
      <div class='cms-error' style='padding:0 10px'>{error}</div>
      {() => {
        const found = (kind: string) => pages().filter((x) => x.kind === kind && (!q() || `${x.id} ${x.path} ${x.title}`.toLowerCase().includes(q())));
        const counts = Object.fromEntries(KINDS.map((k) => [k.kind, found(k.kind).length]));
        return (
          <Tabs
            class='left'
            tabs={KINDS.map((k) => ({ key: k.kind, label: `${k.label()} ${counts[k.kind]}` }))}
            active={tab} onChange={(k) => (setTab(k as PageInfo['kind']), keep('cms.pages.tab', k))}
          />
        );
      }}
      {() => {
        // a tab: its own table (its columns; its sort and page size kept)
        const k = KINDS.find((x) => x.kind === tab())!;
        const rows = () => pages().filter((x) => x.kind === k.kind && (!q() || `${x.id} ${x.path} ${x.title}`.toLowerCase().includes(q())));
        const columns: Column<PageInfo>[] = [
          {
            key: 'title', title: T('pages.title', 'Title'), flex: 2, minWidth: 160, sortable: true, value: (x) => x.title || x.id,
            render: (x) => (
              <div>
                <a class='cms-link' onClick={() => design(x.id)}>{x.title || x.id}</a>
                <div class='cms-hint cms-code'>{x.id}</div>
              </div>
            ) as any,
          },
          ...(k.kind === 'page' ? [{ key: 'path', title: T('pages.path', 'Path'), flex: 1.4, minWidth: 120, sortable: true, render: (x: PageInfo) => (<span class='cms-code'>{x.path || ''}</span>) as any }] : []),
          {
            key: 'status', title: T('pages.status', 'Status'), width: 150, sortable: true, value: (x) => (!x.pub_rev ? 0 : x.pub_rev !== x.rev ? 1 : 2),
            render: (x) => (
              <div>
                {status(x)}
                {schedules()
                  .filter((s) => s.page_id === x.id)
                  .map((s) => (
                    <div style='margin-top:3px'>
                      <span class={`cms-sched${scheduleOld(s, x.rev) ? ' old' : ''}`} title={scheduleOld(s, x.rev) ? T('pages.revisionThen', 'Revision {rev} is published then: later changes are not in it', { rev: s.rev }) : s.created_by} onClick={() => schedule(x, s.action)}>
                        {scheduleText(s)}
                      </span>
                    </div>
                  ))}
              </div>
            ) as any,
          },
          { key: 'updated_at', title: T('pages.updated', 'Updated'), width: 170, sortable: true, render: (x) => (<span class='cms-hint'>{when(x.updated_at)} · {x.updated_by}</span>) as any },
          {
            key: 'actions', title: '', width: 290, align: 'right',
            render: (x) => (
              <div style='white-space:nowrap'>
                {x.kind === 'page' && x.pub_rev && x.path && !x.path.includes(':') ? <a class='cms-btn small' href={x.path} target='_blank' title={T('pages.openIt', 'Open it')}>↗</a> : null}{' '}
                <button class='cms-btn small primary' onClick={() => design(x.id)}>{T('pages.design', 'Design')}</button>{' '}
                {x.pub_rev !== x.rev ? <button class='cms-btn small' onClick={() => act('admin/page/publish', { id: x.id })}>{T('pages.publish', 'Publish')}</button> : null}{' '}
                {x.pub_rev ? <button class='cms-btn small' onClick={() => act('admin/page/unpublish', { id: x.id }, { text: T('pages.takeItBackVisitors', 'Take it back? Visitors will not see it.'), okText: T('pages.unpublish', 'Unpublish') })}>{T('pages.unpublish', 'Unpublish')}</button> : null}{' '}
                <button class='cms-btn small cms-page-more' title={T('pages.more', 'More')} onClick={(e: any) => more(x, e)}>⋯</button>
              </div>
            ) as any,
          },
        ];
        return (
          <div style='padding:0 10px 16px'>
            <div class='cms-kind'>
              <span class='cms-hint'>{k.hint()}</span>
            </div>
            <ListTable id={`pages-${k.kind}`} columns={columns} rows={rows} empty={T('pages.noneYet', 'None yet.')} />
          </div>
        );
      }}
      <ModalHost />
      <MenuHost />
    </div>
  );
};

// ---- the sketch of a template: rows of parts (see PageTemplate.sketch)

const PART_COLOR: { [c: string]: string } = {
  H: '#94a3b8', M: '#bfdbfe', X: 'linear-gradient(135deg,#1d4ed8,#7c3aed)', B: '#ffffff', S: '#e2e8f0', A: '#e2e8f0', C: '#dbeafe', F: '#cbd5e1',
  '*': 'repeating-linear-gradient(45deg,#e0e7ff 0 4px,#ffffff 4px 8px)',
};
/** the height of a row of these parts; the others share what is left */
const PART_HEIGHT: { [c: string]: number } = { H: 8, M: 5, X: 16, F: 9, C: 12 };
const Sketch = (p: { rows: string[] }) => (
  <div class='cms-sketch'>
    {p.rows.map((row) => {
      const parts = [...row];
      const fixed = parts.every((c) => PART_HEIGHT[c]);
      return (
        <div class='r' style={fixed ? `height:${Math.max(...parts.map((c) => PART_HEIGHT[c]))}px` : 'flex:1'}>
          {parts.map((c) => <i style={`background:${PART_COLOR[c] || '#fff'};flex:${c === 'S' || c === 'A' ? 1 : 3}`} />)}
        </div>
      );
    })}
  </div>
);
