// Menus: a row or a column of links (the header, a line under it), a side menu (a tree), the links of a footer, a
// button with a menu, a breadcrumb and a language switch. Each shows a menu of the site (Site › Menus: prop menu,
// resolved by the server for the visitor: MenuView) or its own items. A menu's docs are MenuRoot and MenuItem nodes
// (hidden blocks: the schema of a menu for the server and for agents).

import { Child, createSignal, Handle, media, onCleanup, Show, Text, View } from 'lupine.native.core';
import { col, Icon, showPopover, theme, webHref } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import type { MenuLink } from '../shared/model';
import { isObject } from '../shared/model';
import { resolveText, Settled } from '../shared/values';
import type { BlockArgs } from '../render/args';
import { scopeOf } from '../render/context';
import { isExternal, navigator, pathIn } from '../render/nav';
import { runActions } from '../render/actions';
import { colorValue } from '../render/style';
import { defineBlock, FieldDef } from './registry';
import { L } from '../shared/i18n';
import { buttonView } from './basic';
import { iconOf, num } from './common';

/** where a view is in the window */
const rectOf = (h: Handle) => {
  const m = h.measure();
  return { x: m.pageX, y: m.pageY, width: m.width, height: m.height };
};

// ---- the items: of the site's menu, or the block's own

const LINK_FIELDS: FieldDef[] = [
  { name: 'label', type: 'text', label: L('blocks.text', 'Text'), default: L('blocks.item', 'Item') },
  { name: 'link', type: 'link', label: L('blocks.goesTo', 'Goes to'), default: '/' },
];
const MENU_FIELD: FieldDef = {
  name: 'menu', type: 'menu', label: L('blocks.siteMenu', 'Menu of the site'), default: '',
  hint: L('blocks.siteMenuHint', 'Site › Menus. None: the items below.'),
};
const itemsField = (def: unknown[]): FieldDef => ({
  name: 'items', type: 'list', label: L('blocks.items', 'Items'), default: def as any,
  fields: [...LINK_FIELDS, { name: 'icon', type: 'icon', label: L('blocks.icon', 'Icon') }, { name: 'children', type: 'list', label: L('blocks.subItems', 'Sub items'), fields: LINK_FIELDS }],
  showIf: { field: 'menu', in: [''] },
});
const SAMPLE = [{ label: L('blocks.home', 'Home'), link: '/' }, { label: L('blocks.blog', 'Blog'), link: '/blog' }, { label: L('blocks.about', 'About'), link: '/about' }];
const ACTIVE_FIELD: FieldDef = { name: 'activeColor', type: 'color', label: L('blocks.colorOfTheCurrent', 'Color of the current page'), default: '$primary' };
const DEPTH_FIELD: FieldDef = { name: 'depth', type: 'number', label: L('blocks.levels', 'Levels shown'), default: 3, min: 1, max: 6 };
const COLLAPSE_FIELD: FieldDef = {
  name: 'collapse', type: 'select', label: L('blocks.onNarrowScreens', 'On narrow screens'), default: 'none',
  options: [
    { value: 'none', label: L('blocks.alwaysShown', 'Always shown') },
    { value: 'mobileAbove', label: L('blocks.aButtonOnPhones', 'A ☰ button on phones (< 768)') },
    { value: 'tabletAbove', label: L('blocks.aButtonBelow992', 'A ☰ button below 992') },
  ],
};

