// The canvas of the designer: an iframe of the site's own page (lupine.native on the web, the blocks of the app too),
// showing the document being edited as visitors will see it. The designer sends the document (protocol.ts); the canvas
// sends back what is clicked, hovered, double clicked and dropped. Outlines (hover, selection, where a drop goes) are
// drawn here, over the page, so they follow its scrolling.
//
// The app makes it a page of its site (lupine.json: an entry with env web):
//   import { startCanvas } from 'lupine.cms/canvas';
//   import '../../../app/src/blocks';            (the app's own blocks, if any)
//   startCanvas();

import { runApp } from 'lupine.native.core/web';
import { createEffect, createSignal, View } from 'lupine.native.core';
import { col, OverlayHost, setThemePref, syncAppearance, Toast } from 'lupine.native.components';
import '../blocks/layout';
import '../blocks/basic';
import { blockSchemas, functionList, getBlock, labelOf } from '../blocks/registry';
import { CmsPage } from '../render/view';
import { setNavigator } from '../render/nav';
import { setEditSelection } from '../render/context';
import '../blocks/nav';
import '../blocks/menus';
import '../blocks/data';
import { contains, find } from '../shared/tree';
import type { CmsNode, MenuView, PageDoc, SiteInfo } from '../shared/model';
import type { FormCollection } from '../shared/collections';
import { CANVAS_SOURCE, DESIGNER_SOURCE, DragInfo, FromCanvas, ToCanvas } from './protocol';
import { addCmsTexts } from '../shared/i18n';
import { zhDesigner } from '../i18n/zh-designer';

// the blocks' labels and their notes on the canvas, in the languages of the designer
addCmsTexts('zh', zhDesigner);

interface Loaded {
  doc: PageDoc;
  frame?: PageDoc;
  globals: { [id: string]: PageDoc };
  menus?: { [id: string]: MenuView };
  site: SiteInfo;
  lang: string;
  data: { [name: string]: unknown };
  params: { [name: string]: string };
  collections?: { [name: string]: FormCollection };
}

const [loaded, setLoaded] = createSignal<Loaded | null>(null);
const [preview, setPreview] = createSignal(false);
let selected: string[] = [];
let hovered: string | null = null;

const w: any = globalThis;
const post = (m: FromCanvas) => w.parent?.postMessage({ source: CANVAS_SOURCE, ...m }, w.location.origin);

const CanvasApp = () => {
  syncAppearance();
  createEffect(syncAppearance);
  // the background of the theme under all of it: a global block or a short page doesn't fill the window
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      {() => {
        const s = loaded();
        if (!s) return null;
        const editing = !preview();
        setTimeout(() => post({ type: 'rendered' }), 0);
        return (
          <CmsPage
            route={{ status: 200, lang: s.lang, path: s.doc.path || '/', params: s.params, page: s.doc, frame: s.doc.kind === 'page' ? s.frame : undefined, globals: s.globals, menus: s.menus, data: s.data, collections: s.collections }}
            site={s.site} editing={editing}
          />
        );
      }}
      <OverlayHost />
    </View>
  );
};

// ---- outlines over the page

const el = (id: string): any => w.document.querySelector(`[data-testid="n:${CSS.escape(id)}"]`);
const layer = (css: string) => {
  const d = w.document.createElement('div');
  d.style.cssText = `position:fixed;pointer-events:none;z-index:2147483000;box-sizing:border-box;display:none;${css}`;
  w.document.body.appendChild(d);
  return d;
};
let hoverBox: any, dropLine: any, label: any, xrayCss: any;
/** the designer's language, for the names of blocks */
let uiLang = 'en';
let xray = false;
const showXray = () => {
  if (!xrayCss) {
    xrayCss = w.document.createElement('style');
    w.document.head.appendChild(xrayCss);
  }
  xrayCss.textContent = xray && !preview() ? '[data-testid^="n:"]{outline:1px dashed rgba(22,119,255,.45);outline-offset:-1px}' : '';
};
const selBoxes: any[] = [];

