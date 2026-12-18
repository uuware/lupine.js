/** @jsxImportSource lupine.web */
// The left of the designer: the blocks to add (drag them onto the page, or click: after the selection), ready-made
// sections, the global blocks of the site; and the layers: the tree of the page, to select, to drag to another place.

import { createEffect, createMemo, createSignal, untrack } from 'lupine.web';
import type { BlockSchema } from '../blocks/registry';
import { labelOf } from '../blocks/registry';
import type { DragInfo } from '../canvas/protocol';
import type { CmsNode } from '../shared/model';
import { langText } from '../shared/model';
import { cmsText, isCodeText } from '../shared/i18n';
import { find } from '../shared/tree';
import { SECTIONS } from '../templates/sections';
import { canPlace, ds, hover, insertBlock, moveNode, node, scrollTo, select } from './store';
import { designerLang, iconPathOf, SvgIcon, T } from './ui';
import { openNodeMenu } from './node-menu';

const w: any = typeof window === 'undefined' ? {} : window;
/** what is being dragged: the canvas (an iframe) reads it while the drag is over it */
const startDrag = (e: any, drag: DragInfo) => {
  w.__cmsDrag = drag;
  e.dataTransfer.setData('text/plain', drag.kind === 'new' ? drag.type : drag.id);
  e.dataTransfer.effectAllowed = drag.kind === 'new' ? 'copy' : 'move';
};
const endDrag = () => (w.__cmsDrag = null);

const CATEGORIES: [BlockSchema['category'], () => string][] = [
  ['layout', () => T('layers.layout', 'Layout')],
  ['basic', () => T('layers.basic', 'Basic')],
  ['media', () => T('layers.media', 'Media')],
  ['navigation', () => T('layers.navigation', 'Navigation')],
  ['data', () => T('layers.data', 'Data')],
  ['form', () => T('layers.form', 'Form')],
  ['app', () => T('layers.theAppSBlocks', "The app's blocks")],
];

export const Palette = () => {
  const [q, setQ] = createSignal('');
  const selfId = createMemo(() => ds.doc()?.id);
  const kind = createMemo(() => ds.doc()?.kind);
  const match = (text: string) => !q() || text.toLowerCase().includes(q());
  const item = (label: string, icon: string, drag: DragInfo, title?: string, onPage = false) => (
    <div
      class='cms-block' draggable={true} title={title || T('layers.dragOntoThePage', 'Drag onto the page, or click to add')}
      onDragStart={(e: any) => startDrag(e, drag)} onDragEnd={endDrag}
      onClick={() => (drag.kind === 'new' ? insertBlock(drag.type, undefined, drag.node, onPage) : undefined)}
    >
      <SvgIcon path={icon} />
      <span style='overflow:hidden;text-overflow:ellipsis;white-space:nowrap'>{label}</span>
    </div>
  );
  return (
    <div>
      <div style='padding:8px 10px 2px'>
        <input class='cms-input' placeholder={T('layers.searchBlocks', 'Search blocks…')} onInput={(e: any) => setQ(e.target.value.toLowerCase())} />
      </div>
      {() => {
        // the place of the page in a frame (Slot): only in frames
        const all = Object.values(ds.schemas()).filter((s) => !s.hidden && (s.type !== 'Slot' || kind() === 'frame'));
        const lang = designerLang();
        return CATEGORIES.map(([cat, title]) => {
          const list = all.filter((s) => (s.app ? 'app' : s.category) === cat && match(`${labelOf(s.label, lang)} ${s.type}`));
          if (!list.length) return null;
          return (
            <>
              <div class='cms-cat'>{title()}</div>
              <div class='cms-blocks'>{list.map((s) => item(labelOf(s.label, lang) || s.type, iconPathOf(s.icon), { kind: 'new', type: s.type }))}</div>
            </>
          );
        });
      }}
      {() => {
        const lang = designerLang();
        const list = SECTIONS.filter((s) => match(labelOf(s.label, lang)));
        if (!list.length) return null;
        return (
          <>
            <div class='cms-cat'>{T('layers.readyMadeSections', 'Ready-made sections')}</div>
            <div class='cms-blocks one'>
              {list.map((s) => {
                const made = s.make();
                const { id, ...rest } = made;
                return item(labelOf(s.label, lang), iconPathOf(s.icon), { kind: 'new', type: made.type, node: rest, onPage: true }, T('layers.dragOntoThePage2', 'Drag onto the page, or click to add it after the selected part'), true);
              })}
            </div>
          </>
        );
      }}
      {() => {
        const self = selfId();
        const list = ds.pages().filter((p) => p.kind === 'global' && p.id !== self && match(`${p.title} ${p.id}`));
        if (!list.length) return null;
        return (
          <>
            <div class='cms-cat'>{T('layers.globalBlocksShared', 'Global blocks (shared)')}</div>
            <div class='cms-blocks one'>
              {list.map((p) => item(p.title ? `${p.title} · ${p.id}` : p.id, 'M12 2 2 7l10 5 10-5-10-5Z M2 17l10 5 10-5 M2 12l10 5 10-5', { kind: 'new', type: '$ref', node: { type: '$ref', ref: p.id } }, T('layers.changeItOnceEvery', 'Change it once: every page that uses it changes')))}
            </div>
          </>
        );
      }}
    </div>
  );
};

