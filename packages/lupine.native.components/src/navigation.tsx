import { Child, escapeUsed, For, gesture, Handle, MaybeSignal, onBack, Platform, ScrollView, Show, Style, Text, TextInput, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import { onKey, shortcutText } from './keys';
import { openOverlay, SideMenu } from './overlay';
import { closeTab, collapseCrumbs, dropIndex, flattenTree, groupKeys, hasChildren, itemAtPath, menuBarKey, MenuItem, MenuState, moveItem, pathToKey, renameTab, toggleOpen, visibleItems } from './nav-logic';
import { col, theme } from './theme';
import { Badge, Icon, IconButton, isWide, Line, Str, val } from './ui';
import type { IconName } from './icons';
import * as icons from 'lupine.core/icons';

// ---- breadcrumb

export interface Crumb {
  label: Str;
  icon?: IconName;
  onPress?: () => void;
}
/** What is in the middle becomes "…" (touch it to see everything) where there are more than max, on narrow windows more than narrowMax. */
export const Breadcrumb = (p: { items: MaybeSignal<Crumb[]>; onSelect?: (index: number) => void; separator?: 'chevron' | 'slash'; max?: number; narrowMax?: number; testID?: string }) => {
  const [all, setAll] = createSignal(false);
  const id = p.testID || 'crumb';
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingVertical: 4 }}>
      {() => {
        const items = val(p.items);
        return collapseCrumbs(items.length, all() ? undefined : isWide() ? p.max : (p.narrowMax ?? 3)).map((n, i) => [
          i > 0 && (p.separator === 'slash' ? <Text style={{ marginHorizontal: 6, fontSize: 14, color: col('textTertiary') }}>/</Text> : <Icon name={icons.chevronRight} size={14} color={col('textTertiary')} style={{ marginHorizontal: 4 }} />),
          n === 'more' ? (
            <View testID={`${id}-more`} onPress={() => setAll(true)} style={{ paddingHorizontal: 4, paddingVertical: 4 }}>
              <Icon name={icons.ellipsis} size={16} color={col('textSecondary')} />
            </View>
          ) : (
            <View
              testID={`${id}-${n}`}
              onPress={n === items.length - 1 ? undefined : () => (items[n].onPress?.(), p.onSelect?.(n))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, maxWidth: 220 }}
            >
              {items[n].icon && <Icon name={items[n].icon!} size={15} color={col(n === items.length - 1 ? 'text' : 'textSecondary')} />}
              <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 14, color: col(n === items.length - 1 ? 'text' : 'textSecondary'), fontWeight: n === items.length - 1 ? '600' : 'normal' }}>{items[n].label}</Text>
            </View>
          ),
        ]);
      }}
    </View>
  );
};

// ---- tabs at the top

export interface Tab {
  key: string;
  title: Str;
  icon?: IconName;
  badge?: () => number;
}

/** position: where between the tabs the line is (a number such as 1.5 while pages are swiped). Tabs that don't fill the width share it. */
const TabStrip = (p: { tabs: Tab[]; position: () => number; onPress: (index: number) => void; testID?: string }) => {
  const [spots, setSpots] = createSignal<{ x: number; width: number }[]>([]);
  const [width, setWidth] = createSignal(0);
  let scroller: Handle;
  const at = (position: number) => {
    const i = Math.max(0, Math.min(p.tabs.length - 1, Math.floor(position)));
    const [a, b, f] = [spots()[i], spots()[i + 1], position - i];
    return !a ? { x: 0, width: 0 } : b && f > 0 ? { x: a.x + (b.x - a.x) * f, width: a.width + (b.width - a.width) * f } : a;
  };
  const active = createMemo(() => Math.round(p.position()));
  createEffect(() => {
    const spot = at(active());
    if (width() && spot.width) scroller.scrollTo({ x: Math.max(0, spot.x + spot.width / 2 - width() / 2) });
  });
  return (
    <View testID={p.testID} style={{ backgroundColor: col('header') }}>
      <ScrollView horizontal showsIndicator={false} ref={(h) => (scroller = h)} onLayout={(l) => setWidth(l.width)}>
        <View style={{ flexDirection: 'row', minWidth: () => width() || '100%' }}>
          {p.tabs.map((tab, i) => {
            const color = () => theme().c[active() === i ? 'primary' : 'textSecondary'];
            return (
              <View
                testID={`${p.testID || 'tab'}-${tab.key}`} feedback={false} onPress={() => p.onPress(i)}
                onLayout={(l) => setSpots((s) => Object.assign([...s], { [i]: { x: l.x, width: l.width } }))}
                style={{ flexGrow: 1, flexDirection: 'row', height: 46, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 16 }}
              >
                {tab.icon && <Icon name={tab.icon} size={18} color={color} />}
                <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '500', color }}>{tab.title}</Text>
                {tab.badge && (() => (tab.badge!() ? <Badge count={tab.badge!} /> : null))}
              </View>
            );
          })}
          <View
            pointerEvents='none' transition={() => (p.position() % 1 ? 0 : 200)}
            style={{ position: 'absolute', bottom: 0, left: 0, height: 3, borderRadius: 1.5, backgroundColor: col('primary'), width: () => at(p.position()).width, translateX: () => at(p.position()).x }}
          />
        </View>
      </ScrollView>
      <Line />
    </View>
  );
};

