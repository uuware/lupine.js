/** @jsxImportSource lupine.web */
// The designer of one document: the toolbar (language, width, theme, undo, preview, saving, publishing), the blocks and
// the layers on the left, the page in the middle (an iframe: the canvas, the site's own renderer), the panels of the
// selected node on the right, and the path of the selection at the bottom.

import { createEffect, createMemo, createSignal, onCleanup, onMount, untrack } from 'lupine.web';
import { labelOf } from '../blocks/registry';
import { Breakpoint, BREAKPOINT_WIDTHS, DocKind } from '../shared/model';
import { ID_PATTERN } from '../shared/routes';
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
import { closeModal, designerCss, designerLang, MenuHost, MenuItem, ModalHost, openMenu, openModal, Row, SvgIcon, T, Tabs } from './ui';
import { openNodeMenu } from './node-menu';
import { mediaUrl, uploadMedia } from './media';
import * as icons from 'lupine.core/icons';
import { themePref, themes } from 'lupine.native.components';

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
  { bp: 'base', icon: ic(icons.smartphone), label: () => T('editor.phone', 'Phone') },
  { bp: 'mobileAbove', icon: ic(icons.tablet), label: () => T('editor.tablet', 'Tablet') },
  { bp: 'tabletAbove', icon: ic(icons.laptop), label: () => T('editor.laptop', 'Laptop') },
  { bp: 'desktopAbove', icon: ic(icons.monitor), label: () => T('editor.wide', 'Wide') },
];

