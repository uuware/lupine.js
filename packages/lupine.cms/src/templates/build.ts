// Writing documents in code: n('Heading', { text: 'Hi' }) instead of the JSON of a node. Ids are made from the type
// (heading1, heading2 …), unique within the document being written (start() for each document).

import type { ActionDef, CmsNode, I18nText, MenuItemProps, PageDoc, StyleSet, Value, Visibility } from '../shared/model';
import { SCHEMA_VERSION } from '../shared/model';

let seq: { [type: string]: number } = {};
/** a new document: ids start again */
export const start = () => (seq = {});

const idOf = (type: string) => {
  const base = type.replace(/^\$/, '').toLowerCase();
  seq[base] = (seq[base] || 0) + 1;
  return `${base}${seq[base]}`;
};

export interface NodeOptions {
  style?: StyleSet;
  visible?: Visibility;
  when?: Value;
  events?: { [event: string]: ActionDef[] };
  name?: string;
  id?: string;
  slots?: { [slot: string]: CmsNode[] };
}

/** a node: its props, its children (the default slot) and more */
export const n = (type: string, props?: { [key: string]: Value } | null, children?: CmsNode[] | null, o: NodeOptions = {}): CmsNode => {
  const node: CmsNode = { id: o.id || idOf(type), type };
  if (o.name) node.name = o.name;
  if (props && Object.keys(props).length) node.props = props;
  if (children || o.slots) node.slots = { ...(children ? { default: children } : {}), ...(o.slots || {}) };
  if (o.style) node.style = o.style;
  if (o.visible) node.visible = o.visible;
  if (o.when !== undefined) node.when = o.when;
  if (o.events) node.events = o.events;
  return node;
};

/** a text in Chinese and English */
export const t = (zh: string, en: string): I18nText => ({ zh, en });
/** press: go to a path */
export const go = (to: string): { [event: string]: ActionDef[] } => ({ press: [{ action: 'go', to }] });
/** only from a width on (base false) */
export const from = (b: 'mobileAbove' | 'tabletAbove' | 'desktopAbove'): Visibility => ({ base: false, [b]: true });
/** only below a width */
export const below = (b: 'mobileAbove' | 'tabletAbove' | 'desktopAbove'): Visibility => ({ base: true, [b]: false });

export const doc = (id: string, kind: PageDoc['kind'], root: CmsNode, extra: Partial<PageDoc> = {}): PageDoc => ({
  schemaVersion: SCHEMA_VERSION,
  id,
  kind,
  ...extra,
  root: { ...root, id: 'root' },
});

// ---- menus of the site (Site › Menus)

/** an item of a menu: to a path (url; pagesLinked makes it a page by its id), or as the props say; items: under it */
export const mi = (label: I18nText | string | null, o: Partial<MenuItemProps> & { items?: CmsNode[]; id?: string } = {}): CmsNode => {
  const { items, id, ...props } = o;
  return { id: id || idOf('MenuItem'), type: 'MenuItem', props: { ...(label ? { label } : {}), ...(props as { [key: string]: Value }) }, slots: { default: items || [] } };
};
/** a menu (start() first) */
export const menuDoc = (id: string, title: I18nText | string, items: CmsNode[]): PageDoc => doc(id, 'menu', { id: 'root', type: 'MenuRoot', slots: { default: items } }, { meta: { title } });

/**
 * The items of the menus that go to the path of a page (without params): to that page by its id (the menu follows
 * when the page gets another path). Other paths stay addresses.
 */
export const pagesLinked = (docs: PageDoc[]): PageDoc[] => {
  const byPath = new Map<string, string>();
  for (const d of docs) if (d.kind === 'page' && d.path && !d.id.includes(':') && !d.path.includes(':') && !d.path.includes('*')) byPath.set(d.path, d.id);
  const fix = (node: CmsNode): CmsNode => {
    const p = (node.props || {}) as MenuItemProps;
    const kids = node.slots?.default?.map(fix);
    let props = node.props;
    if (node.type === 'MenuItem' && (p.to === 'url' || (!p.to && p.url))) {
      const [path, hash] = String(p.url || '').split('#');
      const id = byPath.get(path);
      if (id) {
        const { url, ...rest } = p;
        props = { ...(rest as { [key: string]: Value }), to: 'page', page: id, ...(hash ? { hash } : {}) };
      }
    }
    return { ...node, ...(props ? { props } : {}), ...(kids ? { slots: { ...node.slots, default: kids } } : {}) };
  };
  return docs.map((d) => (d.kind === 'menu' ? { ...d, root: fix(d.root) } : d));
};
