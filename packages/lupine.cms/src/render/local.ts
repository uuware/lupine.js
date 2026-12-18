// What is kept on the device for every page (local.cart, local.fontSize …): the action set with a name local.x, and
// the list actions, write it; { $bind: 'local.x' } and {{ local.x }} read it. Kept in the app's storage (localStorage on
// the web) across pages and starts; the server knows nothing of it (pages rendered there see it empty).

import { createSignal, serverRequest, storage } from 'lupine.native.core';
import { isObject } from '../shared/model';

const KEY = 'cms.local';
type Local = { [name: string]: unknown };
const [values, setValues] = createSignal<Local>({});
let loaded = false;

const load = () => {
  if (loaded || serverRequest()) return;
  loaded = true;
  try {
    const v = JSON.parse(storage.get(KEY) || '{}');
    if (isObject(v)) setValues(v as Local);
  } catch {
    // broken: starts empty
  }
};

/** the values kept on the device (a signal: what shows them follows) */
export const localState = (): Local => {
  load();
  return values();
};

/** sets local.<name> (undefined or null: removes it) and keeps it */
export const setLocal = (name: string, value: unknown) => {
  load();
  const next = { ...values() };
  if (value === undefined || value === null) delete next[name];
  else next[name] = value;
  setValues(next);
  try {
    storage.set(KEY, JSON.stringify(next));
  } catch {
    // too big, or no storage: kept while the app runs
  }
};

/** what a list action does to a list (state.x or local.x) */
export interface ListChange {
  op: 'add' | 'remove' | 'update' | 'clear' | 'toggle';
  /** add, toggle: the item; update: the values put into the item */
  item?: unknown;
  /** the fields that make two items the same (add: the same one is there, sum adds up; remove, update: the item to find) */
  key?: string[];
  /** add: the field added up when the same item is there already (qty); 0 or less after an update: removed */
  sum?: string;
  /** remove, update: the item by its place (instead of key and item) */
  index?: number;
  /** at most this many items (add: the oldest go) */
  max?: number;
}

const sameItem = (a: unknown, b: unknown, key?: string[]) => {
  if (!key?.length) return JSON.stringify(a) === JSON.stringify(b);
  if (!isObject(a) || !isObject(b)) return false;
  return key.every((k) => JSON.stringify((a as any)[k] ?? null) === JSON.stringify((b as any)[k] ?? null));
};

/** the list after the change (a new array) */
export const changeList = (list: unknown, c: ListChange): unknown[] => {
  const items = Array.isArray(list) ? [...list] : [];
  const at = c.index !== undefined && Number.isInteger(c.index) ? c.index : items.findIndex((x) => sameItem(x, c.item, c.key));
  switch (c.op) {
    case 'clear':
      return [];
    case 'add': {
      if (c.sum && at >= 0 && isObject(items[at]) && isObject(c.item)) {
        const had = items[at] as any;
        const n = (Number(had[c.sum]) || 0) + (Number((c.item as any)[c.sum]) || 1);
        if (n <= 0) items.splice(at, 1);
        else items[at] = { ...had, [c.sum]: n };
      } else if (!(at >= 0 && !c.sum)) items.push(c.item);
      return c.max && items.length > c.max ? items.slice(items.length - c.max) : items;
    }
    case 'toggle':
      if (at >= 0) items.splice(at, 1);
      else items.push(c.item);
      return items;
    case 'remove':
      if (at >= 0 && at < items.length) items.splice(at, 1);
      return items;
    case 'update': {
      if (at < 0 || at >= items.length) return items;
      const v = isObject(items[at]) && isObject(c.item) ? { ...(items[at] as object), ...(c.item as object) } : c.item;
      if (c.sum && isObject(v) && (Number((v as any)[c.sum]) || 0) <= 0) items.splice(at, 1);
      else items[at] = v;
      return items;
    }
  }
  return items;
};
