/** @jsxImportSource lupine.web */
// The pages of the site, in the admin: pages, frames (around pages) and global blocks (shared parts). Make one (empty,
// a copy, a copy for another language), open it in the designer, publish it, take it back, delete it.

import { createSignal, onMount } from 'lupine.web';
import { ID_PATTERN } from '../shared/routes';
import { call, PageInfo, Schedule } from './store';
import { openSchedule, scheduleOld, scheduleText } from './schedule';
import { designerLang, ModalHost, openModal, panelCss, Row, T } from './ui';
import { labelOf } from '../blocks/registry';
import { PAGE_TEMPLATES } from '../templates/pages';
import { openSiteSettingsFor } from './site';
import { openMediaLibrary } from './media';

export interface PagesOptions {
  /** the designer: ?id= is added */
  designUrl?: string;
}

const KINDS: { kind: PageInfo['kind']; label: () => string; hint: () => string }[] = [
  { kind: 'page', label: () => T('页面', 'Pages'), hint: () => T('有地址的页面', 'Pages with an address') },
  { kind: 'frame', label: () => T('框架', 'Frames'), hint: () => T('页面外面的部分：头部、菜单、底部。页面放在其中的“插槽”里。', 'What is around pages: header, menus, footer. The page goes into its Slot.') },
  { kind: 'global', label: () => T('全局块', 'Global blocks'), hint: () => T('各页共用的部分：改一处，处处都变。', 'Parts that pages share: change once, changed everywhere.') },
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
  const act = async (path: string, body: object, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    const r = await call(path, body);
    if (r.status !== 'ok') alert(r.message || r.code);
    await reload();
  };
  const status = (x: PageInfo) =>
    !x.pub_rev ? <span class='cms-tag draft'>{T('草稿', 'Draft')}</span> : x.pub_rev !== x.rev ? <span class='cms-tag changed'>{T('已发布 · 有修改', 'Published · changed')}</span> : <span class='cms-tag live'>{T('已发布', 'Published')}</span>;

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
      title: lang ? T(`${lang} 语言的副本`, `A copy for ${lang}`) : copyOf ? T('复制', 'Copy') : kind === 'page' ? T('新页面', 'New page') : kind === 'frame' ? T('新框架', 'New frame') : T('新全局块', 'New global block'),
      body: (
        <div>
          {lang ? <div class='cms-hint' style='padding:0 10px 8px'>{T(`访问 /${lang}${copyOf?.path === '/' ? '' : copyOf?.path || ''} 时显示这个副本，而不是用逐字翻译的原页面。适合内容很多的页面。`, `/${lang}${copyOf?.path === '/' ? '' : copyOf?.path || ''} shows this copy instead of the texts of the page in ${lang}: for pages with much content.`)}</div> : null}
          <Row label='id' hint={T('字母、数字、- _ .', 'Letters, digits, - _ .')}>
            <input class='cms-input cms-code' value={id} onInput={(e: any) => (id = e.target.value)} ref={(el: any) => setTimeout(() => el?.focus(), 30)} />
          </Row>
          {kind === 'page' && !lang ? (
            <Row label={T('地址', 'Path')} hint='/about  /news/:id'>
              <input class='cms-input cms-code' value={path} onInput={(e: any) => (path = e.target.value)} />
            </Row>
          ) : null}
          <Row label={T('标题', 'Title')}>
            <input class='cms-input' value={title} onInput={(e: any) => (title = e.target.value)} />
          </Row>
          {templates.length > 1 ? (
            <>
              <div class='cms-cat' style='padding:8px 10px 4px'>{T('从这里开始', 'Start with')}</div>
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
          setErr(T('id 只能有字母、数字、- _ .（语言副本：en:home）', 'The id may have letters, digits, - _ . (a copy for a language: en:home)'));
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
      okText: T('建立并打开', 'Make and open'),
    });
  };

  return (
    <div css={panelCss} class='cms-pages'>
      <div class='cms-line' style='padding:10px;gap:8px;flex-wrap:wrap'>
        <button class='cms-btn primary' onClick={() => create('page')}>+ {T('页面', 'Page')}</button>
        <button class='cms-btn' onClick={() => create('frame')}>+ {T('框架', 'Frame')}</button>
        <button class='cms-btn' onClick={() => create('global')}>+ {T('全局块', 'Global block')}</button>
        <span class='cms-grow'></span>
        <input class='cms-input' style='max-width:220px' placeholder={T('搜索…', 'Search…')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} />
        <button class='cms-btn' onClick={() => openMediaLibrary()}>{T('媒体库', 'Media')}</button>
        <button class='cms-btn' onClick={() => openSiteSettingsFor(site, async (s) => setSite(s))}>{T('网站设置', 'Site settings')}</button>
        <button class='cms-btn' onClick={() => void reload()}>↻</button>
      </div>
      <div class='cms-error' style='padding:0 10px'>{error}</div>
      {() =>
        KINDS.map((k) => {
          const list = pages().filter((x) => x.kind === k.kind && (!q() || `${x.id} ${x.path} ${x.title}`.toLowerCase().includes(q())));
          return (
            <div style='padding:0 10px 16px'>
              <div class='cms-kind'>
                <b>{k.label()}</b> <span class='cms-hint'>{k.hint()}</span>
              </div>
              {list.length ? (
                <table class='cms-table'>
                  {list.map((x) => (
                    <tr>
                      <td style='width:30%'>
                        <a class='cms-link' onClick={() => design(x.id)}>{x.title || x.id}</a>
                        <div class='cms-hint cms-code'>{x.id}</div>
                      </td>
                      <td class='cms-code'>{x.path || ''}</td>
                      <td>
                        {status(x)}
                        {schedules()
                          .filter((s) => s.page_id === x.id)
                          .map((s) => (
                            <div style='margin-top:3px'>
                              <span class={`cms-sched${scheduleOld(s, x.rev) ? ' old' : ''}`} title={scheduleOld(s, x.rev) ? T(`到时发布的是版本 ${s.rev}，之后的修改不在里面`, `Revision ${s.rev} is published then: later changes are not in it`) : s.created_by} onClick={() => schedule(x, s.action)}>
                                {scheduleText(s)}
                              </span>
                            </div>
                          ))}
                      </td>
                      <td class='cms-hint'>{when(x.updated_at)} · {x.updated_by}</td>
                      <td style='text-align:right;white-space:nowrap'>
                        <button class='cms-btn small primary' onClick={() => design(x.id)}>{T('设计', 'Design')}</button>{' '}
                        {x.kind === 'page' && x.pub_rev && x.path && !x.path.includes(':') ? <a class='cms-btn small' href={x.path} target='_blank'>↗</a> : null}{' '}
                        {x.pub_rev !== x.rev ? <button class='cms-btn small' onClick={() => act('admin/page/publish', { id: x.id })}>{T('发布', 'Publish')}</button> : null}{' '}
                        {x.pub_rev ? <button class='cms-btn small' onClick={() => act('admin/page/unpublish', { id: x.id }, T('取消发布？访客将看不到它。', 'Take it back? Visitors will not see it.'))}>{T('取消发布', 'Unpublish')}</button> : null}{' '}
                        <select class='cms-input' style='width:auto;height:24px;display:inline-block;font-size:12px' onChange={(e: any) => {
                          const v = e.target.value;
                          e.target.value = '';
                          if (v === 'copy') create(x.kind, x);
                          else if (v === 'publish-at' || v === 'unpublish-at') schedule(x, v === 'publish-at' ? 'publish' : 'unpublish');
                          else if (v === 'delete') void act('admin/page/delete', { id: x.id }, T(`删除 ${x.id}？`, `Delete ${x.id}?`));
                          else if (v.startsWith('lang:')) create(x.kind, x, v.slice(5));
                        }}>
                          <option value=''>⋯</option>
                          <option value='publish-at'>{T('定时发布…', 'Publish at a time…')}</option>
                          {x.pub_rev || schedules().some((s) => s.page_id === x.id && s.action === 'publish') ? <option value='unpublish-at'>{T('定时下线…', 'Take offline at a time…')}</option> : null}
                          <option value='copy'>{T('复制', 'Copy')}</option>
                          {x.kind === 'page' && !x.id.includes(':') ? site().langs.slice(1).map((l: string) => <option value={`lang:${l}`}>{T(`${l} 语言副本`, `Copy for ${l}`)}</option>) : null}
                          <option value='delete'>{T('删除', 'Delete')}</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </table>
              ) : (
                <div class='cms-hint' style='padding:8px 0'>{T('还没有。', 'None yet.')}</div>
              )}
            </div>
          );
        })
      }
      <ModalHost />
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
