// The blocks that lay out others: the page, sections, boxes, columns, grids, scrolling parts, the frame's slot.

import { insets, media, MediaValue, MediaValues, Platform, ScrollView, Size, Text, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { defineBlock, FieldDef } from './registry';
import { hrefOf, num, slotOrDrop } from './common';
import type { BlockArgs } from '../render/args';
import type { CmsNode } from '../shared/model';
import { colorValue } from '../render/style';

const L = (en: string, zh: string) => ({ en, zh });

/** below this width the columns are below each other */
const FROM_OPTIONS = [
  { value: 'mobileAbove', label: L('Tablet and wider (768+)', '平板及以上 (768+)') },
  { value: 'tabletAbove', label: L('Laptop and wider (992+)', '笔记本及以上 (992+)') },
  { value: 'desktopAbove', label: L('Large screens only (1400+)', '仅大屏 (1400+)') },
  { value: 'base', label: L('Always side by side', '总是并排') },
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

const pressable = (b: BlockArgs) => ({ testID: b.testID, href: hrefOf(b), onPress: b.on('press') });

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
  label: L('Page', '页面'),
  category: 'layout',
  icon: icons.appWindow,
  hidden: true,
  fields: [{ name: 'scroll', type: 'switch', label: L('Scrolls', '可滚动'), default: true, hint: L('Off: the content is as high as the window; use Scroll blocks inside', '关闭：内容与窗口同高，在里面使用滚动区块') }],
  slots: [
    { name: 'top', label: L('Fixed top', '固定顶部') },
    { name: 'default', label: L('Content', '内容') },
    { name: 'bottom', label: L('Fixed bottom', '固定底部') },
  ],
  defaults: { style: { base: { backgroundColor: '$bg' } } },
  render: (b) => {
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
    const zh = b.ctx.lang.startsWith('zh');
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
        {edge('top', zh ? '+ 固定顶部' : '+ fixed top')}
        {b.get('scroll') === false ? (
          <View style={{ flex: 1 }}>{content}</View>
        ) : (
          <ScrollView style={{ flex: 1 }}>
            {content}
            {bottom ? null : inset('bottom')}
          </ScrollView>
        )}
        {edge('bottom', zh ? '+ 固定底部' : '+ fixed bottom')}
        {bottom ? inset('bottom', edgeColor(b, b.node.slots?.bottom, true)) : null}
      </View>
    );
  },
});

defineBlock({
  type: 'Section',
  label: L('Section', '区段'),
  category: 'layout',
  icon: icons.rows2,
  fields: [
    {
      name: 'width', type: 'select', label: L('Content width', '内容宽度'), default: 'contained',
      options: [{ value: 'contained', label: L('Centered', '居中') }, { value: 'full', label: L('Full width', '全宽') }],
    },
    { name: 'maxWidth', type: 'number', label: L('Max width', '最大宽度'), default: 1200, showIf: { field: 'width', in: ['contained'] } },
  ],
  slots: ['default'],
  events: ['press'],
  defaults: { style: { base: { paddingVertical: 32, paddingHorizontal: 16, gap: 16 }, tabletAbove: { paddingVertical: 56, paddingHorizontal: 24 } } },
  render: (b) => {
    const { outer, inner } = split(b.view as any);
    const full = b.get('width') === 'full';
    return (
      <View {...pressable(b)} style={{ alignSelf: 'stretch', ...outer }}>
        <View style={{ width: '100%', maxWidth: full ? '100%' : num(b.get('maxWidth'), 1200), alignSelf: 'center', ...inner }}>{slotOrDrop(b)}</View>
      </View>
    );
  },
});

defineBlock({
  type: 'Box',
  label: L('Box', '容器'),
  category: 'layout',
  icon: icons.square,
  slots: ['default'],
  events: ['press'],
  render: (b) => <View {...pressable(b)} style={b.view}>{slotOrDrop(b)}</View>,
});

