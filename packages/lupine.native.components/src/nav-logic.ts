// What the navigation and layout components compute, without views.
import type { IconName } from './icons';

export interface MenuItem {
  key: string;
  label: string;
  icon?: IconName;
  onPress?: () => void;
  /** a submenu (MenuBar) or a group to open (NavTree) */
  items?: MenuItem[];
  disabled?: boolean;
  hidden?: boolean;
  /** a line instead of an item */
  divider?: boolean;
  badge?: () => number;
  /** shown at the end of a MenuBar entry, such as ⌘S; see onShortcut */
  shortcut?: string;
}

export const visibleItems = (items: MenuItem[] | undefined) => (items || []).filter((i) => !i.hidden);
const focusable = (items: MenuItem[] | undefined) => visibleItems(items).filter((i) => !i.divider && !i.disabled);
export const hasChildren = (i: MenuItem | undefined) => !!i && visibleItems(i.items).some((c) => !c.divider);

export const itemAtPath = (items: MenuItem[], path: string[]): MenuItem | undefined => {
  let list = items;
  let found: MenuItem | undefined;
  for (const key of path) {
    found = list.find((i) => i.key === key);
    if (!found) return undefined;
    list = found.items || [];
  }
  return found;
};

/** keys from the top to `key`, or null */
export const pathToKey = (items: MenuItem[], key: string): string[] | null => {
  for (const item of items) {
    if (item.key === key) return [key];
    const path = item.items && pathToKey(item.items, key);
    if (path) return [item.key, ...path];
  }
  return null;
};

export const groupKeys = (items: MenuItem[]): string[] => items.flatMap((i) => (hasChildren(i) ? [i.key, ...groupKeys(i.items!)] : []));

// ---- menu bar keys (as in a WAI-ARIA menubar)

/** open: the items whose submenus are shown, from the top; focus: the path of the focused item */
export interface MenuState {
  open: string[];
  focus: string[];
}
const closed: MenuState = { open: [], focus: [] };

const step = (list: MenuItem[], key: string | undefined, d: number): MenuItem | undefined => {
  const i = list.findIndex((x) => x.key === key);
  return list[i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + d + list.length) % list.length];
};

/** null: not a key of the menu bar */
export const menuBarKey = (items: MenuItem[], state: MenuState, key: string): { state: MenuState; select?: MenuItem } | null => {
  const tops = focusable(items);
  if (!tops.length) return null;
  const focus = state.focus.length ? state.focus : [tops[0].key];
  const depth = focus.length;
  const current = itemAtPath(items, focus);
  const openTop = (top: MenuItem | undefined, open: boolean) =>
    !top ? null : { state: open && hasChildren(top) ? { open: [top.key], focus: [top.key, focusable(top.items)[0]?.key].filter(Boolean) } : { open: [], focus: [top.key] } };
  const enter = () => {
    if (!current) return null;
    if (!hasChildren(current)) return { state: closed, select: current };
    const first = focusable(current.items)[0];
    return { state: { open: focus, focus: first ? [...focus, first.key] : focus } };
  };
  if (key === 'Enter' || key === ' ') return enter();
  if (depth === 1) {
    if (key === 'ArrowRight' || key === 'ArrowLeft') return openTop(step(tops, focus[0], key === 'ArrowRight' ? 1 : -1), state.open.length > 0);
    if (key === 'Home' || key === 'End') return openTop(tops[key === 'Home' ? 0 : tops.length - 1], state.open.length > 0);
    if (key === 'Escape') return state.open.length ? { state: { open: [], focus } } : null;
    if ((key === 'ArrowDown' || key === 'ArrowUp') && hasChildren(current)) {
      const list = focusable(current!.items);
      return { state: { open: focus, focus: [focus[0], list[key === 'ArrowDown' ? 0 : list.length - 1].key] } };
    }
    return null;
  }
  const parent = focus.slice(0, -1);
  const siblings = focusable(itemAtPath(items, parent)?.items);
  const to = (item: MenuItem | undefined) => (item ? { state: { open: parent, focus: [...parent, item.key] } } : null);
  switch (key) {
    case 'ArrowDown':
    case 'ArrowUp':
      return to(step(siblings, focus[depth - 1], key === 'ArrowDown' ? 1 : -1));
    case 'Home':
      return to(siblings[0]);
    case 'End':
      return to(siblings[siblings.length - 1]);
    case 'ArrowRight':
      return hasChildren(current) ? enter() : openTop(step(tops, focus[0], 1), true);
    case 'ArrowLeft':
      return depth > 2 ? { state: { open: parent.slice(0, -1), focus: parent } } : openTop(step(tops, focus[0], -1), true);
    case 'Escape':
      return { state: { open: parent.slice(0, -1), focus: parent } };
  }
  return null;
};

// ---- trees

export interface TreeRow<T = MenuItem> {
  item: T;
  depth: number;
  group: boolean;
  open: boolean;
}

/** the rows of a tree with these open groups */
export const flattenTree = <T extends { key: string; items?: T[]; hidden?: boolean }>(items: readonly T[], open: ReadonlySet<string>, depth = 0): TreeRow<T>[] =>
  items
    .filter((i) => !i.hidden)
    .flatMap((item) => {
      const group = !!item.items?.some((i) => !i.hidden);
      const isOpen = group && open.has(item.key);
      return [{ item, depth, group, open: isOpen }, ...(isOpen ? flattenTree(item.items!, open, depth + 1) : [])];
    });