const place = (box: any, r: { left: number; top: number; width: number; height: number } | null) => {
  if (!r) return void (box.style.display = 'none');
  box.style.display = 'block';
  box.style.left = `${r.left}px`;
  box.style.top = `${r.top}px`;
  box.style.width = `${r.width}px`;
  box.style.height = `${r.height}px`;
};
const rectOf = (id: string) => {
  const e = el(id);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return r.width || r.height ? r : null;
};
const nodeLabel = (id: string) => {
  const s = loaded();
  const node = s && find(s.doc.root, id)?.node;
  if (!node) return id;
  if (node.type === '$ref') return `◆ ${node.ref}`;
  return node.name || labelOf(getBlock(node.type)?.label, uiLang) || node.type;
};

const draw = () => {
  const on = !preview();
  place(hoverBox, on && hovered && !selected.includes(hovered) ? rectOf(hovered) : null);
  while (selBoxes.length < selected.length) selBoxes.push(layer('border:2px solid #1677ff;'));
  selBoxes.forEach((box, i) => place(box, on && selected[i] ? rectOf(selected[i]) : null));
  const first = on && selected[0] ? rectOf(selected[0]) : null;
  if (first) {
    label.style.display = 'flex';
    label.style.left = `${Math.max(0, first.left)}px`;
    label.style.top = `${first.top >= 22 ? first.top - 22 : first.bottom}px`;
    const text = nodeLabel(selected[0]);
    if (label.lastChild.textContent !== text) label.lastChild.textContent = text;
  } else label.style.display = 'none';
  w.requestAnimationFrame(draw);
};

// ---- where a drop goes

const SLOT_ROW = new Set<string>();
const schemaOf = (type: string) => getBlock(type);
const slotDirection = (type: string, slot: string): 'row' | 'column' => {
  const def = schemaOf(type)?.slots.find((s) => s.name === slot);
  return def?.direction === 'row' || SLOT_ROW.has(`${type}:${slot}`) ? 'row' : 'column';
};
const accepts = (parent: CmsNode, slot: string, type: string) => {
  const s = schemaOf(parent.type)?.slots.find((x) => x.name === slot);
  if (!s) return false;
  if (s.accepts && !s.accepts.includes(type)) return false;
  const child = schemaOf(type);
  return !child?.parents || child.parents.includes(parent.type);
};

interface Drop {
  parent: string;
  slot: string;
  index: number;
  line: { left: number; top: number; width: number; height: number };
}

const typeOf = (drag: DragInfo, root: CmsNode) => (drag.kind === 'new' ? drag.type : find(root, drag.id)?.node.type || '');

/** the place in a slot for a point: before the first child that comes after it */
const indexIn = (nodes: CmsNode[], dir: 'row' | 'column', x: number, y: number): { index: number; line: Drop['line'] | null } => {
  for (let i = 0; i < nodes.length; i++) {
    const r = rectOf(nodes[i].id);
    if (!r) continue;
    const before = dir === 'row' ? y < r.top || (y <= r.bottom && x < r.left + r.width / 2) : y < r.top + r.height / 2;
    if (before) return { index: i, line: dir === 'row' ? { left: r.left - 2, top: r.top, width: 4, height: r.height } : { left: r.left, top: r.top - 2, width: r.width, height: 4 } };
  }
  const last = nodes.length ? rectOf(nodes[nodes.length - 1].id) : null;
  if (!last) return { index: nodes.length, line: null };
  return { index: nodes.length, line: dir === 'row' ? { left: last.right - 2, top: last.top, width: 4, height: last.height } : { left: last.left, top: last.bottom - 2, width: last.width, height: 4 } };
};

let scale = 1;

/** where whole parts of a page go: the page, or a column of a Columns block (a page with a menu at the side) */
const LEVELS = new Set(['Column']);

/**
 * A whole part of a page (a ready-made section): into an empty place under the point, else before or after the part
 * of the page (or of the column) under the point.
 */