// ---- layers

/** the shape of the tree and what the layers show of it: they are drawn again only when this changes */
const shapeOf = (n: CmsNode, lang: string): string => {
  const own = `${n.id}|${n.type}|${n.name || ''}|${n.ref || ''}|${n.hidden ? 1 : 0}|${n.locked ? 1 : 0}|${n.when ? 1 : 0}|${preview(n, lang)}`;
  const kids = Object.keys(n.slots || {}).map((s) => `${s}[${n.slots![s].map((c) => shapeOf(c, lang)).join(',')}]`);
  return `${own}{${kids.join(';')}}`;
};
/** a few words of a node's text, to tell nodes of one type apart */
const preview = (n: CmsNode, lang: string): string => {
  const v: any = n.props?.text ?? n.props?.title;
  const s = typeof v === 'string' ? v : isCodeText(v) ? cmsText(v.$key, v.en ?? '', lang) : v && typeof v === 'object' ? langText(v, lang) ?? v.$expr ?? Object.values(v)[0] : '';
  return String(s || '').replace(/[|{}\[\];,\n]/g, ' ').slice(0, 30);
};

const [closed, setClosed] = createSignal<Set<string>>(new Set());
const toggle = (id: string) => {
  const s = new Set(closed());
  if (s.has(id)) s.delete(id);
  else s.add(id);
  setClosed(s);
};

type DropAt = { id: string; where: 'before' | 'after' | 'in'; slot?: string };
const [dropAt, setDropAt] = createSignal<DropAt | null>(null);

const dragged = (): DragInfo | null => w.__cmsDrag || null;
const typeOfDrag = (d: DragInfo) => (d.kind === 'new' ? d.type : node(d.id)?.type || '');

/** where a drop on a row goes: the top quarter before it, the bottom quarter after it, between: into it */
const dropFor = (e: any, id: string, slotName?: string): { at: DropAt; parent: string; slot: string; index: number } | null => {
  const d = dragged();
  const doc = ds.doc();
  if (!d || !doc) return null;
  const type = typeOfDrag(d);
  const moving = d.kind === 'move' ? d.id : undefined;
  const f = find(doc.root, id);
  if (!f) return null;
  // a row of a slot (Page: top, content, bottom): into the slot
  if (slotName) return canPlace(id, slotName, type, moving) ? { at: { id, where: 'in', slot: slotName }, parent: id, slot: slotName, index: (f.node.slots?.[slotName] || []).length } : null;
  const r = e.currentTarget.getBoundingClientRect();
  const y = e.clientY - r.top;
  const slots = Object.keys(f.node.slots || {});
  const inside = slots.includes('default') ? 'default' : slots[0];
  const middle = y > r.height * 0.25 && y < r.height * 0.75;
  if ((middle || !f.parent) && inside && canPlace(id, inside, type, moving)) return { at: { id, where: 'in' }, parent: id, slot: inside, index: (f.node.slots?.[inside] || []).length };
  if (f.parent && f.slot && canPlace(f.parent.id, f.slot, type, moving)) {
    const after = y >= r.height / 2;
    return { at: { id, where: after ? 'after' : 'before' }, parent: f.parent.id, slot: f.slot, index: f.index + (after ? 1 : 0) };
  }
  return null;
};