defineBlock({
  type: 'Row',
  label: L('Row', '横排'),
  category: 'layout',
  icon: icons.columns2,
  slots: [{ name: 'default', direction: 'row' }],
  events: ['press'],
  defaults: { style: { base: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' } } },
  render: (b) => <View {...pressable(b)} style={b.view}>{slotOrDrop(b)}</View>,
});

defineBlock({
  type: 'Columns',
  label: L('Columns', '分栏'),
  category: 'layout',
  icon: icons.columns2,
  fields: [
    { name: 'from', type: 'select', label: L('Side by side from', '并排宽度'), default: 'mobileAbove', options: FROM_OPTIONS },
    { name: 'gap', type: 'number', label: L('Gap', '间距'), default: 24 },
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
  label: L('Column', '栏'),
  category: 'layout',
  icon: icons.panelLeft,
  parents: ['Columns'],
  fields: [
    { name: 'share', type: 'number', label: L('Share of the width', '宽度比例'), default: 1, min: 0, hint: L('1 and 2: the second is twice as wide', '1 和 2：第二栏是两倍宽') },
    { name: 'width', type: 'number', label: L('Fixed width (px)', '固定宽度 (px)'), default: 0, hint: L('0: by its share', '0：按比例') },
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
    return <View {...pressable(b)} style={{ ...size, ...b.view } as any}>{slotOrDrop(b)}</View>;
  },
});

export const colsField = (name: string, label: { en: string; zh: string }, d: number): FieldDef => ({ name, type: 'number', label, default: d, min: 0, max: 12, group: 'columns' });
/** the columns of a grid on each size of screen (0: as on the smaller ones) */
export const colsFields = (d: [number, number, number, number]) => [
  colsField('cols', L('Columns on phones', '手机列数'), d[0]),
  colsField('colsMobileAbove', L('Columns on tablets (768+)', '平板列数 (768+)'), d[1]),
  colsField('colsTabletAbove', L('Columns on laptops (992+)', '笔记本列数 (992+)'), d[2]),
  colsField('colsDesktopAbove', L('Columns on large screens (1400+)', '大屏列数 (1400+)'), d[3]),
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
  label: L('Grid', '网格'),
  category: 'layout',
  icon: icons.grid,
  fields: [...colsFields([1, 2, 3, 0]), { name: 'gap', type: 'number', label: L('Gap', '间距'), default: 16 }],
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
  label: L('Scroll area', '滚动区域'),
  category: 'layout',
  icon: icons.chevronsUpDown,
  fields: [{ name: 'horizontal', type: 'switch', label: L('Sideways', '横向'), default: false }],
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
  label: L('Space', '空白'),
  category: 'layout',
  icon: icons.separatorHorizontal,
  defaults: { style: { base: { height: 24 } } },
  fields: [
    { name: 'fill', type: 'switch', label: L('Fill the free space', '占满剩余空间'), default: false, hint: L('In a row: what comes after it goes to the end', '在横排中：把后面的内容推到末尾') },
  ],
  render: (b) => <View testID={b.testID} style={b.get('fill') === true ? { ...b.view, flexGrow: 1, flexShrink: 1 } : b.view} />,
});

defineBlock({
  type: 'Divider',
  label: L('Line', '分隔线'),
  category: 'layout',
  icon: icons.minus,
  defaults: { style: { base: { height: 1, backgroundColor: '$separator', marginVertical: 8 } } },
  render: (b) => <View testID={b.testID} style={b.view} />,
});

defineBlock({
  type: 'Slot',
  label: L('Page content', '页面内容'),
  category: 'layout',
  icon: icons.layoutTemplate,
  render: (b) => {
    const inner = b.ctx.inner;
    if (inner) return <View testID={b.testID} style={{ flexGrow: 1, ...b.view }}>{b.render(inner.root, inner.ctx)}</View>;
    if (!b.ctx.editing) return null;
    return (
      <View testID={b.testID} style={{ minHeight: 160, flexGrow: 1, borderWidth: 2, borderColor: col('primary'), borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg'), ...b.view }}>
        <Text style={{ color: col('primary'), fontSize: 14 }}>{b.ctx.lang.startsWith('zh') ? '页面的内容在这里' : 'The page goes here'}</Text>
      </View>
    );
  },
});