/** the page shown is below an item's address (/blog for /blog/12): when no item of the menu is the page's */
const withPrefixTrail = (links: MenuLink[], path: string): MenuLink[] => {
  const any = (l: MenuLink[]): boolean => l.some((x) => x.trail || x.active || any(x.items));
  if (any(links)) return links;
  const mark = (l: MenuLink[]): MenuLink[] =>
    l.map((x) => {
      const items = mark(x.items);
      const href = x.href && !x.external ? x.href.split(/[?#]/)[0] : '';
      const below = !!href && href !== '/' && (path === href || path.startsWith(href + '/'));
      return below || items.some((k) => k.trail) ? { ...x, items, trail: true } : { ...x, items };
    });
  return mark(links);
};

/** the block's own items (the list of the panel) as links */
const ownLinks = (b: BlockArgs): MenuLink[] => {
  const s = scopeOf(b.ctx);
  const here = b.ctx.path;
  const conv = (rows: unknown, prefix: string): MenuLink[] =>
    (Array.isArray(rows) ? rows : []).filter(isObject).map((it, i) => {
      const link = typeof it.link === 'string' ? it.link.trim() : '';
      const items = conv(it.children, `${prefix}-${i}`);
      const external = !!link && isExternal(link);
      const active = !!link && !external && here === link.split(/[?#]/)[0];
      return { id: `${prefix}-${i}`, label: resolveText(new Settled(it.label) as any, s), ...(link ? { href: link } : {}), ...(external ? { external } : {}), ...(it.icon ? { icon: it.icon } : {}), ...(active ? { active } : {}), ...(active || items.some((x) => x.trail) ? { trail: true } : {}), items };
    });
  return conv(b.get('items'), b.node.id);
};

/** the items of a menu block: the site's menu that it names, or its own (also when that menu isn't there) */
export const linksOf = (b: BlockArgs): { links: MenuLink[]; missing?: string; title?: string } => {
  const id = b.get<string>('menu');
  const depth = Math.max(1, Math.min(num(b.get('depth'), 6), 6));
  const cut = (l: MenuLink[], level: number): MenuLink[] => l.map((x) => ({ ...x, items: level + 1 < depth ? cut(x.items, level + 1) : [] }));
  if (typeof id === 'string' && id) {
    const m = b.ctx.menus()?.[id];
    if (m) return { links: cut(withPrefixTrail(m.items, b.ctx.path), 0), title: m.title };
    return { links: cut(withPrefixTrail(ownLinks(b), b.ctx.path), 0), missing: id };
  }
  return { links: cut(withPrefixTrail(ownLinks(b), b.ctx.path), 0) };
};

/** what a press on an item does (and its address on the web: an <a href>); done: closes the panel it is in first */
const linkProps = (b: BlockArgs, l: MenuLink, done?: () => void): { href?: string; onPress?: () => void } => {
  if (b.ctx.editing) return {};
  if (l.action === 'logout') return { onPress: () => (done?.(), void runActions([{ action: 'member.logout' }], b.ctx)) };
  if (!l.href) return {};
  if (l.external || l.newWindow) {
    const url = l.external ? l.href : pathIn(l.href, b.ctx.lang, b.ctx.site);
    return { onPress: () => (done?.(), navigator.open(url)) };
  }
  const target = pathIn(l.href, b.ctx.lang, b.ctx.site);
  return { href: webHref(target), onPress: () => (done?.(), navigator.go(target)) };
};

/** in the designer: the menu that the block names isn't there (it shows its own items) */
const missingNote = (b: BlockArgs, missing?: string) =>
  b.ctx.editing && missing ? (
    <Text style={{ fontSize: 11, color: col('warning') }}>{`menu ${missing}?`}</Text>
  ) : null;

const badgeView = (text?: string) =>
  text ? (
    <View style={{ paddingHorizontal: 6, borderRadius: 8, backgroundColor: col('primary'), justifyContent: 'center' }}>
      <Text style={{ fontSize: 11, lineHeight: 16, color: col('onPrimary'), fontWeight: '600' }}>{text}</Text>
    </View>
  ) : null;

/** the colors and the size of the texts of a menu: the node's text style over these */
const looks = (b: BlockArgs) => {
  const active = colorValue(b.get<string>('activeColor') || '$primary', b.ctx.site);
  const own = b.style as any;
  const normal = own.color ?? colorValue('$text', b.ctx.site);
  const size = own.fontSize ?? 15;
  return { active, normal, size, own };
};

/** an item in a list below each other (a panel, a side menu, a dropdown): icon, label, badge, a line under it */
const rowEntry = (b: BlockArgs, l: MenuLink, o: { level?: number; done?: () => void; small?: boolean; strong?: boolean; right?: Child } = {}) => {
  const lk = looks(b);
  const on = !!l.active;
  const icon = iconOf(l.icon);
  return (
    <View
      {...linkProps(b, l, o.done)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingLeft: (o.level || 0) * 14, paddingRight: 4 }}
    >
      {icon ? <Icon name={icon} size={16} color={on ? (lk.active as any) : col('textSecondary')} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ ...lk.own, fontSize: o.small ? 14 : lk.size, color: on ? lk.active : lk.normal, ...(on || o.strong ? { fontWeight: '600' } : null) } as any}>{l.label}</Text>
        {l.description ? <Text style={{ fontSize: 12, color: col('textSecondary') }}>{l.description}</Text> : null}
      </View>
      {badgeView(l.badge)}
      {o.right}
    </View>
  );
};

/** all the levels of items below each other (indented): a dropdown, the ☰ panel */
const columnList = (b: BlockArgs, links: MenuLink[], done?: () => void, level = 0): Child[] =>
  links.flatMap((l) => [rowEntry(b, l, { level, done, small: level > 0, strong: level === 0 && l.items.length > 0 }), ...columnList(b, l.items, done, level + 1)]);

/** a global block in a panel (a mega menu) */
const panelView = (b: BlockArgs, id: string): Child => {
  const doc = b.ctx.globals[id];
  if (!doc || b.ctx.refs.includes(doc.id)) return null;
  return b.render(doc.root, { ...b.ctx, refs: [...b.ctx.refs, doc.id], overrides: {}, editing: false });
};

// ---- Menu: a row (or a column) of links; sub menus and mega menus open below an item

defineBlock({
  type: 'Menu',
  label: L('blocks.menu', 'Menu'),
  category: 'navigation',
  icon: icons.menu,
  styleKind: 'text',
  fields: [
    MENU_FIELD,
    itemsField(SAMPLE),
    { name: 'direction', type: 'select', label: L('blocks.direction', 'Direction'), default: 'row', options: [{ value: 'row', label: L('blocks.inARow', 'In a row') }, { value: 'column', label: L('blocks.inAColumn', 'In a column') }] },
    {
      name: 'look', type: 'select', label: L('blocks.look', 'Look'), default: 'links',
      options: [
        { value: 'links', label: L('blocks.links', 'Links') }, { value: 'underline', label: L('blocks.aLineUnder', 'A line under') },
        { value: 'pills', label: L('blocks.pills', 'Pills') }, { value: 'buttons', label: L('blocks.buttons', 'Buttons') },
      ],
    },
    COLLAPSE_FIELD,
    { name: 'gap', type: 'number', label: L('blocks.gap', 'Gap'), default: 20 },
    ACTIVE_FIELD,
    DEPTH_FIELD,
    { name: 'panelWidth', type: 'number', label: L('blocks.panelWidth', 'Width of a panel'), default: 560, hint: L('blocks.panelWidthHint', 'An item that opens a global block (a mega menu)') },
  ],
  render: (b) => {
    const { links, missing } = linksOf(b);
    const row = b.get('direction') !== 'column';
    const look = String(b.get('look') || 'links');
    const gap = num(b.get('gap'), 20);
    const collapse = String(b.get('collapse') || 'none');
    const lk = looks(b);
    // an item of the row: its look (the current page's item, or the one above it, stands out)
    const topEntry = (l: MenuLink, opens: boolean, press?: () => void, ref?: (h: Handle) => void) => {
      const on = !!(l.active || l.trail);
      const icon = iconOf(l.icon);
      const box: { [key: string]: unknown } =
        look === 'underline' ? { paddingVertical: 8, borderBottomWidth: 2, borderColor: on ? lk.active : 'transparent' }
        : look === 'pills' ? { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, backgroundColor: on ? (() => theme().c.primaryBg) : 'transparent' }
        : look === 'buttons' ? { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: on ? lk.active : (() => theme().c.border), ...(on ? { backgroundColor: lk.active } : null) }
        : { paddingVertical: 4 };
      const color = look === 'buttons' && on ? (() => theme().c.onPrimary) : on ? lk.active : lk.normal;
      const link = opens ? {} : linkProps(b, l);
      return (
        <View ref={ref} testID={b.ctx.editing ? undefined : `menu-item-${l.id}`} {...link} onPress={opens ? press : link.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, ...box } as any}>
          {icon ? <Icon name={icon} size={16} color={color as any} /> : null}
          <Text style={{ ...lk.own, fontSize: lk.size, color, ...(on ? { fontWeight: '600' } : null) } as any}>{l.label}</Text>
          {badgeView(l.badge)}
          {opens ? <Icon name={icons.chevronDown} size={14} color={col('textTertiary')} /> : null}
        </View>
      );
    };
    // a sub menu or a panel: opened by a press, over the page (in the overlay at the root: a view can't be drawn
    // over what comes after its parent)
    const opener = (l: MenuLink) => {
      let own: Handle | undefined;
      const open = () => {
        if (!own) return;
        const width = l.panel ? num(b.get('panelWidth'), 560) : 220;
        showPopover(rectOf(own), (close) => (l.panel ? <View>{panelView(b, l.panel)}</View> : <View style={{ gap: 2 }}>{columnList(b, l.items, close)}</View>), {
          arrow: false, align: 'start', width, testID: 'cms-submenu',
        });
      };
      return topEntry(l, true, b.ctx.editing ? undefined : open, (h) => (own = h));
    };
    const item = (l: MenuLink, column: boolean, done?: () => void) => {
      if (column) return <View style={{ gap: 0 }}>{columnList(b, [l], done)}</View>;
      return l.items.length || l.panel ? opener(l) : topEntry(l, false);
    };
    const list = (dir: 'row' | 'column', done?: () => void) => (
      <View style={{ flexDirection: dir, flexWrap: dir === 'row' ? 'wrap' : 'nowrap', alignItems: dir === 'row' ? 'center' : 'stretch', gap: dir === 'row' ? gap : 2 }}>
        {links.map((l) => item(l, dir === 'column', done))}
        {missingNote(b, missing)}
      </View>
    );
    if (collapse !== 'mobileAbove' && collapse !== 'tabletAbove') return <View testID={b.testID} style={b.view}>{list(row ? 'row' : 'column')}</View>;
    // narrow: a ☰ button; its panel has the items below each other
    const [open, setOpen] = createSignal(false);
    let own: Handle | undefined;
    let shut: (() => void) | null = null;
    // (a finger on ☰ while it is open lands on the panel's mask, which closes it; a press from code closes it here)
    const toggle = () => {
      if (shut) return shut();
      if (!own) return;
      setOpen(true);
      shut = showPopover(rectOf(own), (close) => list('column', close), {
        arrow: false, align: 'end', width: 260, testID: 'cms-menu-panel',
        onClose: () => ((shut = null), setOpen(false)),
      });
    };
    onCleanup(() => shut?.());
    return (
      <View testID={b.testID} style={b.view}>
        <View style={{ display: media({ base: 'none', [collapse]: 'flex' }) as any }}>{list(row ? 'row' : 'column')}</View>
        <View style={{ display: media({ base: 'flex', [collapse]: 'none' }) as any, alignItems: 'flex-end' }}>
          <View ref={(h: Handle) => (own = h)} testID='cms-menu-toggle' onPress={b.ctx.editing ? undefined : toggle} style={{ padding: 6 }}>
            <Icon name={() => (open() ? icons.x : icons.menu)} size={24} color={col('text')} />
          </View>
        </View>
      </View>
    );
  },
});

// ---- SideMenu: a tree; the items above the current page are open

defineBlock({
  type: 'SideMenu',
  label: L('blocks.sideMenu', 'Side menu'),
  category: 'navigation',
  icon: icons.panelLeft,
  styleKind: 'text',
  fields: [
    MENU_FIELD,
    itemsField([{ label: L('blocks.home', 'Home'), link: '/' }, { label: L('blocks.docs', 'Docs'), link: '/docs', children: [{ label: L('blocks.gettingStarted', 'Getting started'), link: '/docs/start' }] }]),
    {
      name: 'from', type: 'select', label: L('blocks.whichItems', 'Which items'), default: 'all',
      options: [{ value: 'all', label: L('blocks.allItems', 'All') }, { value: 'section', label: L('blocks.theCurrentSection', 'Those below the current top item') }],
    },
    { name: 'title', type: 'switch', label: L('blocks.showTitle', 'A title above'), default: false },
    { name: 'openAll', type: 'switch', label: L('blocks.openAll', 'All levels open'), default: false },
    {
      name: 'look', type: 'select', label: L('blocks.look', 'Look'), default: 'filled',
      options: [{ value: 'filled', label: L('blocks.filled', 'The current one filled') }, { value: 'line', label: L('blocks.aLineAtTheSide', 'A line at the side') }, { value: 'plain', label: L('blocks.plain', 'Plain') }],
    },
    COLLAPSE_FIELD,
    ACTIVE_FIELD,
    DEPTH_FIELD,
  ],
  render: (b) => {
    const got = linksOf(b);
    let links = got.links;
    let title = got.title || '';
    if (b.get('from') === 'section') {
      const top = links.find((l) => l.trail);
      links = top ? top.items : b.ctx.editing ? links : [];
      title = top ? top.label : title;
    }
    const look = String(b.get('look') || 'filled');
    const openAll = b.get('openAll') === true || !!b.ctx.editing;
    const lk = looks(b);
    const tree = (list: MenuLink[], level: number): Child[] =>
      list.map((l) => {
        const kids = l.items;
        const [open, setOpen] = createSignal(openAll || !!l.trail);
        const on = !!l.active;
        const toggle = () => setOpen(!open());
        const link = linkProps(b, l);
        const press = kids.length && !l.href && !l.action ? toggle : link.onPress;
        const icon = iconOf(l.icon);
        return (
          <View>
            <View
              testID={b.ctx.editing ? undefined : `side-item-${l.id}`} href={link.href} onPress={b.ctx.editing ? undefined : press}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingLeft: 10 + level * 14, paddingRight: 6, borderRadius: look === 'filled' ? 8 : 0,
                ...(look === 'filled' && on ? { backgroundColor: () => theme().c.primaryBg } : null),
                ...(look === 'line' ? { borderLeftWidth: 2, borderColor: on ? lk.active : 'transparent' } : null),
              } as any}
            >
              {icon ? <Icon name={icon} size={16} color={on ? (lk.active as any) : col('textSecondary')} /> : null}
              <Text style={{ ...lk.own, flex: 1, fontSize: level ? Math.max(lk.size - 1, 12) : lk.size, color: on ? lk.active : lk.normal, ...(on || (level === 0 && kids.length) ? { fontWeight: '600' } : null) } as any}>{l.label}</Text>
              {badgeView(l.badge)}
              {kids.length ? (
                <View testID={b.ctx.editing ? undefined : `side-toggle-${l.id}`} onPress={b.ctx.editing ? undefined : toggle} style={{ padding: 2 }}>
                  <Icon name={() => (open() ? icons.chevronDown : icons.chevronRight)} size={14} color={col('textTertiary')} />
                </View>
              ) : null}
            </View>
            {kids.length ? <Show when={open}>{() => <View>{tree(kids, level + 1)}</View>}</Show> : null}
          </View>
        );
      });
    const body = () => (
      <View style={{ gap: 1 }}>
        {b.get('title') === true && title ? <Text style={{ fontSize: 12, fontWeight: '700', color: col('textSecondary'), paddingHorizontal: 10, paddingBottom: 6, textTransform: 'uppercase' } as any}>{title}</Text> : null}
        {tree(links, 0)}
        {missingNote(b, got.missing)}
      </View>
    );
    const collapse = String(b.get('collapse') || 'none');
    if (collapse !== 'mobileAbove' && collapse !== 'tabletAbove') return <View testID={b.testID} style={b.view}>{body()}</View>;
    // narrow: a bar that opens the tree in place
    const [shown, setShown] = createSignal(false);
    return (
      <View testID={b.testID} style={b.view}>
        <View style={{ display: media({ base: 'none', [collapse]: 'flex' }) as any }}>{body()}</View>
        <View style={{ display: media({ base: 'flex', [collapse]: 'none' }) as any }}>
          <View testID='cms-side-toggle' onPress={b.ctx.editing ? undefined : () => setShown(!shown())} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 10 }}>
            <Icon name={() => (shown() ? icons.x : icons.menu)} size={20} color={col('text')} />
            <Text style={{ fontSize: 15, fontWeight: '600', color: col('text') }}>{title || '…'}</Text>
          </View>
          <Show when={shown}>{body}</Show>
        </View>
      </View>
    );
  },
});

