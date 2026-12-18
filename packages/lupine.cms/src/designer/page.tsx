/** @jsxImportSource lupine.web */
// The designer of one document: the toolbar (language, width, theme, undo, preview, saving, publishing), the blocks and
// the layers on the left, the page in the middle (an iframe: the canvas, the site's own renderer), the panels of the
// selected node on the right, and the path of the selection at the bottom.

import { createEffect, createMemo, createSignal, onCleanup, onMount, untrack } from 'lupine.web';
import { labelOf } from '../blocks/registry';
import { Breakpoint, BREAKPOINT_WIDTHS } from '../shared/model';
import { find } from '../shared/tree';
import { EventsPanel } from './events';
import { Layers, Palette } from './left';
import { ContentPanel, PagePanel } from './panels';
import {
  attachCanvas, call, ds, insertBlock, isCanvasMessage, keyAction, scrollTo, stopViewing, viewRevision, Viewing, load, loadCollections, loadPages, onCanvasMessage, publish, redo, refreshInfo, save, Schedule, select, setCanvasScale, setCanvasUi, setLang, setPreview, setTheme, undo,
} from './store';
import { openSchedule, scheduleOld, scheduleText } from './schedule';
import { setKnownPaths } from './fields';
import { StylePanel } from './style-panel';
import { when } from './pages';
import { closeModal, designerCss, designerLang, MenuHost, MenuItem, ModalHost, openMenu, openModal, SvgIcon, T, Tabs } from './ui';
import { openNodeMenu } from './node-menu';
import { mediaUrl, uploadMedia } from './media';
import * as icons from 'lupine.core/icons';

export interface DesignerOptions {
  /** the page of the canvas (an entry of the app with startCanvas()) */
  canvasUrl?: string;
  /** where "back" goes: the list of the pages */
  backUrl?: string;
  /** the address of the designer itself (?id= is added) */
  designUrl?: string;
}

const ic = (i: { readonly [name: string]: string }) => Object.values(i)[0];

const VIEWS: { bp: Breakpoint; icon: string; label: () => string }[] = [
  { bp: 'base', icon: ic(icons.smartphone), label: () => T('手机', 'Phone') },
  { bp: 'mobileAbove', icon: ic(icons.tablet), label: () => T('平板', 'Tablet') },
  { bp: 'tabletAbove', icon: ic(icons.laptop), label: () => T('电脑', 'Laptop') },
  { bp: 'desktopAbove', icon: ic(icons.monitor), label: () => T('宽屏', 'Wide') },
];

const STATE_TEXT: { [s: string]: () => string } = {
  saved: () => T('已保存', 'Saved'),
  dirty: () => T('未保存…', 'Changed…'),
  saving: () => T('保存中…', 'Saving…'),
  error: () => T('不能保存', 'Not saved'),
  conflict: () => T('有冲突', 'Conflict'),
};