/** accordion: an opened group closes its open siblings */
export const toggleOpen = (items: MenuItem[], open: ReadonlySet<string>, key: string, accordion = false): Set<string> => {
  const next = new Set(open);
  if (next.delete(key)) return next;
  if (accordion) {
    const path = pathToKey(items, key) || [key];
    for (const i of (path.length > 1 && itemAtPath(items, path.slice(0, -1))?.items) || items) next.delete(i.key);
  }
  return next.add(key);
};

// ---- checkboxes in a tree: only leaves are stored

export interface TreeNode {
  key: string;
  label: string;
  icon?: IconName;
  items?: TreeNode[];
}
export const leafKeys = (n: TreeNode): string[] => (n.items?.length ? n.items.flatMap(leafKeys) : [n.key]);
export const checkState = (n: TreeNode, checked: ReadonlySet<string>): 'on' | 'off' | 'part' => {
  const leaves = leafKeys(n);
  const on = leaves.filter((k) => checked.has(k)).length;
  return on === 0 ? 'off' : on === leaves.length ? 'on' : 'part';
};
export const toggleChecked = (n: TreeNode, checked: ReadonlySet<string>): Set<string> => {
  const next = new Set(checked);
  const on = checkState(n, checked) !== 'on';
  for (const k of leafKeys(n)) on ? next.add(k) : next.delete(k);
  return next;
};

// ---- tabs

export interface TabLike {
  key: string;
  title: string;
}
/** the active one moves to its right neighbour, like in browsers */
export const closeTab = <T extends TabLike>(tabs: T[], key: string, active: string | null): { tabs: T[]; active: string | null } => {
  const i = tabs.findIndex((t) => t.key === key);
  if (i < 0) return { tabs, active };
  const next = tabs.filter((t) => t.key !== key);
  return { tabs: next, active: active !== key ? active : (next[Math.min(i, next.length - 1)]?.key ?? null) };
};
export const renameTab = <T extends TabLike>(tabs: T[], key: string, title: string): T[] => (title.trim() ? tabs.map((t) => (t.key === key ? { ...t, title: title.trim() } : t)) : tabs);
export const moveItem = <T>(list: T[], from: number, to: number): T[] => {
  const next = list.slice();
  const [x] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(list.length - 1, to)), 0, x);
  return next;
};
/** where a dragged item goes: past a neighbour once its centre crosses the neighbour's */
export const dropIndex = (spots: { x: number; w: number }[], from: number, centre: number): number => {
  let to = from;
  for (let i = from + 1; i < spots.length; i++) if (centre > spots[i].x + spots[i].w / 2) to = i;
  for (let i = from - 1; i >= 0; i--) if (centre < spots[i].x + spots[i].w / 2) to = i;
  return to;
};

// ---- splitter

export type SplitSize = number | `${number}%`;
export const splitToPx = (size: SplitSize, total: number) => (typeof size === 'number' ? size : (parseFloat(size) / 100) * total);
/** in the unit of `like` */
export const splitFromPx = (px: number, total: number, like: SplitSize): SplitSize => (typeof like === 'number' || !total ? Math.round(px) : `${Number(((px / total) * 100).toFixed(2))}%`);
export const clampSplit = (px: number, total: number, o: { min?: number; max?: number; minOther?: number } = {}): number => {
  const high = Math.min(total - (o.minOther || 0), o.max ?? Infinity);
  const low = Math.min(o.min || 0, total);
  return Math.round(Math.max(low, Math.min(Math.max(low, high), px)));
};

// ---- floating windows

export interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Area {
  w: number;
  h: number;
}
/** `keep` pixels of the title bar always stay inside */
export const clampWindowPos = (r: WindowRect, area: Area, keep = 48) => ({
  x: Math.round(Math.max(Math.min(0, keep - r.w), Math.min(Math.max(0, area.w - Math.min(keep, r.w)), r.x))),
  y: Math.round(Math.max(0, Math.min(Math.max(0, area.h - 40), r.y))),
});
export const clampWindowSize = (r: WindowRect, area: Area, min: Area) => ({
  w: Math.round(Math.max(min.w, Math.min(Math.max(min.w, area.w - r.x), r.w))),
  h: Math.round(Math.max(min.h, Math.min(Math.max(min.h, area.h - r.y), r.h))),
});

// ---- breadcrumb, pages

/** what to show of `count` crumbs: the first, 'more', the last ones */
export const collapseCrumbs = (count: number, max?: number): (number | 'more')[] => {
  const all = Array.from({ length: count }, (_, i) => i);
  return !max || max < 2 || count <= max ? all : [0, 'more', ...all.slice(count - (max - 1))];
};

/** 1 … 4 [5] 6 … 20: 0 is a gap */
export const pageNumbers = (page: number, pages: number, around = 1): number[] => {
  const width = around * 2 + 5;
  if (pages <= width) return Array.from({ length: pages }, (_, i) => i + 1);
  const from = Math.max(3, Math.min(page - around, pages - 2 - around * 2));
  const to = Math.min(pages - 2, Math.max(page + around, 3 + around * 2));
  const middle = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return [1, from > 3 ? 0 : 2, ...middle, to < pages - 2 ? 0 : pages - 1, pages];
};

// ---- a header that hides while one scrolls down

export interface ScrollHideState {
  hidden: boolean;
  y: number;
  moved: number;
}
export const scrollHideStep = (s: ScrollHideState, y: number, height: number, threshold = 8): ScrollHideState => {
  if (y <= height) return { hidden: false, y, moved: 0 };
  const dy = y - s.y;
  const moved = s.moved >= 0 === dy >= 0 ? s.moved + dy : dy;
  if (moved > threshold && !s.hidden) return { hidden: true, y, moved: 0 };
  if (moved < -threshold && s.hidden) return { hidden: false, y, moved: 0 };
  return { hidden: s.hidden, y, moved };
};