const doDrop = (e: any, id: string, slotName?: string) => {
  const drop = dropFor(e, id, slotName);
  const d = dragged();
  setDropAt(null);
  endDrag();
  if (!drop || !d) return;
  e.preventDefault();
  if (d.kind === 'new') insertBlock(d.type, { parent: drop.parent, slot: drop.slot, index: drop.index }, d.node);
  else moveNode(d.id, drop.parent, drop.slot, drop.index);
};

const LayerRow = (p: { n: CmsNode; depth: number; slot?: string; label?: string }) => {
  const n = p.n;
  const schema = ds.schemas()[n.type];
  const kids = Object.keys(n.slots || {});
  const has = kids.some((s) => n.slots![s].length) || kids.length > 1;
  const name = p.slot ? p.label! : n.type === '$ref' ? `◆ ${n.ref}` : n.name || labelOf(schema?.label, designerLang()) || n.type;
  const text = p.slot ? '' : preview(n, ds.lang());
  const cls = () => {
    const at = dropAt();
    let c = 'cms-layer';
    if (!p.slot && ds.selected().includes(n.id)) c += ' on';
    if (!p.slot && ds.hovered() === n.id) c += ' hover';
    if (at && at.id === n.id && (at.slot || undefined) === p.slot) c += at.where === 'in' ? ' drop-in' : at.where === 'before' ? ' drop-before' : ' drop-after';
    return c;
  };
  return (
    <div
      class={cls} style={`padding-left:${4 + p.depth * 12}px`} draggable={!(p.slot || p.depth === 0)}
      onClick={(e: any) => {
        if (p.slot) return;
        select(e.shiftKey || e.metaKey ? (ds.selected().includes(n.id) ? ds.selected().filter((x) => x !== n.id) : [...ds.selected(), n.id]) : [n.id]);
        scrollTo(n.id);
      }}
      onContextMenu={(e: any) => !p.slot && (e.preventDefault(), openNodeMenu(n.id, e.clientX, e.clientY))}
      onMouseEnter={() => !p.slot && hover(n.id)} onMouseLeave={() => hover(null)}
      onDragStart={(e: any) => (p.slot || n.locked ? e.preventDefault() : startDrag(e, { kind: 'move', id: n.id }))} onDragEnd={() => (endDrag(), setDropAt(null))}
      onDragOver={(e: any) => {
        const drop = dropFor(e, n.id, p.slot);
        const now = dropAt();
        const next = drop ? drop.at : null;
        if (JSON.stringify(now) !== JSON.stringify(next)) setDropAt(next);
        if (drop) e.preventDefault();
      }}
      onDrop={(e: any) => doDrop(e, n.id, p.slot)}
    >
      <span class='tw' onClick={(e: any) => (e.stopPropagation(), toggle(`${n.id}${p.slot ? ':' + p.slot : ''}`))}>
        {has || p.slot ? (closed().has(`${n.id}${p.slot ? ':' + p.slot : ''}`) ? '▸' : '▾') : ''}
      </span>
      {p.slot ? null : <SvgIcon path={n.type === '$ref' ? 'M12 2 2 7l10 5 10-5-10-5Z M2 17l10 5 10-5 M2 12l10 5 10-5' : iconPathOf(schema?.icon)} />}
      <span class={`nm${n.hidden && !p.slot ? ' off' : ''}`} style={p.slot ? 'font-size:11px;color:var(--cms-muted);text-transform:uppercase' : ''}>{name}</span>
      {text && text !== name ? <span class='ty'>{text}</span> : null}
      {!p.slot && n.locked ? <span class='ty' title={T('layers.locked', 'Locked')}>🔒</span> : null}
      {!p.slot && n.when ? <span class='ty' title={T('layers.shownWhen', 'Shown when …')}>?</span> : null}
      {!p.slot && n.visible ? <span class='ty' title={T('layers.shownOnSomeWidths', 'Shown on some widths only')}>◐</span> : null}
      {p.slot ? null : <ChangeMark id={n.id} />}
    </div>
  );
};