const inField = (e: any) => {
  const t = e.target;
  const tag = (t?.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable;
};

export const DesignerPage = (p: { id: string } & DesignerOptions) => {
  const canvasUrl = p.canvasUrl || '/cms-canvas';
  const backUrl = p.backUrl || '/admin';
  const designUrl = p.designUrl || location.pathname;
  const [left, setLeft] = createSignal<'blocks' | 'layers'>('blocks');
  const [right, setRight] = createSignal<'content' | 'style' | 'events'>('content');
  const [view, setView] = createSignal<Breakpoint>('desktopAbove');
  const [dark, setDark] = createSignal(false);
  // x-ray: an outline around every block (to see the empty boxes and where each one ends)
  const [xray, setXray] = createSignal(localStorage.getItem('cms-xray') === '1');
  const [stage, setStage] = createSignal({ w: 900, h: 600 });
  const [loaded, setLoaded] = createSignal<'loading' | 'ok' | 'failed'>('loading');
  const [toast, setToast] = createSignal('');
  let stageEl: any;
  let frameEl: HTMLIFrameElement | undefined;

  // the page at its width, smaller when the stage is narrower
  const size = createMemo(() => {
    const width = BREAKPOINT_WIDTHS[view()];
    const s = stage();
    const scale = Math.min(1, (s.w - 32) / width);
    const height = Math.max(300, (s.h - 32) / scale);
    return { width, height, scale };
  });

  createEffect(() => setCanvasScale(size().scale));
  createEffect(() => setCanvasUi(designerLang(), xray()));

  const edit = (id: string) => {
    setRight('content');
    const n = find(ds.doc()!.root, id)?.node;
    const primary = n && ds.schemas()[n.type]?.primary;
    if (!primary) return;
    setTimeout(() => {
      const el: any = document.querySelector(`.cms-right [data-field="${primary}"] input, .cms-right [data-field="${primary}"] textarea`);
      el?.focus();
      el?.select?.();
    }, 80);
  };
  const onKey = (k: { key: string; meta: boolean; shift: boolean; alt: boolean }) => {
    // a revision is shown: nothing changes; Escape goes back to the draft
    if (ds.viewing()) return k.key === 'Escape' ? stopViewing() : undefined;
    if (k.key === 'Enter' && ds.selected()[0]) return edit(ds.selected()[0]);
    keyAction(k);
  };

  onMount(() => {
    void (async () => {
      const ok = await load(p.id);
      setLoaded(ok ? 'ok' : 'failed');
      if (ok) document.title = `${ds.page()?.title || p.id} · CMS`;
      if (await loadPages()) setKnownPaths(ds.pages().filter((x) => x.kind === 'page' && x.path).map((x) => x.path));
      await loadCollections();
    })();
    // the collections may be changed in their own tab
    window.addEventListener('focus', () => void loadCollections());
    window.addEventListener('message', (e) => {
      if (isCanvasMessage(e))
        onCanvasMessage(e.data, {
          edit,
          key: onKey,
          // the point in the canvas, in the designer's window (the canvas is shown smaller)
          // pictures dropped on the page: each uploaded, then an Image block where they were dropped
          files: async (m) => {
            let at = m.index;
            for (const file of m.files) {
              ds.setMessage(`${T('上传中', 'Uploading')} ${file.name}…`);
              const r = await uploadMedia(file);
              if (typeof r === 'string') {
                ds.setMessage(r);
                continue;
              }
              insertBlock('Image', { parent: m.parent, slot: m.slot, index: at++ }, { type: 'Image', props: { src: mediaUrl(r.name), alt: '' } });
              ds.setMessage(T('已上传', 'Uploaded'));
            }
          },
          menu: (m) => {
            const r = frameEl?.getBoundingClientRect();
            if (r) openNodeMenu(m.id, r.left + m.x * size().scale, r.top + m.y * size().scale);
          },
        });
    });
    window.addEventListener('keydown', (e) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save();
        return;
      }
      if (inField(e) || document.querySelector('.cms-modal-mask')) return;
      const keys = ['Delete', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Enter'];
      if (keys.includes(e.key) || (meta && ['z', 'y', 'd', 'c', 'v', 'x', 'g'].includes(e.key.toLowerCase()))) {
        e.preventDefault();
        onKey({ key: e.key, meta, shift: e.shiftKey, alt: e.altKey });
      }
    });
    window.addEventListener('beforeunload', (e) => {
      if (ds.saveState() === 'dirty' || ds.saveState() === 'saving') {
        void save();
        e.preventDefault();
      }
    });
    const measure = () => stageEl && setStage({ w: stageEl.clientWidth, h: stageEl.clientHeight });
    new ResizeObserver(measure).observe(stageEl);
    measure();
  });

  // a message of the store: shown for a moment
  createEffect(() => {
    const m = ds.message();
    if (!m) return;
    untrack(() => setToast(m));
    setTimeout(() => {
      if (untrack(toast) === m) setToast('');
      ds.setMessage('');
    }, 3500);
  });

  const selectedId = createMemo(() => ds.selected()[0] || null);
  const crumbs = createMemo(() => {
    const d = ds.doc();
    const id = selectedId();
    if (!d || !id) return '';
    const f = find(d.root, id);
    if (!f) return '';
    // (the root is "Page" at the start)
    return [...f.path, f.node].slice(1).map((n) => `${n.id}\t${n.type === '$ref' ? `◆ ${n.ref}` : n.name || labelOf(ds.schemas()[n.type]?.label, designerLang()) || n.type}`).join('\n');
  });

  const problemsText = () => {
    const list = ds.problems();
    const errors = list.filter((x) => x.level === 'error').length;
    return { errors, warnings: list.length - errors };
  };
  const showProblems = () =>
    openModal({
      title: T('检查结果', 'Problems'),
      body: (
        <div class='cms-problems'>
          {ds.problems().length
            ? ds.problems().map((x) => (
                <div class={`cms-problem ${x.level}`} onClick={() => (x.node ? select([x.node]) : null)}>
                  {x.level === 'error' ? '✖' : '⚠'} {x.message} {x.node ? <span class='cms-hint'>({x.node}{x.field ? `.${x.field}` : ''})</span> : null}
                </div>
              ))
            : T('没有问题。', 'No problems.')}
        </div>
      ),
    });
  const revertTo = async (rev: number) => {
    if (!(await save()) && ds.saveState() !== 'saved') return;
    const rr = await call('admin/page/revert', { id: p.id, rev });
    if (rr.status !== 'ok') return ds.setMessage(rr.message || rr.code);
    await load(p.id);
    closeModal();
    ds.setMessage(T(`已恢复到版本 ${rev}`, `Back to revision ${rev}`));
  };

  // the changes since the revision that is shown: a menu; a press shows the node (when the revision has it)
  const CHANGE_SIGN: { [kind: string]: string } = { added: '+', removed: '−', changed: '~', moved: '↕' };
  const PART_NAMES: { [part: string]: () => string } = {
    style: () => T('样式', 'style'), events: () => T('事件', 'events'), visible: () => T('按宽度显示', 'widths'), when: () => T('显示条件', 'condition'),
    hidden: () => T('隐藏', 'hidden'), locked: () => T('锁定', 'locked'), name: () => T('名字', 'name'), ref: () => T('全局块', 'global block'),
    overrides: () => T('修改的内容', 'overrides'), meta: () => T('标题和描述', 'title, description'), path: () => T('地址', 'path'), frame: () => T('框架', 'frame'),
    access: () => T('谁能看', 'access'), data: () => T('数据', 'data'), exposed: () => T('可修改的内容', 'exposed'), type: () => T('类型', 'type'), place: () => T('位置', 'place'),
  };
  const partName = (type: string, part: string) => {
    if (!part.startsWith('props.')) return PART_NAMES[part]?.() || part;
    const f = ds.schemas()[type]?.fields.find((x) => x.name === part.slice(6));
    return (f && labelOf(f.label, designerLang())) || part.slice(6);
  };
  const showChanges = (e: any, v: Viewing) => {
    const r = e.currentTarget.getBoundingClientRect();
    const items: MenuItem[] = v.changes.slice(0, 40).map((c) => ({
      label: `${CHANGE_SIGN[c.kind]} ${c.id ? c.name || labelOf(ds.schemas()[c.type]?.label, designerLang()) || c.type : T('页面设置', 'Page settings')}`,
      keys: c.kind === 'changed' ? (c.what || []).map((w) => partName(c.type, w)).join(', ') : c.kind === 'added' ? T('新加的', 'new') : c.kind === 'removed' ? T('删掉了', 'removed') : T('移动了', 'moved'),
      disabled: !c.id || c.kind === 'added',
      onClick: () => scrollTo(c.id),
    }));
    if (v.changes.length > 40) items.push({ label: `… ${v.changes.length - 40}`, onClick: () => undefined, disabled: true });
    openMenu(r.left, r.bottom + 4, items);
  };

  const showHistory = async () => {
    const r = await call(`admin/revisions?id=${encodeURIComponent(p.id)}`);
    if (r.status !== 'ok') return ds.setMessage(r.message || r.code);
    openModal({
      title: T('历史版本', 'Revisions'),
      wide: true,
      body: (
        <table class='cms-table'>
          <tr><th>#</th><th>{T('时间', 'When')}</th><th>{T('谁', 'Who')}</th><th></th><th></th></tr>
          {r.revisions.map((x: any) => (
            <tr>
              <td>{x.rev}</td>
              <td>{when(x.created_at)}</td>
              <td>{x.created_by}</td>
              <td>{x.published ? T('已发布', 'Published') : ''} {x.note || ''}</td>
              <td style='white-space:nowrap'>
                <button class='cms-btn small' onClick={() => {
                  closeModal();
                  void viewRevision(x.rev, { at: x.created_at, by: x.created_by });
                }}>{T('查看', 'View')}</button>{' '}
                <button class='cms-btn small' onClick={() => void revertTo(x.rev)}>{T('恢复', 'Restore')}</button>
              </td>
            </tr>
          ))}
        </table>
      ),
    });
  };

  // at a time: publish (a copy of the draft, saved first) or take offline
  const schedule = (action: Schedule['action']) =>
    openSchedule({
      id: p.id,
      action,
      schedules: ds.schedules(),
      rev: () => ds.page()?.rev,
      before: async () => ds.saveState() === 'saved' || (await save()),
      done: (list) => {
        ds.setSchedules(list);
        ds.setMessage(T('时间定好了', 'Scheduled'));
      },
    });
  const unschedule = async (action: Schedule['action']) => {
    const r = await call('admin/page/unschedule', { id: p.id, action });
    if (r.status !== 'ok') return ds.setMessage(r.message || r.code);
    ds.setSchedules(r.schedules);
  };
  const publishMenu = (e: any) => {
    const r = e.currentTarget.getBoundingClientRect();
    const pub = ds.schedules().find((x) => x.action === 'publish');
    const off = ds.schedules().find((x) => x.action === 'unpublish');
    const items: MenuItem[] = [
      { label: T('定时发布…', 'Publish at a time…'), keys: pub ? when(pub.at) : undefined, onClick: () => schedule('publish') },
      { label: T('定时下线…', 'Take offline at a time…'), keys: off ? when(off.at) : undefined, disabled: !ds.page()?.isPublished && !pub, onClick: () => schedule('unpublish') },
    ];
    if (pub || off) items.push(null);
    if (pub) items.push({ label: T('取消定时发布', 'Cancel publishing'), onClick: () => void unschedule('publish') });
    if (off) items.push({ label: T('取消定时下线', 'Cancel going offline'), onClick: () => void unschedule('unpublish') });
    openMenu(r.right - 220, r.bottom + 4, items);
  };
  // a time that came while this is open: what is published now
  const timer = setInterval(() => {
    if (ds.schedules().some((x) => Date.parse(x.at) <= Date.now() - 5000)) void refreshInfo();
  }, 20000);
  onCleanup(() => clearInterval(timer));

  const open = () => {
    const d = ds.doc();
    if (d?.kind === 'page' && d.path && !d.path.includes(':') && !d.path.includes('*')) window.open(d.path, '_blank');
  };

  return (
    <div css={designerCss} class='cms-designer'>
      <div class='cms-top'>
        <a class='cms-btn' href={backUrl} title={T('返回页面列表', 'Back to the pages')}>
          <SvgIcon path={ic(icons.arrowLeft)} />
        </a>
        <div style='display:flex;flex-direction:column;min-width:0'>
          <span class='title'>{() => (ds.page()?.title ? `${ds.page()!.title}` : p.id)}</span>
          <span class='sub'>{() => `${ds.doc()?.kind === 'page' ? ds.doc()?.path || T('（无地址）', '(no path)') : ds.doc()?.kind === 'frame' ? T('框架', 'Frame') : T('全局块', 'Global block')} · ${p.id}`}</span>
        </div>
        <span class='cms-grow'></span>
        {() =>
          ds.site().langs.length > 1 ? (
            <div class='cms-seg' title={T('编辑哪种语言的文字', 'The language of the texts being edited')}>
              {ds.site().langs.map((l) => (
                <button class={() => (ds.lang() === l ? 'on' : '')} onClick={() => setLang(l)}>{ds.site().langNames?.[l] || l}</button>
              ))}
            </div>
          ) : null
        }
        <div class='cms-seg' title={T('页面显示的宽度', 'The width the page is shown at')}>
          {VIEWS.map((v) => (
            <button class={() => (view() === v.bp ? 'on' : '')} title={`${v.label()} ${BREAKPOINT_WIDTHS[v.bp]}px`} onClick={() => setView(v.bp)}>
              <SvgIcon path={v.icon} />
            </button>
          ))}
        </div>
        <span class='cms-hint' style='min-width:64px'>{() => `${BREAKPOINT_WIDTHS[view()]}px${size().scale < 1 ? ` · ${Math.round(size().scale * 100)}%` : ''}`}</span>
        <button class='cms-btn' title={T('浅色 / 深色', 'Light / dark')} onClick={() => (setDark(!dark()), setTheme(dark() ? 'dark' : 'light'))}>
          {() => <SvgIcon path={ic(dark() ? icons.moon : icons.sun)} />}
        </button>
        <button class='cms-btn' title={T('撤销 ⌘Z', 'Undo ⌘Z')} disabled={() => !ds.canUndo() || !!ds.viewing()} onClick={undo}><SvgIcon path={ic(icons.undo)} /></button>
        <button class='cms-btn' title={T('重做 ⇧⌘Z', 'Redo ⇧⌘Z')} disabled={() => !ds.canRedo() || !!ds.viewing()} onClick={redo}><SvgIcon path={ic(icons.redo)} /></button>
        <button class={() => `cms-btn${xray() ? ' on' : ''}`} title={T('透视：给每个块画上虚线框', 'X-ray: an outline around every block')} onClick={() => (setXray(!xray()), localStorage.setItem('cms-xray', xray() ? '1' : '0'))}>
          <SvgIcon path={ic(icons.squareDashed)} />
        </button>
        <button class={() => `cms-btn${ds.preview() ? ' on' : ''}`} title={T('预览：页面可以点击', 'Preview: the page works')} onClick={() => setPreview(!ds.preview())}>
          <SvgIcon path={ic(icons.eye)} /> {T('预览', 'Preview')}
        </button>
        <button class='cms-btn' title={T('历史版本', 'Revisions')} onClick={showHistory}><SvgIcon path={ic(icons.history)} /></button>
        <span class='cms-grow'></span>
        {() => {
          const pr = problemsText();
          return pr.errors || pr.warnings ? (
            <button class='cms-btn' style={pr.errors ? 'color:#d1242f' : 'color:#9a6700'} onClick={showProblems}>
              {pr.errors ? `✖ ${pr.errors}` : ''} {pr.warnings ? `⚠ ${pr.warnings}` : ''}
            </button>
          ) : null;
        }}
        <span class={() => `cms-state ${ds.saveState()}`}>{() => STATE_TEXT[ds.saveState()]()}</span>
        <button class='cms-btn' disabled={() => ds.saveState() === 'saved' || ds.saveState() === 'saving'} onClick={() => void save()}>{T('保存', 'Save')}</button>
        {() =>
          ds.schedules().map((s) => (
            <button
              class={`cms-sched${scheduleOld(s, ds.page()?.rev || 0) ? ' old' : ''}`}
              data-testid={`cms-sched-${s.action}`}
              title={scheduleOld(s, ds.page()?.rev || 0) ? T(`到时发布的是版本 ${s.rev}，之后的修改不在里面（点这里再定一次）`, `Revision ${s.rev} is published then: later changes are not in it (press to set it again)`) : `${s.created_by}${s.note ? ' · ' + s.note : ''}`}
              onClick={() => schedule(s.action)}
            >
              {scheduleText(s)}
            </button>
          ))
        }
        <button class='cms-btn primary cms-main-btn' onClick={() => void publish()} title={() => (ds.page()?.changed || !ds.page()?.isPublished ? T('发布后访客才能看到', 'Visitors see it once it is published') : T('已发布', 'Published'))}>
          {() => (ds.page()?.isPublished && !ds.page()?.changed && ds.saveState() === 'saved' ? T('已发布', 'Published') : T('发布', 'Publish'))}
        </button>
        <button class='cms-btn primary cms-split' data-testid='cms-publish-more' title={T('定时发布、定时下线', 'Publish or take offline at a time')} onClick={publishMenu}>▾</button>
        {() => (ds.doc()?.kind === 'page' && ds.page()?.isPublished ? <button class='cms-btn' title={T('打开已发布的页面', 'Open the published page')} onClick={open}>↗</button> : null)}
      </div>
      {() => {
        const v = ds.viewing();
        if (!v) return null;
        return (
          <div class='cms-viewing'>
            <b>{T(`正在看版本 ${v.rev}`, `Revision ${v.rev}`)}</b>
            <span class='cms-hint'>{when(v.at)} · {v.by}</span>
            <span>{v.changes.length ? T(`之后改了 ${v.changes.length} 处`, `${v.changes.length} changes since`) : T('和现在的一样', 'The same as now')}</span>
            {v.changes.length ? <button class='cms-btn small' onClick={(e: any) => showChanges(e, v)}>{T('看变化', 'Changes')} ▾</button> : null}
            <span class='cms-grow'></span>
            <button class='cms-btn small primary' onClick={() => void revertTo(v.rev)}>{T('恢复这个版本', 'Restore this one')}</button>
            <button class='cms-btn small' onClick={stopViewing}>{T('回到现在的', 'Back to now')}</button>
          </div>
        );
      }}
      <div class={() => (ds.viewing() ? 'cms-main viewing' : 'cms-main')}>
        <div class='cms-left'>
          <Tabs tabs={[{ key: 'blocks', label: () => T('添加', 'Add') }, { key: 'layers', label: () => T('图层', 'Layers') }]} active={left} onChange={(k) => setLeft(k as any)} />
          <div class='cms-scroll'>{() => (left() === 'blocks' ? <Palette /> : <Layers />)}</div>
        </div>
        <div class='cms-stage' ref={(el: any) => (stageEl = el)} onClick={(e: any) => e.target === e.currentTarget && select([])}>
          {() =>
            loaded() === 'failed' ? (
              <div class='cms-empty'>{T('打不开这个页面：', 'This page could not be opened: ')}{p.id}</div>
            ) : null
          }
          {/* not opened: the message alone (the frame stays, hidden: the canvas keeps its connection) */}
          <div class='cms-frame-wrap' style={() => `width:${size().width * size().scale}px;height:${size().height * size().scale}px${loaded() === 'failed' ? ';display:none' : ''}`}>
            <div class='cms-frame-box' style={() => `width:${size().width}px;height:${size().height}px;transform:scale(${size().scale})`}>
              <iframe src={canvasUrl} ref={(el: any) => ((frameEl = el), attachCanvas(el.contentWindow))} title='canvas'></iframe>
            </div>
          </div>
        </div>
        <div class='cms-right'>
          <Tabs
            tabs={[{ key: 'content', label: () => T('内容', 'Content') }, { key: 'style', label: () => T('样式', 'Style') }, { key: 'events', label: () => T('事件', 'Events') }]}
            active={right} onChange={(k) => setRight(k as any)}
          />
          <div class='cms-scroll'>
            {() => {
              const id = selectedId();
              const tab = right();
              ds.schemas();
              loaded();
              return untrack(() => {
                if (!ds.doc()) return null;
                if (!id) return tab === 'content' ? <PagePanel /> : <div class='cms-empty'>{T('选择页面上的一个元素', 'Select something on the page')}</div>;
                return tab === 'content' ? <ContentPanel id={id} /> : tab === 'style' ? <StylePanel id={id} /> : <EventsPanel id={id} />;
              });
            }}
          </div>
        </div>
      </div>
      <div class='cms-crumbs'>
        <a onClick={() => select([])} class={() => (selectedId() ? '' : 'last')}>{T('页面', 'Page')}</a>
        {() =>
          crumbs()
            .split('\n')
            .filter(Boolean)
            .map((line, i, all) => {
              const [id, name] = line.split('\t');
              return (
                <>
                  <span class='cms-hint'>›</span>
                  <a class={i === all.length - 1 ? 'last' : ''} onClick={() => select([id])}>{name}</a>
                </>
              );
            })
        }
        <span class='cms-grow'></span>
        <span class='cms-hint'>{() => (ds.selected().length > 1 ? T(`已选 ${ds.selected().length} 个`, `${ds.selected().length} selected`) : '')}</span>
      </div>
      {() => (toast() ? <div class='cms-toast'>{toast()}</div> : null)}
      <ModalHost />
      <MenuHost />
    </div>
  );
};