// ---- FooterMenu: the first level are the titles of columns, their items below; items alone are a row of links

defineBlock({
  type: 'FooterMenu',
  label: L('blocks.footerMenu', 'Footer menu'),
  category: 'navigation',
  icon: icons.panelBottom,
  styleKind: 'text',
  fields: [
    MENU_FIELD,
    itemsField([
      { label: L('blocks.about', 'About'), link: '/about', children: [{ label: L('blocks.contact', 'Contact'), link: '/contact' }] },
      { label: L('blocks.help', 'Help'), link: '', children: [{ label: L('blocks.faq', 'FAQ'), link: '/faq' }] },
    ]),
    { name: 'columnWidth', type: 'number', label: L('blocks.columnWidth', 'Width of a column'), default: 160 },
    { name: 'gap', type: 'number', label: L('blocks.gap', 'Gap'), default: 32 },
    { name: 'titleColor', type: 'color', label: L('blocks.titleColor', 'Color of the titles'), default: '$text' },
  ],
  render: (b) => {
    const { links, missing } = linksOf(b);
    const lk = looks(b);
    const width = num(b.get('columnWidth'), 160);
    const gap = num(b.get('gap'), 32);
    const titleColor = colorValue(b.get<string>('titleColor') || '$text', b.ctx.site);
    const small = (l: MenuLink) => {
      const link = linkProps(b, l);
      return (
        <Text {...link} testID={b.ctx.editing ? undefined : `footer-item-${l.id}`} style={{ ...lk.own, fontSize: Math.max(lk.size - 1, 12), color: l.active ? lk.active : (lk.own.color ?? col('textSecondary')), paddingVertical: 3 } as any}>
          {l.label}
        </Text>
      );
    };
    const groups = links.filter((l) => l.items.length);
    const alone = links.filter((l) => !l.items.length);
    return (
      <View testID={b.testID} style={{ gap: 16, ...b.view }}>
        {groups.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {groups.map((g) => {
              const link = linkProps(b, g);
              return (
                <View style={{ width, gap: 4 }}>
                  <Text {...link} style={{ fontSize: lk.size, fontWeight: '700', color: titleColor, paddingBottom: 4 } as any}>{g.label}</Text>
                  {g.items.map(small)}
                </View>
              );
            })}
          </View>
        ) : null}
        {alone.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>{alone.map(small)}</View> : null}
        {missingNote(b, missing)}
      </View>
    );
  },
});