/** Tabs with their content below; a page is created on its first visit and kept. */
export const Tabs = (p: { tabs: (Tab & { content?: () => Child })[]; active?: () => string; onChange?: (key: string) => void; style?: Style<ViewStyle>; testID?: string }) => {
  const [own, setOwn] = createSignal(p.tabs[0]?.key);
  const active = p.active ?? own;
  const index = createMemo(() => Math.max(0, p.tabs.findIndex((x) => x.key === active())));
  return (
    <View style={p.style}>
      <TabStrip tabs={p.tabs} position={index} testID={p.testID} onPress={(i) => (setOwn(p.tabs[i].key), p.onChange?.(p.tabs[i].key))} />
      {p.tabs.some((x) => x.content) && (
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          {p.tabs.map((tab, i) => <KeptPage on={() => index() === i}>{tab.content}</KeptPage>)}
        </View>
      )}
    </View>
  );
};

/** true from the first time on that fn is true */
export const latch = (fn: () => boolean) => {
  let was = false;
  return createMemo(() => (was = was || fn()));
};

const KeptPage = (p: { on: () => boolean; children?: () => Child }) => {
  const visited = latch(p.on);
  const page = (Array.isArray(p.children) ? p.children[0] : p.children) as (() => Child) | undefined;
  return <View style={{ flexGrow: 1, flexShrink: 1, display: () => (p.on() ? 'flex' : 'none') }}>{() => (visited() ? untrack(() => page?.()) : null)}</View>;
};

/** Tabs whose pages are swiped. It needs a bounded height, such as flex: 1. */
export const SlideTabs = (p: { tabs: (Tab & { content: () => Child })[]; active?: () => string; onChange?: (key: string) => void; style?: Style<ViewStyle>; testID?: string }) => {
  const find = () => Math.max(0, p.tabs.findIndex((x) => x.key === p.active?.()));
  const [page, setPage] = createSignal(untrack(find));
  const [position, setPosition] = createSignal(page());
  const [seen, setSeen] = createSignal<ReadonlySet<number>>(new Set([page()]));
  const go = (i: number) => {
    setPage(i);
    p.onChange?.(p.tabs[i].key);
  };
  createEffect(() => {
    if (p.active) setPage(find());
  });
  createEffect(() => {
    const i = page();
    if (!untrack(seen).has(i)) setSeen((s) => new Set(s).add(i));
  });
  return (
    <View style={{ flex: 1, ...p.style }}>
      <TabStrip tabs={p.tabs} position={position} testID={p.testID} onPress={go} />
      <ScrollView
        horizontal paging page={page} onPage={go} showsIndicator={false} style={{ flex: 1 }} testID={p.testID && `${p.testID}-pages`}
        onScroll={(s) => {
          if (!s.width) return;
          setPosition(Math.max(0, Math.min(p.tabs.length - 1, Math.round((s.x / s.width) * 1000) / 1000)));
          // the page that comes into view
          const next = s.x / s.width > page() ? page() + 1 : page() - 1;
          if (p.tabs[next] && !seen().has(next)) setSeen((x) => new Set(x).add(next));
        }}
      >
        {p.tabs.map((tab, i) => (
          <View style={{ width: '100%', height: '100%' }}><Show when={() => seen().has(i)}>{tab.content}</Show></View>
        ))}
      </ScrollView>
    </View>
  );
};

