// The blocks that lay out others: the page, sections, boxes, columns, grids, scrolling parts, the frame's slot.

import { createSignal, gesture, insets, media, MediaValue, MediaValues, onMount, Platform, ScrollView, serverRequest, Size, Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { defineBlock, FieldDef } from './registry';
import { hrefOf, num, slotOrDrop } from './common';
import type { BlockArgs } from '../render/args';
import type { CmsNode, I18nText } from '../shared/model';
import { cmsText, L } from '../shared/i18n';
import { colorValue, swatchNow } from '../render/style';
import { stopsOf } from '../shared/swatches';


/** below this width the columns are below each other */
const FROM_OPTIONS = [
  { value: 'mobileAbove', label: L('blocks.tabletAndWider768', 'Tablet and wider (768+)') },
  { value: 'tabletAbove', label: L('blocks.laptopAndWider992', 'Laptop and wider (992+)') },
  { value: 'desktopAbove', label: L('blocks.largeScreensOnly1400', 'Large screens only (1400+)') },
  { value: 'base', label: L('blocks.alwaysSideBySide', 'Always side by side') },
];
type From = 'base' | 'mobileAbove' | 'tabletAbove' | 'desktopAbove';
const byWidth = <T,>(from: From, narrow: T, wide: T): T | (() => T) => (from === 'base' ? wide : media<T>({ base: narrow, [from]: wide } as MediaValues<T>));

/** the keys of a Section's style that lay out its content (they go to the inner, centered box) */
const INNER = new Set(['gap', 'flexDirection', 'alignItems', 'justifyContent', 'flexWrap']);
const split = (style: { [key: string]: unknown }) => {
  const outer: { [key: string]: any } = {};
  const inner: { [key: string]: any } = {};
  for (const k of Object.keys(style)) (INNER.has(k) ? inner : outer)[k] = style[k];
  return { outer, inner };
};

/**
 * The press of a box: its link and its event; a box that does something gets a little smaller while a finger is on
 * it (0.97, back when it goes or moves away; a music app's cards), not in the designer. Spread on the View and put `scale`
 * in its style.
 */
const pressable = (b: BlockArgs) => {
  const href = hrefOf(b);
  const onPress = b.on('press');
  if ((!href && !onPress) || b.ctx.editing) return { testID: b.testID, href, onPress, scale: {} };
  const [down, setDown] = createSignal(false);
  return {
    testID: b.testID, href, onPress, transition: 140,
    onTouch: gesture({ onStart: () => setDown(true), onPan: (g) => Math.hypot(g.dx, g.dy) > 8 && setDown(false), onEnd: () => setDown(false) }),
    scale: { scale: () => (down() ? 0.97 : 1) },
  };
};
/** a View that may be pressed (see pressable) */
const PressView = (p: { b: BlockArgs; style: any; children?: any }) => {
  const { scale, ...props } = pressable(p.b);
  return <View {...props} style={{ ...p.style, ...scale }}>{p.children}</View>;
};

/**
 * An app draws under the status bar (and the home indicator): the outer page leaves room for them. Their color: the
 * background of the first block at the top (a global block: of what is in it), otherwise the page's.
 */
const edgeColor = (b: BlockArgs, nodes: CmsNode[] | undefined, last = false): unknown => {
  let n = nodes?.[last ? nodes.length - 1 : 0];
  for (let depth = 0; n && depth < 4; depth++) {
    if (n.type === '$ref') n = n.ref ? b.ctx.globals[n.ref]?.root : undefined;
    if (!n) break;
    const bg = n.style?.base?.backgroundColor;
    if (bg !== undefined && bg !== '') return colorValue(bg, b.ctx.site);
    const kids = n.slots?.default;
    n = kids?.[last ? kids.length - 1 : 0];
  }
  return b.view.backgroundColor ?? col('bg');
};
const isApp = Platform.OS !== 'web';

defineBlock({
  type: 'Page',
  label: L('blocks.page', 'Page'),
  category: 'layout',
  icon: icons.appWindow,
  hidden: true,
  fields: [{ name: 'scroll', type: 'switch', label: L('blocks.scrolls', 'Scrolls'), default: true, hint: L('blocks.offTheContentIs', 'Off: the content is as high as the window; use Scroll blocks inside') }],
  slots: [
    { name: 'top', label: L('blocks.fixedTop', 'Fixed top') },
    { name: 'default', label: L('blocks.content', 'Content') },
    { name: 'bottom', label: L('blocks.fixedBottom', 'Fixed bottom') },
  ],
  defaults: { style: { base: { backgroundColor: '$bg' } } },
  // open: once the page is shown (in the browser or the app, not on the server): a bookmark, a flow that marks it read
  events: ['open'],
  render: (b) => {
    const opened = b.on('open');
    if (opened && !serverRequest()) onMount(() => opened());
    // the page inside its frame: a box, the frame scrolls
    if (b.ctx.inFrame)
      return (
        <View testID={b.testID} style={b.view}>
          {b.slot('top')}
          {slotOrDrop(b)}
          {b.slot('bottom')}
        </View>
      );
    const content = slotOrDrop(b);
    // the designer: thin places to drop into the fixed top and bottom while they are empty
    const edge = (name: string, text: string) =>
      b.ctx.editing && !b.hasSlot(name) ? (
        <View testID={`s:${b.node.id}:${name}`} style={{ height: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: col('bgSecondary'), borderColor: col('separator'), borderBottomWidth: name === 'top' ? 1 : 0, borderTopWidth: name === 'bottom' ? 1 : 0 }}>
          <Text style={{ fontSize: 11, color: col('textTertiary') }}>{text}</Text>
        </View>
      ) : (
        b.slot(name)
      );
    // an app: room for the status bar above, the home indicator below (a fixed bottom: below it; or at the end of
    // what scrolls)
    const app = isApp && !b.ctx.editing;
    const top = b.node.slots?.top?.length ? b.node.slots.top : b.node.slots?.default;
    const bottom = b.hasSlot('bottom');
    const inset = (side: 'top' | 'bottom', color?: unknown) =>
      app ? <View style={{ height: () => insets()[side], backgroundColor: color as any, flexShrink: 0 }} /> : null;
    return (
      <View testID={b.testID} style={{ flex: 1, ...b.view }}>
        {inset('top', edgeColor(b, top))}
        {edge('top', cmsText('blocks.dropFixedTop', '+ fixed top', b.ctx.lang))}
        {b.get('scroll') === false ? (
          <View style={{ flex: 1 }}>{content}</View>
        ) : (
          <ScrollView style={{ flex: 1 }}>
            {content}
            {bottom ? null : inset('bottom')}
          </ScrollView>
        )}
        {edge('bottom', cmsText('blocks.dropFixedBottom', '+ fixed bottom', b.ctx.lang))}
        {bottom ? inset('bottom', edgeColor(b, b.node.slots?.bottom, true)) : null}
      </View>
    );
  },
});

defineBlock({
  type: 'Section',
  label: L('blocks.section', 'Section'),
  category: 'layout',
  icon: icons.rows2,
  fields: [
    {
      name: 'width', type: 'select', label: L('blocks.contentWidth', 'Content width'), default: 'contained',
      options: [{ value: 'contained', label: L('blocks.centered', 'Centered') }, { value: 'full', label: L('blocks.fullWidth2', 'Full width') }],
    },
    { name: 'maxWidth', type: 'number', label: L('blocks.maxWidth', 'Max width'), default: 1200, showIf: { field: 'width', in: ['contained'] } },
  ],
  slots: ['default'],
  events: ['press'],
  defaults: { style: { base: { paddingVertical: 32, paddingHorizontal: 16, gap: 16 }, tabletAbove: { paddingVertical: 56, paddingHorizontal: 24 } } },
  render: (b) => {
    const { outer, inner } = split(b.view as any);
    const full = b.get('width') === 'full';
    return (
      <PressView b={b} style={{ alignSelf: 'stretch', ...outer }}>
        <View style={{ width: '100%', maxWidth: full ? '100%' : num(b.get('maxWidth'), 1200), alignSelf: 'center', ...inner }}>{slotOrDrop(b)}</View>
      </PressView>
    );
  },
});

defineBlock({
  type: 'Box',
  label: L('blocks.box', 'Box'),
  category: 'layout',
  icon: icons.square,
  slots: ['default'],
  events: ['press'],
  render: (b) => <PressView b={b} style={b.view}>{slotOrDrop(b)}</PressView>,
});

defineBlock({
  type: 'Row',
  label: L('blocks.row', 'Row'),
  category: 'layout',
  icon: icons.columns2,
  slots: [{ name: 'default', direction: 'row' }],
  events: ['press'],
  defaults: { style: { base: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' } } },
  render: (b) => <PressView b={b} style={b.view}>{slotOrDrop(b)}</PressView>,
});

defineBlock({
  type: 'Columns',
  label: L('blocks.columns', 'Columns'),
  category: 'layout',
  icon: icons.columns2,
  fields: [
    { name: 'from', type: 'select', label: L('blocks.sideBySideFrom', 'Side by side from'), default: 'mobileAbove', options: FROM_OPTIONS },
    { name: 'gap', type: 'number', label: L('blocks.gap', 'Gap'), default: 24 },
  ],
  slots: [{ name: 'default', accepts: ['Column'], direction: 'row' }],
  defaults: {
    slots: {
      default: [
        { type: 'Column', slots: { default: [] } },
        { type: 'Column', slots: { default: [] } },
      ],
    },
  },
  render: (b) => {
    const from = (b.get<From>('from') || 'mobileAbove') as From;
    return (
      <View testID={b.testID} style={{ flexDirection: byWidth<'column' | 'row'>(from, 'column', 'row'), gap: num(b.get('gap'), 24), ...b.view }}>
        {slotOrDrop(b, 'default', '+ Column', { up: { ...b.ctx.up, columnsFrom: from } })}
      </View>
    );
  },
});
// the children of Columns know from which width they are beside each other
const columnsFrom = (b: BlockArgs): From => ((b.ctx.up?.columnsFrom as From) || 'mobileAbove');

defineBlock({
  type: 'Column',
  label: L('blocks.column', 'Column'),
  category: 'layout',
  icon: icons.panelLeft,
  parents: ['Columns'],
  fields: [
    { name: 'share', type: 'number', label: L('blocks.shareOfTheWidth', 'Share of the width'), default: 1, min: 0, hint: L('blocks.n1And2The', '1 and 2: the second is twice as wide') },
    { name: 'width', type: 'number', label: L('blocks.fixedWidthPx', 'Fixed width (px)'), default: 0, hint: L('blocks.n0ByItsShare', '0: by its share') },
  ],
  slots: ['default'],
  events: ['press'],
  defaults: { style: { base: { gap: 16 } } },
  render: (b) => {
    const from = columnsFrom(b);
    const width = num(b.get('width'), 0);
    const share = num(b.get('share'), 1);
    const size = width
      ? { width: byWidth<Size>(from, 'auto', width), flexGrow: 0, flexShrink: 0 }
      : { flexGrow: byWidth(from, 0, share), flexBasis: byWidth<Size>(from, 'auto', 0), flexShrink: byWidth(from, 0, 1) };
    return <PressView b={b} style={{ ...size, ...b.view }}>{slotOrDrop(b)}</PressView>;
  },
});

export const colsField = (name: string, label: I18nText, d: number): FieldDef => ({ name, type: 'number', label, default: d, min: 0, max: 12, group: 'columns' });
/** the columns of a grid on each size of screen (0: as on the smaller ones) */
export const colsFields = (d: [number, number, number, number]) => [
  colsField('cols', L('blocks.columnsOnPhones', 'Columns on phones'), d[0]),
  colsField('colsMobileAbove', L('blocks.columnsOnTablets768', 'Columns on tablets (768+)'), d[1]),
  colsField('colsTabletAbove', L('blocks.columnsOnLaptops992', 'Columns on laptops (992+)'), d[2]),
  colsField('colsDesktopAbove', L('blocks.columnsOnLargeScreens', 'Columns on large screens (1400+)'), d[3]),
];
/** the width of a cell (a share of the row); one: one column everywhere */
export const cellWidth = (b: BlockArgs): { width: Size | MediaValue<Size>; one: boolean } => {
  const pct = (n: number): Size => `${Math.round((100 / Math.max(1, n)) * 10000) / 10000}%` as Size;
  const c0 = num(b.get('cols'), 1) || 1;
  const c1 = num(b.get('colsMobileAbove'), 0) || c0;
  const c2 = num(b.get('colsTabletAbove'), 0) || c1;
  const c3 = num(b.get('colsDesktopAbove'), 0) || c2;
  const same = c0 === c1 && c1 === c2 && c2 === c3;
  return { width: same ? pct(c0) : media<Size>({ base: pct(c0), mobileAbove: pct(c1), tabletAbove: pct(c2), desktopAbove: pct(c3) }), one: same && c0 === 1 };
};
defineBlock({
  type: 'Grid',
  label: L('blocks.grid', 'Grid'),
  category: 'layout',
  icon: icons.grid,
  fields: [...colsFields([1, 2, 3, 0]), { name: 'gap', type: 'number', label: L('blocks.gap', 'Gap'), default: 16 }],
  slots: [{ name: 'default', direction: 'row' }],
  render: (b) => {
    const gap = num(b.get('gap'), 16);
    const { width } = cellWidth(b);
    if (!b.hasSlot() && b.ctx.editing) return <View testID={b.testID} style={b.view}>{slotOrDrop(b)}</View>;
    return (
      <View testID={b.testID} style={b.view}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2, marginBottom: -gap }}>
          {b.items().map((child) => <View style={{ width, paddingHorizontal: gap / 2, paddingBottom: gap }}>{child}</View>)}
        </View>
      </View>
    );
  },
});

defineBlock({
  type: 'Scroll',
  label: L('blocks.scrollArea', 'Scroll area'),
  category: 'layout',
  icon: icons.chevronsUpDown,
  fields: [{ name: 'horizontal', type: 'switch', label: L('blocks.sideways', 'Sideways'), default: false }],
  slots: ['default'],
  defaults: { style: { base: { flex: 1 } } },
  render: (b) => (
    <ScrollView testID={b.testID} horizontal={b.get('horizontal') === true} style={b.view}>
      {slotOrDrop(b)}
    </ScrollView>
  ),
});

defineBlock({
  type: 'Spacer',
  label: L('blocks.space', 'Space'),
  category: 'layout',
  icon: icons.separatorHorizontal,
  defaults: { style: { base: { height: 24 } } },
  fields: [
    { name: 'fill', type: 'switch', label: L('blocks.fillTheFreeSpace', 'Fill the free space'), default: false, hint: L('blocks.inARowWhat', 'In a row: what comes after it goes to the end') },
  ],
  render: (b) => <View testID={b.testID} style={b.get('fill') === true ? { ...b.view, flexGrow: 1, flexShrink: 1 } : b.view} />,
});

defineBlock({
  type: 'Divider',
  label: L('blocks.line', 'Line'),
  category: 'layout',
  icon: icons.minus,
  defaults: { style: { base: { height: 1, backgroundColor: '$separator', marginVertical: 8 } } },
  render: (b) => <View testID={b.testID} style={b.view} />,
});

// ---- a decorative line (under the title of a group): its colors are those of a swatch

const DECO_KINDS: [string, string][] = [
  ['solid', 'Solid'],
  ['gradient', 'Gradient'],
  ['fade', 'Fading out'],
  ['glow', 'Glowing'],
  ['neon', 'Neon (its colors in turn)'],
  ['laser', 'Laser (a light runs along)'],
  ['shine', 'Gradient with a shine'],
  ['wave', 'Moving stripes'],
  ['bands', 'Moving bands'],
  ['dots', 'Dots'],
  ['dashes', 'Dashes'],
];

defineBlock({
  type: 'Deco',
  label: L('blocks.deco', 'Decorative line'),
  category: 'layout',
  icon: icons.sparkles ?? icons.minus,
  fields: [
    { name: 'kind', type: 'select', label: L('blocks.decoKind', 'Kind'), default: 'gradient', bindable: true, options: DECO_KINDS.map(([value, english]) => ({ value, label: L(`blocks.deco.${value}`, english) })) },
    { name: 'swatch', type: 'swatch', label: L('blocks.decoColors', 'Colors (of a swatch)'), default: '', bindable: true, hint: L('blocks.decoColorsHint', 'None: the color of the site') },
    { name: 'height', type: 'number', label: L('blocks.decoHeight', 'Height'), default: 4, min: 1, max: 24 },
    { name: 'length', type: 'plain', label: L('blocks.decoLength', 'Length'), default: '100%', hint: L('blocks.decoLengthHint', '100%, 40%, or points: 64') },
    { name: 'move', type: 'switch', label: L('blocks.decoMove', 'Moves'), default: true },
  ],
  render: (b) => {
    const h = Math.max(1, Math.min(24, num(b.get('height'), 4)));
    const len = String(b.get('length') || '100%');
    const width = /^\d+(\.\d+)?$/.test(len) ? Number(len) : len;
    const move = b.get('move') !== false && !b.ctx.editing;
    const [w, setW] = createSignal(0);
    const colors = (): string[] => {
      const look = swatchNow(b.get('swatch'), b.ctx.site);
      const list = look ? stopsOf(look.image || look.color || '') : [];
      const primary = colorValue('$primary', b.ctx.site);
      return list.length ? list : [String(typeof primary === 'function' ? primary() : primary)];
    };
    const at = (i: number) => () => colors()[Math.min(i, colors().length - 1)];
    const grad = (list: string[]) => `linear-gradient(90deg, ${(list.length > 1 ? list : [list[0], list[0]]).join(', ')})`;
    const box = { height: h, borderRadius: h / 2, width: width as any, overflow: 'hidden' as const };
    const fill = { position: 'absolute' as const, top: 0, bottom: 0, left: 0, right: 0, borderRadius: h / 2 };
    const sweep = (color: string | (() => string), ms: number) => (
      <View
        repeat={() => (move && w() ? { prop: 'translateX', from: -w() * 0.35, to: w(), duration: ms } : null)}
        style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '30%', backgroundColor: color as any, opacity: 0.9 }}
      />
    );
    const tiles = (stripes: boolean) => {
      const tile = stripes ? 20 : 40;
      const css = () => {
        const [a, c = a, d = c] = colors();
        return stripes ? `linear-gradient(120deg, ${a} 0%, ${a} 50%, ${c} 50%, ${c} 75%, ${d} 75%, ${d} 100%)` : `linear-gradient(90deg, ${a} 0%, ${c} 33%, ${d} 66%, ${a} 100%)`;
      };
      return (
        <View repeat={move ? { prop: 'translateX', from: -tile, to: 0, duration: 1500 } : null} style={{ flexDirection: 'row', position: 'absolute', top: 0, bottom: 0, left: 0, width: tile * 100 }}>
          {Array.from({ length: 100 }, () => <View style={{ width: tile, height: h, backgroundImage: css as any }} />)}
        </View>
      );
    };
    const marks = (dash: boolean) => (
      <View style={{ flexDirection: 'row', gap: dash ? h * 2 : h, position: 'absolute', top: 0, left: 0 }}>
        {Array.from({ length: 120 }, (_, i) => <View style={{ width: dash ? h * 4 : h, height: h, borderRadius: h / 2, backgroundColor: at(i % 3) as any }} />)}
      </View>
    );
    const inner = (kind: string) => {
      switch (kind) {
        case 'solid':
          return <View style={{ ...fill, backgroundColor: at(0) as any }} />;
        case 'fade':
          return <View style={{ ...fill, backgroundImage: (() => `linear-gradient(90deg, ${colors()[0]}, ${colors()[0]}00)`) as any }} />;
        case 'glow':
          return <View style={{ ...fill, backgroundColor: at(0) as any, boxShadow: (() => `0 0 ${h * 2}px ${colors()[0]}`) as any }} />;
        case 'neon':
          return [0, 1, 2].map((i) => (
            <View
              repeat={move && i > 0 ? { prop: 'opacity', from: 0, to: 1, duration: 1000, alternate: true, offset: i === 2 ? 1000 : 0, rest: i === 2 ? 1000 : 0 } : null}
              style={{ ...fill, backgroundColor: at(i) as any, boxShadow: (() => `0 0 ${h * 2}px ${colors()[Math.min(i, colors().length - 1)]}`) as any }}
            />
          ));
        case 'laser':
          return [<View style={{ ...fill, backgroundColor: colorValue('$separator', b.ctx.site, b.ctx.on) as any }} />, sweep(at(0), 2000)];
        case 'shine':
          return [<View style={{ ...fill, backgroundImage: (() => grad(colors())) as any }} />, sweep('rgba(255,255,255,0.55)', 3000)];
        case 'wave':
          return tiles(true);
        case 'bands':
          return tiles(false);
        case 'dots':
          return marks(false);
        case 'dashes':
          return marks(true);
      }
      return <View style={{ ...fill, backgroundImage: (() => grad(colors())) as any }} />;
    };
    const align = (b.view as any).alignSelf ? {} : { alignSelf: 'flex-start' as const };
    return (
      <View testID={b.testID} onLayout={(e) => setW(e.width)} style={{ ...box, ...align, ...b.view }}>
        {() => inner(String(b.get('kind') || 'gradient'))}
      </View>
    );
  },
});

defineBlock({
  type: 'Slot',
  label: L('blocks.pageContent', 'Page content'),
  category: 'layout',
  icon: icons.layoutTemplate,
  render: (b) => {
    const inner = b.ctx.inner;
    if (inner) return <View testID={b.testID} style={{ flexGrow: 1, ...b.view }}>{b.render(inner.root, inner.ctx)}</View>;
    if (!b.ctx.editing) return null;
    return (
      <View testID={b.testID} style={{ minHeight: 160, flexGrow: 1, borderWidth: 2, borderColor: col('primary'), borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg'), ...b.view }}>
        <Text style={{ color: col('primary'), fontSize: 14 }}>{cmsText('blocks.pageGoesHere', 'The page goes here', b.ctx.lang)}</Text>
      </View>
    );
  },
});