const dropOnPage = (x: number, y: number, type: string, root: CmsNode): Drop | null => {
  const target = w.document.elementFromPoint(x, y);
  const empty = target?.closest?.('[data-testid^="s:"]');
  if (empty) {
    const [, parentId, slot] = empty.getAttribute('data-testid').split(':');
    const parent = find(root, parentId)?.node;
    if (parent && accepts(parent, slot, type)) {
      const r = empty.getBoundingClientRect();
      return { parent: parentId, slot, index: 0, line: { left: r.left, top: r.top, width: r.width, height: r.height } };
    }
  }
  // the nodes from the point up, the innermost first
  const chain: NonNullable<ReturnType<typeof find>>[] = [];
  for (let e = target?.closest?.('[data-testid^="n:"]'); e; e = e.parentElement?.closest?.('[data-testid^="n:"]')) {
    const f = find(root, e.getAttribute('data-testid').slice(2));
    if (f) chain.push(f);
  }
  const at = chain.findIndex((f) => LEVELS.has(f.node.type) && accepts(f.node, 'default', type));
  const level = at >= 0 ? chain[at].node : root;
  const child = at > 0 ? chain[at - 1] : at < 0 ? chain.find((f) => f.parent?.id === root.id) : undefined;
  if (child && child.slot && child.parent && accepts(child.parent, child.slot, type)) {
    const r = rectOf(child.node.id);
    if (r) {
      const after = y > r.top + r.height / 2;
      return { parent: child.parent.id, slot: child.slot, index: child.index + (after ? 1 : 0), line: { left: r.left, top: (after ? r.bottom : r.top) - 3, width: r.width, height: 6 } };
    }
  }
  // at the end of the page or of the column
  if (!accepts(level, 'default', type)) return null;
  const list = level.slots?.default || [];
  const last = list.length ? rectOf(list[list.length - 1].id) : null;
  const box = rectOf(level.id) || w.document.querySelector(`[data-testid="s:${CSS.escape(level.id)}:default"]`)?.getBoundingClientRect();
  const line = last ? { left: last.left, top: last.bottom - 3, width: last.width, height: 6 } : box ? { left: box.left, top: box.top, width: box.width, height: 6 } : null;
  return line ? { parent: level.id, slot: 'default', index: list.length, line } : null;
};

const dropAt = (x: number, y: number, drag: DragInfo): Drop | null => {
  const s = loaded();
  if (!s) return null;
  const root = s.doc.root;
  const type = typeOf(drag, root);
  if (!type) return null;
  if (drag.kind === 'new' && drag.onPage) return dropOnPage(x, y, type, root);
  const ok = (parent: CmsNode, slot: string) => accepts(parent, slot, type) && (drag.kind === 'new' || (parent.id !== drag.id && !contains(root, drag.id, parent.id)));
  const target = w.document.elementFromPoint(x, y);
  // an empty slot
  const empty = target?.closest?.('[data-testid^="s:"]');
  if (empty) {
    const [, parentId, slot] = empty.getAttribute('data-testid').split(':');
    const parent = find(root, parentId)?.node;
    if (parent && ok(parent, slot)) {
      const r = empty.getBoundingClientRect();
      return { parent: parentId, slot, index: 0, line: { left: r.left, top: r.top, width: r.width, height: r.height } };
    }
  }
  let nodeEl = target?.closest?.('[data-testid^="n:"]');
  // the nodes from the node under the point up to the root: the first that takes it
  while (nodeEl) {
    const id = nodeEl.getAttribute('data-testid').slice(2);
    const f = find(root, id);
    if (!f) break;
    const r = nodeEl.getBoundingClientRect();
    // about 10 pixels on the screen, however small the canvas is shown
    const edge = Math.min(10 / scale, r.height / 4, r.width / 4);
    const nearEdge = x < r.left + edge || x > r.right - edge || y < r.top + edge || y > r.bottom - edge;
    const slots = schemaOf(f.node.type)?.slots || [];
    const inside = slots.find((sl) => sl.name === 'default') || slots[0];
    if (inside && f.node.type !== '$ref' && (!nearEdge || !f.parent) && ok(f.node, inside.name)) {
      const kids = f.node.slots?.[inside.name] || [];
      const at = indexIn(kids, slotDirection(f.node.type, inside.name), x, y);
      return { parent: f.node.id, slot: inside.name, index: at.index, line: at.line || { left: r.left + 4, top: r.top + 4, width: r.width - 8, height: 4 } };
    }
    if (f.parent && f.slot && ok(f.parent, f.slot)) {
      const dir = slotDirection(f.parent.type, f.slot);
      const after = dir === 'row' ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
      // on an edge that the parent has too (a row filling a box): before or after the parent instead, if it can be
      const up = nodeEl.parentElement?.closest?.('[data-testid^="n:"]');
      const pr = up?.getBoundingClientRect();
      if (nearEdge && pr && f.parent.id !== root.id) {
        const pf = find(root, f.parent.id);
        const shared = dir === 'column' ? (after ? Math.abs(pr.bottom - r.bottom) : Math.abs(pr.top - r.top)) < edge : (after ? Math.abs(pr.right - r.right) : Math.abs(pr.left - r.left)) < edge;
        if (shared && pf?.parent && pf.slot && ok(pf.parent, pf.slot)) {
          nodeEl = up;
          continue;
        }
      }
      return {
        parent: f.parent.id, slot: f.slot, index: f.index + (after ? 1 : 0),
        line: dir === 'row' ? { left: (after ? r.right : r.left) - 2, top: r.top, width: 4, height: r.height } : { left: r.left, top: (after ? r.bottom : r.top) - 2, width: r.width, height: 4 },
      };
    }
    nodeEl = nodeEl.parentElement?.closest?.('[data-testid^="n:"]');
  }
  return null;
};