// ---- MenuButton: a button that opens a menu (an account menu: {{user.name}}, profile, sign out)

defineBlock({
  type: 'MenuButton',
  label: L('blocks.menuButton', 'Button with a menu'),
  category: 'navigation',
  icon: icons.chevronDown,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'text', label: L('blocks.text', 'Text'), default: L('blocks.more', 'More') },
    {
      name: 'kind', type: 'select', label: L('blocks.kind', 'Kind'), default: 'secondary',
      options: [
        { value: 'primary', label: L('blocks.main', 'Main') }, { value: 'secondary', label: L('blocks.normal', 'Normal') }, { value: 'outline', label: L('blocks.outline', 'Outline') },
        { value: 'ghost', label: L('blocks.plain', 'Plain') },
      ],
    },
    {
      name: 'size', type: 'select', label: L('blocks.size', 'Size'), default: 'medium',
      options: [{ value: 'small', label: L('blocks.small', 'Small') }, { value: 'medium', label: L('blocks.medium', 'Medium') }, { value: 'large', label: L('blocks.large', 'Large') }],
    },
    { name: 'icon', type: 'icon', label: L('blocks.icon', 'Icon'), default: '' },
    MENU_FIELD,
    itemsField([{ label: L('blocks.first', 'First'), link: '/' }, { label: L('blocks.second', 'Second'), link: '/about' }]),
    { name: 'align', type: 'select', label: L('blocks.menuOpensAt', 'The menu opens at'), default: 'start', options: [{ value: 'start', label: L('blocks.theLeft', 'The left') }, { value: 'end', label: L('blocks.theRight', 'The right') }] },
    { name: 'width', type: 'number', label: L('blocks.menuWidth', 'Width of the menu'), default: 220 },
    ACTIVE_FIELD,
    DEPTH_FIELD,
  ],
  render: (b) => {
    const { links, missing } = linksOf(b);
    let own: Handle | undefined;
    const open = () =>
      own &&
      showPopover(rectOf(own), (close) => <View style={{ gap: 2 }}>{columnList(b, links, close)}</View>, {
        arrow: false, align: b.get('align') === 'end' ? 'end' : 'start', width: num(b.get('width'), 220), testID: 'cms-menu-button-panel',
      });
    return (
      <View ref={(h: Handle) => (own = h)} style={{ alignSelf: 'flex-start' }}>
        {buttonView(b, b.ctx.editing ? undefined : () => void open())}
        {missingNote(b, missing)}
      </View>
    );
  },
});