const STATE_TEXT: { [s: string]: () => string } = {
  saved: () => T('editor.saved', 'Saved'),
  dirty: () => T('editor.changed', 'Changed…'),
  saving: () => T('editor.saving', 'Saving…'),
  error: () => T('editor.notSaved', 'Not saved'),
  conflict: () => T('editor.conflict', 'Conflict'),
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
  // the canvas starts with the theme of the cookie (as the admin), 'system' as the browser: the button shows that one
  const startPref = themePref();
  const [dark, setDark] = createSignal(
    themes[startPref] ? themes[startPref].mode === 'dark' : startPref === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : document.documentElement.getAttribute('data-theme') === 'dark',
  );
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
              ds.setMessage(`${T('editor.uploading', 'Uploading')} ${file.name}…`);
              const r = await uploadMedia(file);
              if (typeof r === 'string') {
                ds.setMessage(r);
                continue;
              }
              insertBlock('Image', { parent: m.parent, slot: m.slot, index: at++ }, { type: 'Image', props: { src: mediaUrl(r.name), alt: '' } });
              ds.setMessage(T('editor.uploaded', 'Uploaded'));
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
      // to the copy of Save as: what is not saved went into it, this one stays as it was saved
      if (leaving) return;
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
  // its type: a block that becomes a global block ($ref, same id) gets the panel of a reference
  const selectedType = createMemo(() => {
    const id = selectedId();
    const d = ds.doc();
    return id && d ? find(d.root, id)?.node.type || '' : '';
  });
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
      title: T('editor.problems', 'Problems'),
      body: (
        <div class='cms-problems'>
          {ds.problems().length
            ? ds.problems().map((x) => (
                <div class={`cms-problem ${x.level}`} onClick={() => (x.node ? select([x.node]) : null)}>
                  {x.level === 'error' ? '✖' : '⚠'} {x.message} {x.node ? <span class='cms-hint'>({x.node}{x.field ? `.${x.field}` : ''})</span> : null}
                </div>
              ))
            : T('editor.noProblems', 'No problems.')}
        </div>
      ),
    });
  const revertTo = async (rev: number) => {
    if (!(await save()) && ds.saveState() !== 'saved') return;
    const rr = await call('admin/page/revert', { id: p.id, rev });
    if (rr.status !== 'ok') return ds.setMessage(rr.message || rr.code);
    await load(p.id);
    closeModal();
    ds.setMessage(T('editor.backToRevision', 'Back to revision {rev}', { rev }));
  };

  // the changes since the revision that is shown: a menu; a press shows the node (when the revision has it)
  const CHANGE_SIGN: { [kind: string]: string } = { added: '+', removed: '−', changed: '~', moved: '↕' };
  const PART_NAMES: { [part: string]: () => string } = {
    style: () => T('editor.style', 'style'), events: () => T('editor.events', 'events'), visible: () => T('editor.widths', 'widths'), when: () => T('editor.condition', 'condition'),
    hidden: () => T('editor.hidden', 'hidden'), locked: () => T('editor.locked', 'locked'), name: () => T('editor.name', 'name'), ref: () => T('editor.globalBlock', 'global block'),
    overrides: () => T('editor.overrides', 'overrides'), meta: () => T('editor.titleDescription', 'title, description'), path: () => T('editor.path', 'path'), frame: () => T('editor.frame', 'frame'),
    access: () => T('editor.access', 'access'), data: () => T('editor.data', 'data'), exposed: () => T('editor.exposed', 'exposed'), type: () => T('editor.type', 'type'), place: () => T('editor.place', 'place'),
  };
  const partName = (type: string, part: string) => {
    if (!part.startsWith('props.')) return PART_NAMES[part]?.() || part;
    const f = ds.schemas()[type]?.fields.find((x) => x.name === part.slice(6));
    return (f && labelOf(f.label, designerLang())) || part.slice(6);
  };
  const showChanges = (e: any, v: Viewing) => {
    const r = e.currentTarget.getBoundingClientRect();
    const items: MenuItem[] = v.changes.slice(0, 40).map((c) => ({
      label: `${CHANGE_SIGN[c.kind]} ${c.id ? c.name || labelOf(ds.schemas()[c.type]?.label, designerLang()) || c.type : T('editor.pageSettings', 'Page settings')}`,
      keys: c.kind === 'changed' ? (c.what || []).map((w) => partName(c.type, w)).join(', ') : c.kind === 'added' ? T('editor.new', 'new') : c.kind === 'removed' ? T('editor.removed', 'removed') : T('editor.moved', 'moved'),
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
      title: T('editor.revisions', 'Revisions'),
      wide: true,
      body: (
        <table class='cms-table'>
          <tr><th>#</th><th>{T('editor.when', 'When')}</th><th>{T('editor.who', 'Who')}</th><th></th><th></th></tr>
          {r.revisions.map((x: any) => (
            <tr>
              <td>{x.rev}</td>
              <td>{when(x.created_at)}</td>
              <td>{x.created_by}</td>
              <td>{x.published ? T('editor.published', 'Published') : ''} {x.note || ''}</td>
              <td style='white-space:nowrap'>
                <button class='cms-btn small' onClick={() => {
                  closeModal();
                  void viewRevision(x.rev, { at: x.created_at, by: x.created_by });
                }}>{T('editor.view', 'View')}</button>{' '}
                <button class='cms-btn small' onClick={() => void revertTo(x.rev)}>{T('editor.restore', 'Restore')}</button>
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
        ds.setMessage(T('editor.scheduled', 'Scheduled'));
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
      { label: T('editor.publishAtATime', 'Publish at a time…'), keys: pub ? when(pub.at) : undefined, onClick: () => schedule('publish') },
      { label: T('editor.takeOfflineAtA', 'Take offline at a time…'), keys: off ? when(off.at) : undefined, disabled: !ds.page()?.isPublished && !pub, onClick: () => schedule('unpublish') },
    ];
    if (pub || off) items.push(null);
    if (pub) items.push({ label: T('editor.cancelPublishing', 'Cancel publishing'), onClick: () => void unschedule('publish') });
    if (off) items.push({ label: T('editor.cancelGoingOffline', 'Cancel going offline'), onClick: () => void unschedule('unpublish') });
    openMenu(r.right - 220, r.bottom + 4, items);
  };
  // a time that came while this is open: what is published now
  const timer = setInterval(() => {
    if (ds.schedules().some((x) => Date.parse(x.at) <= Date.now() - 5000)) void refreshInfo();
  }, 20000);
  onCleanup(() => clearInterval(timer));

  // ---- Save as: a copy of the document as it is now (what is not saved too), of the same kind or another; the designer
  // then opens the copy (its kind: its title, panels, Slot …)
  let leaving = false;
  const saveAs = (kind: DocKind) => {
    const d = ds.doc();
    if (!d) return;
    const base = d.id.replace(/^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?:/, '');
    const other = kind !== d.kind;
    let id = other ? `${base}-${kind === 'global' ? 'block' : kind}` : `${base}-copy`;
    let path = kind !== 'page' ? '' : other ? `/${base}` : d.path ? `${d.path}-copy` : '';
    // the title as it is now (in the language being edited); the copy keeps all of its languages unless it is changed here
    const titleNow = labelOf(d.meta?.title as any, ds.lang()) || ds.page()?.title || '';
    let title = titleNow;
    const [err, setErr] = createSignal('');
    openModal({
      title: !other ? T('editor.saveAsTitle', 'Save {id} as', { id: d.id }) : kind === 'frame' ? T('pages.saveAsFrameTitle', 'Save {id} as a frame', { id: d.id }) : kind === 'global' ? T('pages.saveAsGlobalTitle', 'Save {id} as a global block', { id: d.id }) : T('pages.saveAsPageTitle', 'Save {id} as a page', { id: d.id }),
      body: (
        <div>
          <div class='cms-hint' style='padding:0 10px 8px'>
            {kind === 'frame' && other
              ? T('pages.asFrameHint', 'A copy of it as a frame: what is around pages. Where the pages go, a Slot is put (at the end, when it has none: move it where they go). Pages choose it in their Frame.')
              : kind === 'global' && other
                ? T('pages.asGlobalHint', 'A copy of what is in it as a global block: the pages put it in from the blocks (Global blocks); a change of it changes them all.')
                : ''}{' '}
            {T('editor.saveAsHint', 'The copy has what is not saved yet; this one stays as it was saved. The copy is opened here.')}
          </div>
          <Row label='id' hint={T('pages.lettersDigits', 'Letters, digits, - _ .')}>
            <input class='cms-input cms-code' value={id} onInput={(e: any) => (id = e.target.value)} ref={(el: any) => setTimeout(() => el?.select(), 30)} />
          </Row>
          {kind === 'page' ? (
            <Row label={T('pages.path', 'Path')} hint='/about  /news/:id'>
              <input class='cms-input cms-code' value={path} onInput={(e: any) => (path = e.target.value)} />
            </Row>
          ) : null}
          <Row label={T('pages.title', 'Title')}>
            <input class='cms-input' value={title} onInput={(e: any) => (title = e.target.value)} />
          </Row>
          <div class='cms-error' style='padding:0 10px'>{err}</div>
        </div>
      ),
      okText: T('editor.saveAndOpen', 'Save and open'),
      ok: async () => {
        if (!ID_PATTERN.test(id)) {
          setErr(T('pages.theIdMayHave', 'The id may have letters, digits, - _ . (a copy for a language: en:home)'));
          return false;
        }
        const r = await call('admin/page/create', { id, kind, title: title && title !== titleNow ? title : undefined, path: kind === 'page' ? path || undefined : undefined, copy: d, from: d.id });
        if (r.status !== 'ok') {
          setErr(r.message || r.code);
          return false;
        }
        leaving = true;
        location.href = `${designUrl}?id=${encodeURIComponent(id)}`;
      },
    });
  };
  const saveMenu = (e: any) => {
    const r = e.currentTarget.getBoundingClientRect();
    const kind = ds.doc()?.kind;
    if (!kind) return;
    const items: MenuItem[] = [{ label: T('editor.saveAs', 'Save as…'), onClick: () => saveAs(kind) }, null];
    if (kind !== 'frame') items.push({ label: T('pages.saveAsFrame', 'Save as a frame…'), onClick: () => saveAs('frame') });
    if (kind !== 'global') items.push({ label: T('pages.saveAsGlobal', 'Save as a global block…'), onClick: () => saveAs('global') });
    if (kind !== 'page') items.push({ label: T('editor.saveAsPage', 'Save as a page…'), onClick: () => saveAs('page') });
    openMenu(r.right - 220, r.bottom + 4, items);
  };

  const open = () => {
    const d = ds.doc();
    if (d?.kind === 'page' && d.path && !d.path.includes(':') && !d.path.includes('*')) window.open(d.path, '_blank');
  };

  return (
    <div css={designerCss} class='cms-designer'>
      <div class='cms-top'>
        <a class='cms-btn' href={backUrl} title={T('editor.backToThePages', 'Back to the pages')}>
          <SvgIcon path={ic(icons.arrowLeft)} />
        </a>
        <div style='display:flex;flex-direction:column;min-width:0'>
          <span class='title'>{() => (ds.page()?.title ? `${ds.page()!.title}` : p.id)}</span>
          <span class='sub'>
            {() => {
              // the kind once the document is there (not "Global block" while a page loads)
              const d = ds.doc();
              if (!d) return p.id;
              return `${d.kind === 'page' ? d.path || T('editor.noPath', '(no path)') : d.kind === 'frame' ? T('editor.frame2', 'Frame') : T('editor.globalBlock2', 'Global block')} · ${p.id}`;
            }}
          </span>
        </div>
        <span class='cms-grow'></span>
        {() =>
          ds.site().langs.length > 1 ? (
            <div class='cms-seg' title={T('editor.theLanguageOfThe', 'The language of the texts being edited')}>
              {ds.site().langs.map((l) => (
                <button class={() => (ds.lang() === l ? 'on' : '')} onClick={() => setLang(l)}>{ds.site().langNames?.[l] || l}</button>
              ))}
            </div>
          ) : null
        }
        <div class='cms-seg' title={T('editor.theWidthThePage', 'The width the page is shown at')}>
          {VIEWS.map((v) => (
            <button class={() => (view() === v.bp ? 'on' : '')} title={`${v.label()} ${BREAKPOINT_WIDTHS[v.bp]}px`} onClick={() => setView(v.bp)}>
              <SvgIcon path={v.icon} />
            </button>
          ))}
        </div>
        <span class='cms-hint' style='min-width:64px'>{() => `${BREAKPOINT_WIDTHS[view()]}px${size().scale < 1 ? ` · ${Math.round(size().scale * 100)}%` : ''}`}</span>
        <button class='cms-btn' title={T('editor.lightDark', 'Light / dark')} onClick={() => (setDark(!dark()), setTheme(dark() ? 'dark' : 'light'))}>
          {() => <SvgIcon path={ic(dark() ? icons.moon : icons.sun)} />}
        </button>
        <button class='cms-btn' title={T('editor.undoZ', 'Undo ⌘Z')} disabled={() => !ds.canUndo() || !!ds.viewing()} onClick={undo}><SvgIcon path={ic(icons.undo)} /></button>
        <button class='cms-btn' title={T('editor.redoZ', 'Redo ⇧⌘Z')} disabled={() => !ds.canRedo() || !!ds.viewing()} onClick={redo}><SvgIcon path={ic(icons.redo)} /></button>
        <button class={() => `cms-btn${xray() ? ' on' : ''}`} title={T('editor.xRayAnOutline', 'X-ray: an outline around every block')} onClick={() => (setXray(!xray()), localStorage.setItem('cms-xray', xray() ? '1' : '0'))}>
          <SvgIcon path={ic(icons.squareDashed)} />
        </button>
        <button class={() => `cms-btn${ds.preview() ? ' on' : ''}`} title={T('editor.previewThePageWorks', 'Preview: the page works')} onClick={() => setPreview(!ds.preview())}>
          <SvgIcon path={ic(icons.eye)} /> {T('editor.preview', 'Preview')}
        </button>
        <button class='cms-btn' title={T('editor.revisions', 'Revisions')} onClick={showHistory}><SvgIcon path={ic(icons.history)} /></button>
        <span class='cms-grow'></span>
        {() => {
          const pr = problemsText();
          return pr.errors || pr.warnings ? (
            <button class='cms-btn' style={pr.errors ? 'color:var(--cms-red)' : 'color:var(--cms-yellow)'} onClick={showProblems}>
              {pr.errors ? `✖ ${pr.errors}` : ''} {pr.warnings ? `⚠ ${pr.warnings}` : ''}
            </button>
          ) : null;
        }}
        <span class={() => `cms-state ${ds.saveState()}`}>{() => STATE_TEXT[ds.saveState()]()}</span>
        <button class='cms-btn cms-main-btn' data-testid='cms-save' disabled={() => ds.saveState() === 'saved' || ds.saveState() === 'saving'} onClick={() => void save()}>{T('editor.save', 'Save')}</button>
        <button class='cms-btn cms-split' data-testid='cms-save-more' title={T('editor.saveAsMenu', 'Save as a copy, a frame or a global block')} disabled={() => !ds.doc() || !!ds.viewing()} onClick={saveMenu}>▾</button>
        {() =>
          ds.schedules().map((s) => (
            <button
              class={`cms-sched${scheduleOld(s, ds.page()?.rev || 0) ? ' old' : ''}`}
              data-testid={`cms-sched-${s.action}`}
              title={scheduleOld(s, ds.page()?.rev || 0) ? T('editor.revisionThen', 'Revision {rev} is published then: later changes are not in it (press to set it again)', { rev: s.rev }) : `${s.created_by}${s.note ? ' · ' + s.note : ''}`}
              onClick={() => schedule(s.action)}
            >
              {scheduleText(s)}
            </button>
          ))
        }
        <button class='cms-btn primary cms-main-btn' onClick={() => void publish()} title={() => (ds.page()?.changed || !ds.page()?.isPublished ? T('editor.visitorsSeeItOnce', 'Visitors see it once it is published') : T('editor.published', 'Published'))}>
          {() => (ds.page()?.isPublished && !ds.page()?.changed && ds.saveState() === 'saved' ? T('editor.published', 'Published') : T('editor.publish', 'Publish'))}
        </button>
        <button class='cms-btn primary cms-split' data-testid='cms-publish-more' title={T('editor.publishOrTakeOffline', 'Publish or take offline at a time')} onClick={publishMenu}>▾</button>
        {() => (ds.doc()?.kind === 'page' && ds.page()?.isPublished ? <button class='cms-btn' title={T('editor.openThePublishedPage', 'Open the published page')} onClick={open}>↗</button> : null)}
      </div>
      {() => {
        const v = ds.viewing();
        if (!v) return null;
        return (
          <div class='cms-viewing'>
            <b>{T('editor.revision', 'Revision {rev}', { rev: v.rev })}</b>
            <span class='cms-hint'>{when(v.at)} · {v.by}</span>
            <span>{v.changes.length ? T('editor.changesSince', '{n} changes since', { n: v.changes.length }) : T('editor.theSameAsNow', 'The same as now')}</span>
            {v.changes.length ? <button class='cms-btn small' onClick={(e: any) => showChanges(e, v)}>{T('editor.changes', 'Changes')} ▾</button> : null}
            <span class='cms-grow'></span>
            <button class='cms-btn small primary' onClick={() => void revertTo(v.rev)}>{T('editor.restoreThisOne', 'Restore this one')}</button>
            <button class='cms-btn small' onClick={stopViewing}>{T('editor.backToNow', 'Back to now')}</button>
          </div>
        );
      }}
      <div class={() => (ds.viewing() ? 'cms-main viewing' : 'cms-main')}>
        <div class='cms-left'>
          <Tabs tabs={[{ key: 'blocks', label: () => T('editor.add', 'Add') }, { key: 'layers', label: () => T('editor.layers', 'Layers') }]} active={left} onChange={(k) => setLeft(k as any)} />
          <div class='cms-scroll'>{() => (left() === 'blocks' ? <Palette /> : <Layers />)}</div>
        </div>
        <div class='cms-stage' ref={(el: any) => (stageEl = el)} onClick={(e: any) => e.target === e.currentTarget && select([])}>
          {() =>
            loaded() === 'failed' ? (
              <div class='cms-empty'>{T('editor.thisPageCouldNot', 'This page could not be opened: ')}{p.id}</div>
            ) : null
          }
          {/* not opened: the message alone (the frame stays, hidden: the canvas keeps its connection) */}
          <div class='cms-frame-wrap' style={() => `width:${size().width * size().scale}px;height:${size().height * size().scale}px${loaded() === 'failed' ? ';display:none' : ''}`}>
            <div class='cms-frame-box' style={() => `width:${size().width}px;height:${size().height}px;transform:scale(${size().scale})`}>
              <iframe src={canvasUrl} data-own-theme ref={(el: any) => ((frameEl = el), attachCanvas(el.contentWindow))} title='canvas'></iframe>
            </div>
          </div>
        </div>
        <div class='cms-right'>
          <Tabs
            tabs={[{ key: 'content', label: () => T('editor.content', 'Content') }, { key: 'style', label: () => T('editor.style2', 'Style') }, { key: 'events', label: () => T('editor.events2', 'Events') }]}
            active={right} onChange={(k) => setRight(k as any)}
          />
          <div class='cms-scroll'>
            {() => {
              const id = selectedId();
              const tab = right();
              selectedType();
              ds.schemas();
              loaded();
              return untrack(() => {
                if (!ds.doc()) return null;
                if (!id) return tab === 'content' ? <PagePanel /> : <div class='cms-empty'>{T('editor.selectSomethingOnThe', 'Select something on the page')}</div>;
                return tab === 'content' ? <ContentPanel id={id} /> : tab === 'style' ? <StylePanel id={id} /> : <EventsPanel id={id} />;
              });
            }}
          </div>
        </div>
      </div>
      <div class='cms-crumbs'>
        <a onClick={() => select([])} class={() => (selectedId() ? '' : 'last')}>{T('editor.page', 'Page')}</a>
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
        <span class='cms-hint'>{() => (ds.selected().length > 1 ? T('editor.selected', '{n} selected', { n: ds.selected().length }) : '')}</span>
      </div>
      {() => (toast() ? <div class='cms-toast'>{toast()}</div> : null)}
      <ModalHost />
      <MenuHost />
    </div>
  );
};