// ---- events of the page

let localDrag: DragInfo | null = null;
const currentDrag = (): DragInfo | null => localDrag || w.parent?.__cmsDrag || null;
/** files from the computer: where they go is where an Image block would */
const FILES: DragInfo = { kind: 'new', type: 'Image' };
const hasFiles = (e: any) => !!e.dataTransfer?.types && Array.from(e.dataTransfer.types as ArrayLike<string>).includes('Files');
const idAt = (target: any): string | null => target?.closest?.('[data-testid^="n:"]')?.getAttribute('data-testid').slice(2) ?? null;

const listen = () => {
  const d = w.document;
  hoverBox = layer('border:1px dashed #1677ff;');
  dropLine = layer('background:#1677ff;border-radius:2px;opacity:.9;');
  label = layer('pointer-events:auto;display:none;align-items:center;gap:4px;height:22px;padding:0 6px;background:#1677ff;color:#fff;font:12px system-ui;border-radius:3px 3px 0 0;white-space:nowrap;');
  const handle = d.createElement('span');
  handle.textContent = '⠿';
  handle.title = 'Drag to move';
  handle.draggable = true;
  handle.style.cssText = 'cursor:grab;font-size:14px;';
  handle.addEventListener('dragstart', (e: any) => {
    if (!selected[0]) return e.preventDefault();
    localDrag = { kind: 'move', id: selected[0] };
    e.dataTransfer.setData('text/plain', selected[0]);
    e.dataTransfer.effectAllowed = 'move';
  });
  handle.addEventListener('dragend', () => {
    localDrag = null;
    place(dropLine, null);
  });
  label.appendChild(handle);
  label.appendChild(d.createElement('span'));
  w.requestAnimationFrame(draw);

  d.addEventListener('pointermove', (e: any) => {
    if (preview()) return;
    const id = idAt(e.target);
    if (id !== hovered) {
      hovered = id;
      post({ type: 'hover', id });
    }
  }, true);
  d.addEventListener('pointerleave', () => {
    hovered = null;
    post({ type: 'hover', id: null });
  });
  d.addEventListener('click', (e: any) => {
    if (preview()) {
      // links of the page go nowhere here
      if (e.target?.closest?.('a[href]')) e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const id = idAt(e.target);
    if (id) post({ type: 'select', id, add: e.shiftKey || e.metaKey || e.ctrlKey });
  }, true);
  d.addEventListener('contextmenu', (e: any) => {
    if (preview()) return;
    const id = idAt(e.target);
    if (!id) return;
    e.preventDefault();
    post({ type: 'menu', id, x: e.clientX, y: e.clientY });
  }, true);
  d.addEventListener('dblclick', (e: any) => {
    if (preview()) return;
    e.preventDefault();
    const id = idAt(e.target);
    if (id) post({ type: 'edit', id });
  }, true);
  d.addEventListener('keydown', (e: any) => {
    if (preview()) return;
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    const keys = ['Delete', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Enter'];
    const meta = e.metaKey || e.ctrlKey;
    if (keys.includes(e.key) || (meta && ['z', 'y', 'd', 'c', 'v', 'x', 's', 'g'].includes(e.key.toLowerCase()))) {
      e.preventDefault();
      post({ type: 'key', key: e.key, meta, shift: e.shiftKey, alt: e.altKey });
    }
  }, true);
  d.addEventListener('dragover', (e: any) => {
    const drag = currentDrag() || (hasFiles(e) ? FILES : null);
    if (!drag || preview()) return;
    const drop = dropAt(e.clientX, e.clientY, drag);
    place(dropLine, drop ? drop.line : null);
    if (drop) {
      e.preventDefault();
      e.dataTransfer.dropEffect = drag.kind === 'move' ? 'move' : 'copy';
    }
  });
  d.addEventListener('dragleave', (e: any) => {
    if (!e.relatedTarget) place(dropLine, null);
  });
  d.addEventListener('drop', (e: any) => {
    const files = currentDrag() ? [] : Array.from((e.dataTransfer?.files || []) as ArrayLike<File>).filter((f) => f.type.startsWith('image/'));
    const drag = currentDrag() || (files.length ? FILES : null);
    place(dropLine, null);
    if (hasFiles(e)) e.preventDefault(); // (not opened by the browser, even where it can't go)
    if (!drag || preview()) return;
    e.preventDefault();
    const drop = dropAt(e.clientX, e.clientY, drag);
    localDrag = null;
    if (drop && files.length) post({ type: 'files', files, parent: drop.parent, slot: drop.slot, index: drop.index });
    else if (drop) post({ type: 'drop', drag, parent: drop.parent, slot: drop.slot, index: drop.index });
  });

  w.addEventListener('message', (e: any) => {
    if (e.source !== w.parent || e.data?.source !== DESIGNER_SOURCE) return;
    const m = e.data as ToCanvas;
    const s = loaded();
    if (m.type === 'load') setLoaded({ doc: m.doc, frame: m.frame, globals: m.globals, menus: m.menus, site: m.site, lang: m.lang, data: m.data, params: m.params, collections: m.collections });
    else if (m.type === 'doc' && s) setLoaded({ ...s, doc: m.doc });
    else if (m.type === 'lang' && s) setLoaded({ ...s, lang: m.lang });
    // the light / dark of the designer's toolbar is a preview: the theme of the admin (the same cookie) stays
    else if (m.type === 'theme') setThemePref(m.name, false);
    else if (m.type === 'select') {
      selected = m.ids;
      setEditSelection(m.ids);
    }
    else if (m.type === 'hover') hovered = m.id;
    else if (m.type === 'preview') (setPreview(m.on), showXray());
    else if (m.type === 'scrollTo') el(m.id)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    else if (m.type === 'scale') scale = m.value > 0 ? m.value : 1;
    else if (m.type === 'ui') {
      uiLang = m.lang;
      xray = m.xray;
      showXray();
    }
  });
};

/** the canvas in this page (document.body); nothing on the server */
export const startCanvas = () => {
  if (typeof w.document === 'undefined') return;
  // a link or a button of the page in the preview: a note instead of leaving the page
  setNavigator({
    go: (to) => Toast.info(`→ ${to}`),
    back: () => Toast.info('← back'),
    open: (url) => Toast.info(`↗ ${url}`),
    lang: (lang) => {
      const s = loaded();
      if (s) setLoaded({ ...s, lang });
    },
  });
  const container = w.document.querySelector('.lupine-root') || w.document.body;
  container.style.height = '100%';
  runApp(CanvasApp, container);
  listen();
  post({ type: 'ready', schemas: blockSchemas(), functions: functionList() });
};