// ---- Breadcrumb: the items above the current page in a menu (or the home page and the page's title)

defineBlock({
  type: 'Breadcrumb',
  label: L('blocks.breadcrumb', 'Breadcrumb'),
  category: 'navigation',
  icon: icons.chevronRight,
  styleKind: 'text',
  fields: [
    MENU_FIELD,
    { name: 'home', type: 'text', label: L('blocks.homeText', 'The home page'), default: L('blocks.home', 'Home'), hint: L('blocks.homeTextHint', 'Empty: not shown') },
    { name: 'separator', type: 'select', label: L('blocks.separator', 'Between'), default: '/', options: ['/', '›', '>', '·'].map((x) => ({ value: x, label: x })) },
    { name: 'current', type: 'switch', label: L('blocks.showCurrent', 'The current page at the end'), default: true },
    ACTIVE_FIELD,
  ],
  render: (b) => {
    const id = b.get<string>('menu');
    const m = typeof id === 'string' && id ? b.ctx.menus()?.[id] : undefined;
    const chain: MenuLink[] = [];
    let level = m ? withPrefixTrail(m.items, b.ctx.path) : [];
    for (let guard = 0; guard < 8; guard++) {
      const next = level.find((l) => l.trail || l.active);
      if (!next) break;
      chain.push(next);
      if (next.active) break;
      level = next.items;
    }
    const lk = looks(b);
    const s = scopeOf(b.ctx);
    const home = b.text('home');
    const homeText = typeof home === 'function' ? home() : home;
    const sep = String(b.get('separator') || '/');
    const parts: { label: string; link?: MenuLink }[] = [];
    if (homeText && chain[0]?.href !== '/') parts.push({ label: homeText, link: { id: 'home', label: homeText, href: '/', items: [] } });
    for (const l of chain) parts.push({ label: l.label, link: l });
    const last = chain[chain.length - 1];
    if (b.get('current') !== false) {
      const title = resolveText(b.ctx.title, s);
      if (last?.active) parts[parts.length - 1] = { label: last.label };
      else if (title && b.ctx.path !== '/') parts.push({ label: title });
    }
    return (
      <View testID={b.testID} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, ...b.view }}>
        {parts.flatMap((p, i) => [
          ...(i ? [<Text style={{ fontSize: lk.size - 1, color: col('textTertiary') }}>{sep}</Text>] : []),
          p.link && p.link.href ? (
            <Text {...linkProps(b, p.link)} style={{ ...lk.own, fontSize: lk.size - 1, color: lk.active } as any}>{p.label}</Text>
          ) : (
            <Text style={{ ...lk.own, fontSize: lk.size - 1, color: lk.own.color ?? col('textSecondary') } as any}>{p.label}</Text>
          ),
        ])}
        {missingNote(b, typeof id === 'string' && id && !m ? id : undefined)}
      </View>
    );
  },
});

