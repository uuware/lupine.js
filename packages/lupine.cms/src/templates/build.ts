// Writing documents in code: n('Heading', { text: 'Hi' }) instead of the JSON of a node. Ids are made from the type
// (heading1, heading2 …), unique within the document being written (start() for each document).

import type { ActionDef, CmsNode, I18nText, PageDoc, StyleSet, Value, Visibility } from '../shared/model';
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