// ---- tabs to open, close, rename and move

export interface EditableTab {
  key: string;
  title: string;
  icon?: IconName;
  /** not saved */
  dirty?: boolean;
  closable?: boolean;
}
/** The list belongs to the app: onChange gets the new one. Double tap renames; drag moves (on phones after a long press). */
export const EditableTabs = (p: {
  tabs: () => EditableTab[]; active: () => string | null; onChange: (tabs: EditableTab[], active: string | null) => void; onAdd?: () => void; onClose?: (key: string) => void; rename?: boolean; right?: Child; content?: (tab: EditableTab) => Child; style?: Style<ViewStyle>; testID?: string;
}) => {
  const id = p.testID || 'tabs';
  const [editing, setEditing] = createSignal<string | null>(null);
  const [drag, setDrag] = createSignal<{ key: string; from: number; to: number; dx: number } | null>(null);
  let finish: (() => void) | null = null; // the name that is being edited
  const widths = new Map<string, number>();
  const spots = () => {
    let x = 0;
    return p.tabs().map(({ key }) => ({ x: (x += widths.get(key) || 0) - (widths.get(key) || 0), w: widths.get(key) || 0 }));
  };
  const keys = createMemo(() => p.tabs().map((x) => x.key), { equals: (a, b) => a.join('\n') === b.join('\n') });
  const close = (key: string) => {
    p.onClose?.(key);
    const next = closeTab(p.tabs(), key, p.active());
    p.onChange(next.tabs, next.active);
  };
  const mouse = Platform.OS === 'macos' || Platform.OS === 'windows' || (Platform.OS === 'web' && isWide());

  const shift = (key: string) => {
    const d = drag();
    if (!d) return 0;
    const i = keys().indexOf(key);
    if (i === d.from) return d.dx;
    return d.to > d.from && i > d.from && i <= d.to ? -widths.get(d.key)! : d.to < d.from && i >= d.to && i < d.from ? widths.get(d.key)! : 0;
  };

  const TabView = (q: { tabKey: string }) => {
    const tab = createMemo(() => p.tabs().find((x) => x.key === q.tabKey) || { key: q.tabKey, title: '' } as EditableTab);
    const on = () => p.active() === q.tabKey;
    const start = () => setDrag({ key: q.tabKey, from: keys().indexOf(q.tabKey), to: keys().indexOf(q.tabKey), dx: 0 });
    let armed = mouse;
    let text = '';
    const done = () => {
      if (editing() !== q.tabKey) return;
      setEditing(null);
      finish = null;
      p.onChange(renameTab(p.tabs(), q.tabKey, text), p.active());
    };
    return (
      <View
        onLayout={(l) => widths.set(q.tabKey, l.width)}
        transition={() => (drag() && drag()!.key !== q.tabKey ? 150 : 0)}
        style={{
          flexDirection: 'row', alignItems: 'center', paddingRight: 8, borderTopLeftRadius: 8, borderTopRightRadius: 8, translateX: () => shift(q.tabKey), opacity: () => (drag()?.key === q.tabKey ? 0.8 : 1),
          backgroundColor: () => (on() ? theme().c.bgElevated : 'transparent'),
        }}
      >
        {/* the close button isn't part of what is dragged: in a browser the press would go to what has grabbed the pointer */}
        <View
          testID={`${id}-tab-${q.tabKey}`} grabTouches={() => mouse || drag()?.key === q.tabKey}
          onTouch={gesture({
            slop: 6,
            onTap: () => {
              if (editing() !== q.tabKey) finish?.();
              p.onChange(p.tabs(), q.tabKey);
            },
            onDoubleTap: p.rename === false ? undefined : () => {
              text = tab().title;
              finish = done;
              setEditing(q.tabKey);
            },
            onLongPress: () => ((armed = true), start()),
            onPan: (g) => {
              if (!armed || editing()) return;
              if (!drag()) start();
              const d = drag()!;
              const all = spots();
              setDrag({ ...d, dx: g.dx, to: dropIndex(all, d.from, all[d.from].x + all[d.from].w / 2 + g.dx) });
            },
            onEnd: () => {
              armed = mouse;
              const d = drag();
              setDrag(null);
              if (d && d.to !== d.from) p.onChange(moveItem(p.tabs(), d.from, d.to), p.active());
            },
          })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingLeft: 12, paddingRight: 4 }}
        >
          {() => tab().dirty && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: col('primary') }} />}
          {() => tab().icon && <Icon name={tab().icon!} size={16} color={() => theme().c[on() ? 'primary' : 'textSecondary']} />}
          {() =>
            editing() === q.tabKey ? (
              <TextInput
                bare autoFocus value={untrack(tab).title} onChangeText={(v) => (text = v)} onSubmit={done} onBlur={done} returnKey='done' testID={`${id}-rename`}
                style={{ width: 110, fontSize: 14, color: col('inputText'), backgroundColor: col('inputBg') }}
              />
            ) : (
              <Text numberOfLines={1} style={{ maxWidth: 160, fontSize: 14, fontWeight: () => (on() ? '600' : 'normal'), color: () => theme().c[on() ? 'text' : 'textSecondary'] }}>{() => tab().title}</Text>
            )
          }
        </View>
        {() =>
          tab().closable !== false && (
            <View testID={`${id}-close-${q.tabKey}`} onPress={() => close(q.tabKey)} style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.x} size={13} color={col('textSecondary')} />
            </View>
          )
        }
      </View>
    );
  };

  return (
    <View style={p.style}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', paddingTop: 6, paddingHorizontal: 6, backgroundColor: col('hover') }}>
        <ScrollView horizontal showsIndicator={false} style={{ flexGrow: 0, flexShrink: 1 }}>
          <View style={{ flexDirection: 'row' }}>
            <For each={keys}>{(key) => <TabView tabKey={key} />}</For>
          </View>
        </ScrollView>
        {p.onAdd && <IconButton name={icons.plus} size={18} color={col('textSecondary')} onPress={p.onAdd} testID={`${id}-add`} />}
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>{p.right}</View>
      </View>
      <Line />
      {p.content && (
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <For each={keys}>{(key) => <KeptPage on={() => p.active() === key}>{() => p.content!(p.tabs().find((x) => x.key === key)!)}</KeptPage>}</For>
        </View>
      )}
    </View>
  );
};