// ---- LangSwitch: the languages of the site (the same page in another language)

const LANG_NAMES: { [code: string]: string } = { zh: '中文', 'zh-hans': '简体中文', 'zh-hant': '繁體中文', 'zh-cn': '简体中文', 'zh-tw': '繁體中文', en: 'English', ja: '日本語', ko: '한국어', fr: 'Français', de: 'Deutsch', es: 'Español', it: 'Italiano', pt: 'Português', ru: 'Русский' };

defineBlock({
  type: 'LangSwitch',
  label: L('blocks.langSwitch', 'Languages'),
  category: 'navigation',
  icon: icons.languages,
  styleKind: 'text',
  fields: [
    { name: 'look', type: 'select', label: L('blocks.look', 'Look'), default: 'links', options: [{ value: 'links', label: L('blocks.links', 'Links') }, { value: 'button', label: L('blocks.aButtonWithAMenu', 'A button with a menu') }] },
    { name: 'names', type: 'select', label: L('blocks.shown', 'Shown'), default: 'names', options: [{ value: 'names', label: L('blocks.langNames', 'Names (English, 中文)') }, { value: 'codes', label: L('blocks.langCodes', 'Codes (EN, ZH)') }] },
    { name: 'gap', type: 'number', label: L('blocks.gap', 'Gap'), default: 12 },
    ACTIVE_FIELD,
  ],
  render: (b) => {
    const langs = b.ctx.site.langs;
    const codes = b.get('names') === 'codes';
    const name = (l: string) => (codes ? l.toUpperCase() : b.ctx.site.langNames?.[l] || LANG_NAMES[l.toLowerCase()] || l);
    const lk = looks(b);
    const go = (l: string, done?: () => void) =>
      b.ctx.editing ? {} : { href: webHref(pathIn(b.ctx.path, l, b.ctx.site)), onPress: () => (done?.(), navigator.lang(l, { path: b.ctx.path, site: b.ctx.site })) };
    const entry = (l: string, done?: () => void) => {
      const on = l === b.ctx.lang;
      return (
        <Text testID={b.ctx.editing ? undefined : `lang-${l}`} {...go(l, done)} style={{ ...lk.own, fontSize: lk.size, color: on ? lk.active : lk.normal, paddingVertical: 4, ...(on ? { fontWeight: '600' } : null) } as any}>
          {name(l)}
        </Text>
      );
    };
    if (b.get('look') !== 'button')
      return <View testID={b.testID} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: num(b.get('gap'), 12), ...b.view }}>{langs.map((l) => entry(l))}</View>;
    let own: Handle | undefined;
    const open = () => own && showPopover(rectOf(own), (close) => <View style={{ gap: 2 }}>{langs.map((l) => entry(l, close))}</View>, { arrow: false, align: 'end', width: 160, testID: 'cms-lang-panel' });
    return (
      <View testID={b.testID} style={{ flexDirection: 'row', ...b.view }}>
        <View ref={(h: Handle) => (own = h)} testID={b.ctx.editing ? undefined : 'cms-lang-button'} onPress={b.ctx.editing ? undefined : () => void open()} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
          <Icon name={icons.globe} size={16} color={col('textSecondary')} />
          <Text style={{ ...lk.own, fontSize: lk.size, color: lk.normal } as any}>{name(b.ctx.lang)}</Text>
          <Icon name={icons.chevronDown} size={14} color={col('textTertiary')} />
        </View>
      </View>
    );
  },
});