const CHANGE_MARK: { [kind: string]: string } = { removed: '−', changed: '~', moved: '↕' };
/** a revision being viewed: what happened to the block later (removed, changed, moved) */
const ChangeMark = (p: { id: string }) => {
  const v = ds.viewing();
  const c = v?.changes.find((x) => x.id === p.id && x.kind !== 'added');
  return c ? <span class={`chg ${c.kind}`}>{CHANGE_MARK[c.kind]}</span> : null;
};

const Tree = (p: { n: CmsNode; depth: number }): any => {
  const n = p.n;
  const schema = ds.schemas()[n.type];
  const slots = schema?.slots || Object.keys(n.slots || {}).map((name) => ({ name, label: undefined }));
  const shut = closed().has(n.id);
  const many = slots.length > 1;
  return (
    <>
      <LayerRow n={n} depth={p.depth} />
      {shut
        ? null
        : slots.map((s) => {
            const list = n.slots?.[s.name] || [];
            if (!many) return list.map((c) => <Tree n={c} depth={p.depth + 1} />);
            const key = `${n.id}:${s.name}`;
            return (
              <>
                <LayerRow n={n} depth={p.depth + 1} slot={s.name} label={labelOf(s.label as any, designerLang()) || s.name} />
                {closed().has(key) ? null : list.map((c) => <Tree n={c} depth={p.depth + 2} />)}
              </>
            );
          })}
    </>
  );
};

export const Layers = () => {
  // the layers of a node selected on the page are opened, and the row is scrolled to
  createEffect(() => {
    const id = ds.selected()[0];
    const d = untrack(() => ds.doc());
    if (!id || !d) return;
    const f = find(d.root, id);
    const shut = untrack(closed);
    if (f && f.path.some((x) => shut.has(x.id))) {
      const s = new Set(shut);
      f.path.forEach((x) => s.delete(x.id));
      setClosed(s);
    }
    setTimeout(() => document.querySelector('.cms-layer.on')?.scrollIntoView({ block: 'nearest' }), 30);
  });
  // a revision being viewed: its tree, with what happened to its blocks later
  const shown = () => ds.viewing()?.doc || ds.doc();
  const shape = createMemo(() => {
    const d = shown();
    return d ? shapeOf(d.root, ds.lang()) : '';
  });
  return (
    <div class='cms-layers' style='padding:4px 0 24px' onMouseLeave={() => setDropAt(null)}>
      {() => {
        const v = ds.viewing();
        return v ? (
          <div class='cms-hint' style='padding:2px 10px 6px'>
            {T('layers.ofRevision', 'The layers of revision {rev}. Later: ', { rev: v.rev })}
            <b style='color:var(--cms-red)'>−</b> {T('layers.removed', 'removed')} <b style='color:var(--cms-yellow)'>~</b> {T('layers.changed', 'changed')} <b style='color:var(--cms-blue)'>↕</b> {T('layers.moved', 'moved')}
          </div>
        ) : null;
      }}
      {() => {
        shape();
        closed();
        ds.viewing();
        const d = untrack(shown);
        return d ? <Tree n={d.root} depth={0} /> : null;
      }}
      <div class='cms-hint keys' style='padding:10px'>
        {T('layers.dragALayerTo', 'Drag a layer to move it; shift-click to select more. Keys: ↑↓ siblings, ← parent, → child, ⌥↑↓ move, ⌫ delete, ⌘D duplicate, ⌘Z undo.')}
      </div>
    </div>
  );
};