// ---- tree of pages

/** A menu of several levels. Groups open and close, the active item's groups are open. */
export const NavTree = (p: { items: MaybeSignal<MenuItem[]>; active?: () => string | null | undefined; onSelect?: (item: MenuItem) => void; open?: string[] | 'all'; accordion?: boolean; indent?: number; testID?: string }) => {
  const items = () => val(p.items);
  const [open, setOpen] = createSignal<ReadonlySet<string>>(new Set(p.open === 'all' ? groupKeys(untrack(items)) : p.open));
  const path = createMemo(() => (p.active?.() ? pathToKey(items(), p.active!()!) || [] : []));
  createEffect(() => {
    const groups = path().slice(0, -1);
    if (groups.some((k) => !untrack(open).has(k))) setOpen((s) => new Set([...s, ...groups]));
  });
  const rows = createMemo(() => flattenTree(items(), open()));
  const byKey = createMemo(() => new Map(rows().map((r) => [r.item, r])));
  // below the text of their parent
  const indent = (depth: number) => (depth ? depth * (p.indent ?? 16) + (items().some((i) => i.icon) ? 14 : 0) : 0);
  const pick = (item: MenuItem) => {
    if (item.disabled) return;
    if (hasChildren(item)) return setOpen(toggleOpen(items(), open(), item.key, p.accordion));
    item.onPress?.();
    p.onSelect?.(item);
  };
  return (
    <View testID={p.testID}>
      <For each={() => rows().map((r) => r.item)}>
        {(item) => {
          const row = createMemo(() => byKey().get(item), { equals: (a, b) => a?.depth === b?.depth && a?.open === b?.open });
          if (item.divider) return <Line style={{ marginVertical: 6, marginHorizontal: 18 }} />;
          const on = () => p.active?.() === item.key;
          const inPath = () => !on() && path().includes(item.key);
          const color = () => theme().c[item.disabled ? 'textDisabled' : on() ? 'primary' : 'sidebarText'];
          return (
            <View
              testID={`tree-${item.key}`} onPress={() => pick(item)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, marginHorizontal: 8, paddingRight: 10, borderRadius: 8, paddingLeft: () => 10 + indent(row()?.depth || 0), backgroundColor: () => (on() ? theme().c.selected : 'transparent') }}
            >
              {item.icon && <Icon name={item.icon} size={20} color={() => (inPath() ? theme().c.primary : color())} />}
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: () => (on() || inPath() ? '600' : 'normal'), color }}>{item.label}</Text>
              {item.badge && (() => (item.badge!() ? <Badge count={item.badge!} /> : null))}
              {hasChildren(item) && <Icon name={() => (row()?.open ? icons.chevronDown : icons.chevronRight)} size={16} color={col('textTertiary')} />}
            </View>
          );
        }}
      </For>
    </View>
  );
};