// ---- the nodes of a menu (Site › Menus): never on a page

defineBlock({
  type: 'MenuRoot',
  label: L('blocks.menu', 'Menu'),
  category: 'navigation',
  hidden: true,
  slots: [{ name: 'default', accepts: ['MenuItem'] }],
  render: () => null,
});

defineBlock({
  type: 'MenuItem',
  label: L('blocks.menuItem', 'Menu item'),
  category: 'navigation',
  hidden: true,
  parents: ['MenuRoot', 'MenuItem'],
  fields: [
    { name: 'label', type: 'text', label: L('blocks.text', 'Text') },
    {
      name: 'to', type: 'select', label: L('blocks.goesTo', 'Goes to'), default: 'page',
      options: ['page', 'url', 'records', 'none', 'logout'].map((x) => ({ value: x, label: x })),
    },
    { name: 'page', type: 'plain', label: 'page' },
    { name: 'params', type: 'json', label: 'params' },
    { name: 'query', type: 'plain', label: 'query' },
    { name: 'hash', type: 'plain', label: 'hash' },
    { name: 'url', type: 'plain', label: 'url' },
    { name: 'collection', type: 'collection', label: 'collection' },
    { name: 'filter', type: 'json', label: 'filter' },
    { name: 'sort', type: 'json', label: 'sort' },
    { name: 'limit', type: 'number', label: 'limit' },
    { name: 'labelField', type: 'plain', label: 'labelField' },
    { name: 'recordPage', type: 'plain', label: 'recordPage' },
    { name: 'recordParam', type: 'plain', label: 'recordParam' },
    { name: 'newWindow', type: 'switch', label: 'newWindow' },
    { name: 'icon', type: 'icon', label: 'icon' },
    { name: 'description', type: 'text', label: 'description' },
    { name: 'badge', type: 'text', label: 'badge' },
    { name: 'show', type: 'select', label: 'show', options: ['all', 'guests', 'members'].map((x) => ({ value: x, label: x })) },
    { name: 'roles', type: 'json', label: 'roles' },
    { name: 'panel', type: 'plain', label: 'panel' },
  ],
  slots: [{ name: 'default', accepts: ['MenuItem'] }],
  render: () => null,
});