// ---- menu bar

const panelWidth = 220;
const menuRow = 36;

/** A desktop menu bar; on narrow windows a button that opens the same items as a tree. With a keyboard: arrows, Enter, Escape. */
export const MenuBar = (p: { items: MenuItem[]; onSelect?: (item: MenuItem) => void; active?: () => string | null | undefined; left?: Child; right?: Child; collapse?: 'auto' | 'never'; testID?: string }) => {
  const id = p.testID || 'menubar';
  const [drawer, setDrawer] = createSignal(false);
  const [state, setState] = createSignal<MenuState>({ open: [], focus: [] });
  const tops = new Map<string, Handle>();
  const wide = () => p.collapse === 'never' || isWide();
  const pick = (item: MenuItem) => {
    if (item.disabled) return;
    setState({ open: [], focus: [] });
    item.onPress?.();
    p.onSelect?.(item);
  };
  onKey((k) => {
    if (!state().open.length) return;
    const r = menuBarKey(p.items, state(), k.key);
    if (r && k.key === 'Escape') escapeUsed(); // the menus closed: not also back
    if (r) setState(r.state);
    if (r?.select) pick(r.select);
  });

  // the open menus: panels beside each other, or the submenu inside where there is no room
  let remove: (() => void) | null = null;
  const shown = createMemo(() => state().open.length > 0);
  createEffect(() => {
    if (shown() && !remove) remove = openOverlay(() => <Menus />);
    else if (!shown()) {
      remove?.();
      remove = null;
    }
  });
  onCleanup(() => remove?.());

  const Menus = () => {
    onBack(() => void setState({ open: [], focus: [] }));
    const beside = () => windowInfo().width >= 640;
    const rowsOf = (items: MenuItem[] | undefined, depth: number, path: string[]): { item: MenuItem; depth: number; path: string[] }[] =>
      visibleItems(items).flatMap((item) => {
        const own = [...path, item.key];
        return [{ item, depth, path: own }, ...(!beside() && state().open[own.length - 1] === item.key && hasChildren(item) ? rowsOf(item.items, depth + 1, own) : [])];
      });
    const places = createMemo(() => {
      const open = state().open;
      const r = tops.get(open[0])?.measure();
      if (!r) return [];
      const list = [{ path: open.slice(0, 1), x: Math.max(4, Math.min(r.pageX, windowInfo().width - panelWidth - 4)), y: r.pageY + r.height + 2 }];
      if (beside())
        for (let i = 1; i < open.length; i++) {
          const last = list[i - 1];
          const siblings = visibleItems(itemAtPath(p.items, open.slice(0, i))?.items);
          const above = siblings.slice(0, siblings.findIndex((s) => s.key === open[i])).reduce((sum, s) => sum + (s.divider ? 9 : menuRow), 0);
          const right = last.x + panelWidth + 2;
          list.push({ path: open.slice(0, i + 1), x: right + panelWidth < windowInfo().width ? right : last.x - panelWidth - 2, y: last.y + above });
        }
      return list;
    });
    return (
      <>
        <View
          testID={`${id}-mask`} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} catchTouches
          onTouch={(e) => {
            if (e.type !== 'start') return;
            // another menu of the bar: at once
            for (const [key, h] of tops) {
              const r = h.measure();
              if (e.point.pageX >= r.pageX && e.point.pageX < r.pageX + r.width && e.point.pageY >= r.pageY && e.point.pageY < r.pageY + r.height && key !== state().open[0] && hasChildren(itemAtPath(p.items, [key]))) return setState({ open: [key], focus: [key] });
            }
            setState({ open: [], focus: [] });
          }}
        />
        {() =>
          places().map((place) => (
            <View
              catchTouches
              style={{
                position: 'absolute', left: place.x, top: place.y, width: panelWidth, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: col('border'), backgroundColor: col('bgElevated'), boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
              }}
            >
              {rowsOf(itemAtPath(p.items, place.path)?.items, 0, place.path).map(({ item, depth, path }) =>
                item.divider ? (
                  <Line style={{ marginVertical: 4 }} />
                ) : (
                  <View
                    testID={`${id}-${item.key}`}
                    onHover={(inside) => inside && setState((s) => ({ ...s, focus: path }))}
                    onPress={() => (!hasChildren(item) ? pick(item) : !item.disabled && setState((s) => ({ open: s.open[path.length - 1] === item.key ? path.slice(0, -1) : path, focus: path })))}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 10, height: menuRow, marginHorizontal: 5, paddingRight: 8, paddingLeft: 9 + depth * 14, borderRadius: 6, opacity: item.disabled ? 0.4 : 1,
                      backgroundColor: () => (state().focus.join('/') === path.join('/') || state().open[path.length - 1] === item.key ? theme().c.hover : 'transparent'),
                    }}
                  >
                    {item.icon && <Icon name={item.icon} size={18} />}
                    <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: col('text') }}>{item.label}</Text>
                    {item.shortcut && <Text style={{ fontSize: 13, color: col('textTertiary') }}>{shortcutText(item.shortcut)}</Text>}
                    {hasChildren(item) && <Icon name={beside() ? icons.chevronRight : icons.chevronDown} size={14} color={col('textTertiary')} />}
                  </View>
                )
              )}
            </View>
          ))
        }
      </>
    );
  };

  const top = (item: MenuItem) => {
    const on = () => state().open[0] === item.key;
    const current = () => !!p.active?.() && pathToKey(p.items, p.active!()!)?.[0] === item.key;
    if (item.divider) return <View style={{ width: 1, marginVertical: 10, backgroundColor: col('separator') }} />;
    return (
      <View
        testID={`${id}-${item.key}`} ref={(h) => tops.set(item.key, h)}
        onPress={() => (hasChildren(item) ? setState({ open: [item.key], focus: [item.key] }) : pick(item))}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 8, opacity: item.disabled ? 0.4 : 1, backgroundColor: () => (on() ? theme().c.hover : 'transparent') }}
      >
        {item.icon && <Icon name={item.icon} size={18} color={() => theme().c[current() ? 'primary' : 'headerText']} />}
        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: () => (current() ? '600' : 'normal'), color: () => theme().c[current() ? 'primary' : 'headerText'] }}>{item.label}</Text>
        {item.badge && (() => (item.badge!() ? <Badge count={item.badge!} /> : null))}
        {hasChildren(item) && <Icon name={icons.chevronDown} size={13} color={col('textTertiary')} />}
      </View>
    );
  };
  return (
    <View testID={p.testID} style={{ backgroundColor: col('header') }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 46, paddingHorizontal: 8 }}>
        {() => !wide() && <IconButton name={icons.menu} size={24} color={col('headerText')} onPress={() => setDrawer(true)} testID={`${id}-toggle`} />}
        {p.left}
        <View style={{ flex: 1, flexDirection: 'row', gap: 2 }}>{() => (wide() ? visibleItems(p.items).map(top) : null)}</View>
        {p.right}
      </View>
      <Line />
      <SideMenu visible={drawer} onClose={() => setDrawer(false)} testID={`${id}-drawer`}>
        <ScrollView style={{ flex: 1 }}>
          <NavTree items={p.items} active={p.active} open='all' onSelect={(item) => (setDrawer(false), p.onSelect?.(item))} />
        </ScrollView>
      </SideMenu>
    </View>
  );
};
