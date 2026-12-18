// The blocks of content: texts, pictures, buttons, links, icons.

import { Image, Spinner, Text, View } from 'lupine.native.core';
import type { BlockArgs } from '../render/args';
import { Icon } from 'lupine.native.components';
import { Markdown } from 'lupine.native.components/markdown';
import * as icons from 'lupine.core/icons';
import { defineBlock } from './registry';
import { hrefOf, iconOf, num, textStyle } from './common';
import { navigator, pathIn } from '../render/nav';
import { colorValue } from '../render/style';
import { assetUrl } from '../render/client';

const L = (en: string, zh: string) => ({ en, zh });

/** font sizes of the heading levels */
const SIZES = [0, 34, 28, 22, 19, 17, 15];

defineBlock({
  type: 'Heading',
  label: L('Heading', '标题'),
  category: 'basic',
  icon: icons.heading,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'text', label: L('Text', '文字'), default: L('Heading', '标题') },
    {
      name: 'level', type: 'select', label: L('Level', '级别'), default: 2,
      options: [1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: `H${n}` })),
      hint: L('One H1 per page: its main title', '每个页面一个 H1：页面的主标题'),
    },
  ],
  events: ['press'],
  render: (b) => {
    const level = Math.min(6, Math.max(1, num(b.get('level'), 2)));
    const size = SIZES[level];
    return (
      <Text testID={b.testID} heading={level as 1} href={hrefOf(b)} onPress={b.on('press')} style={textStyle(b, { fontSize: size, fontWeight: '700', lineHeight: Math.round(size * 1.3), color: '$text' })}>
        {b.text('text')}
      </Text>
    );
  },
});

defineBlock({
  type: 'Text',
  label: L('Text', '文本'),
  category: 'basic',
  icon: icons.type,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'longtext', label: L('Text', '文字'), default: L('Some text.', '一段文字。') },
    { name: 'lines', type: 'number', label: L('At most lines', '最多行数'), default: 0, hint: L('0: all', '0：全部') },
    { name: 'selectable', type: 'switch', label: L('Can be copied', '可选择复制'), default: false },
  ],
  events: ['press'],
  render: (b) => {
    const lines = num(b.get('lines'), 0);
    return (
      <Text
        testID={b.testID} href={hrefOf(b)} onPress={b.on('press')} numberOfLines={lines > 0 ? lines : undefined} selectable={b.get('selectable') === true}
        style={textStyle(b, { fontSize: 16, lineHeight: 24, color: '$text' })}
      >
        {b.text('text')}
      </Text>
    );
  },
});

defineBlock({
  type: 'Markdown',
  label: L('Rich text', '富文本'),
  category: 'basic',
  icon: icons.fileText,
  primary: 'text',
  fields: [
    { name: 'text', type: 'markdown', label: L('Text (Markdown)', '文字 (Markdown)'), default: L('## A title\n\nA paragraph with **bold** and a [link](/).', '## 一个标题\n\n一段带有**粗体**和[链接](/)的文字。') },
    { name: 'fontSize', type: 'number', label: L('Font size', '字号'), default: 16 },
  ],
  render: (b) => (
    <Markdown
      testID={b.testID} text={b.text('text')} fontSize={num(b.get('fontSize'), 16)} style={b.view}
      onLink={(url: string) => (b.ctx.editing ? undefined : navigator.go(pathIn(url, b.ctx.lang, b.ctx.site)))}
    />
  ),
});

defineBlock({
  type: 'Image',
  label: L('Picture', '图片'),
  category: 'media',
  icon: icons.image,
  fields: [
    { name: 'src', type: 'image', label: L('Picture', '图片'), default: '' },
    { name: 'alt', type: 'text', label: L('Description', '说明'), default: '', hint: L('For screen readers and search engines', '供读屏和搜索引擎使用') },
    { name: 'ratio', type: 'number', label: L('Width / height', '宽高比'), default: 1.7778, step: 0.01, hint: L('1.78 is 16:9, 1 is square; 0: by the height of the style', '1.78 为 16:9，1 为正方形；0：按样式的高度') },
    {
      name: 'fit', type: 'select', label: L('Fit', '适应'), default: 'cover',
      options: [{ value: 'cover', label: L('Fill (cut off)', '填满（裁切）') }, { value: 'contain', label: L('Whole picture', '完整显示') }, { value: 'stretch', label: L('Stretch', '拉伸') }],
    },
  ],
  events: ['press'],
  defaults: { style: { base: { width: '100%' } } },
  render: (b) => {
    const ratio = num(b.get('ratio'), 0);
    const src = b.val<string>('src', (v) => (typeof v === 'string' && v ? assetUrl(v) : undefined) as string);
    const empty = !b.get('src');
    if (empty && b.ctx.editing)
      return (
        <View testID={b.testID} style={{ ...(ratio > 0 ? { aspectRatio: ratio } : { height: 160 }), backgroundColor: colorValue('$bgSecondary') as any, alignItems: 'center', justifyContent: 'center', ...b.view }}>
          <Icon name={icons.image} size={40} color={colorValue('$textTertiary') as any} />
        </View>
      );
    return (
      <Image
        testID={b.testID} src={src} resizeMode={(b.get<string>('fit') || 'cover') as 'cover'} onPress={b.on('press')}
        style={{ ...(ratio > 0 ? { aspectRatio: ratio } : {}), ...b.view }}
      />
    );
  },
});

/** the colors of the kinds of buttons (as the Button of lupine.native.components) */
const KINDS: { [kind: string]: { bg: string; fg: string; border: string } } = {
  primary: { bg: '$primary', fg: '$onPrimary', border: 'transparent' },
  secondary: { bg: '$buttonBg', fg: '$buttonText', border: '$buttonBorder' },
  outline: { bg: 'transparent', fg: '$primary', border: '$primary' },
  ghost: { bg: 'transparent', fg: '$primary', border: 'transparent' },
  destructive: { bg: '$error', fg: '#ffffff', border: 'transparent' },
};
const SIZES_BUTTON: { [size: string]: { height: number; px: number; font: number; icon: number } } = {
  small: { height: 32, px: 12, font: 14, icon: 16 },
  medium: { height: 40, px: 18, font: 16, icon: 18 },
  large: { height: 50, px: 22, font: 18, icon: 20 },
};
/** where a button is (its place among the others) goes to a box around it; how it looks, to the button */
const PLACE = new Set([
  'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'marginHorizontal', 'marginVertical', 'alignSelf', 'flex', 'flexGrow', 'flexShrink', 'flexBasis',
  'position', 'top', 'right', 'bottom', 'left', 'zIndex', 'display', 'width', 'minWidth', 'maxWidth',
]);

defineBlock({
  type: 'Button',
  label: L('Button', '按钮'),
  category: 'basic',
  icon: icons.mousePointer,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'text', label: L('Text', '文字'), default: L('Button', '按钮') },
    {
      name: 'kind', type: 'select', label: L('Kind', '类型'), default: 'primary',
      options: [
        { value: 'primary', label: L('Main', '主要') }, { value: 'secondary', label: L('Normal', '普通') }, { value: 'outline', label: L('Outline', '描边') },
        { value: 'ghost', label: L('Plain', '无边框') }, { value: 'destructive', label: L('Danger', '危险') },
      ],
    },
    {
      name: 'size', type: 'select', label: L('Size', '大小'), default: 'medium',
      options: [{ value: 'small', label: L('Small', '小') }, { value: 'medium', label: L('Medium', '中') }, { value: 'large', label: L('Large', '大') }],
    },
    { name: 'icon', type: 'icon', label: L('Icon', '图标'), default: '' },
    { name: 'block', type: 'switch', label: L('Full width', '占满宽度'), default: false },
  ],
  events: ['press'],
  render: (b) => buttonView(b, b.on('press'), hrefOf(b)),
});

/** a button of the CMS (Button, the button of a form): busy, it is pale and can't be pressed */
export const buttonView = (b: BlockArgs, onPress: (() => void) | undefined, href?: string, busy?: () => boolean) => {
  {
    const k = KINDS[b.get<string>('kind') || 'primary'] || KINDS.primary;
    const size = SIZES_BUTTON[b.get<string>('size') || 'medium'] || SIZES_BUTTON.medium;
    const place: { [key: string]: any } = {};
    const look: { [key: string]: any } = {};
    for (const key of Object.keys(b.view)) (PLACE.has(key) ? place : look)[key] = (b.view as any)[key];
    const block = b.get('block') === true;
    const fg = (b.ownText as any).color ?? colorValue(k.fg, b.ctx.site);
    const icon = iconOf(b.get('icon'));
    return (
      // the box around: in a column the button is as wide as its text (not stretched), unless it is a block
      <View style={{ flexDirection: 'row', ...(block ? { alignSelf: 'stretch' } : null), ...place }}>
        <View
          testID={b.testID} href={href} onPress={busy ? () => !busy() && onPress?.() : onPress}
          style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: size.height, paddingHorizontal: size.px, borderRadius: 10, borderWidth: 1,
            backgroundColor: colorValue(k.bg, b.ctx.site) as any, borderColor: colorValue(k.border, b.ctx.site) as any, ...(block || place.width !== undefined ? { flexGrow: 1 } : null), ...look,
            ...(busy ? { opacity: () => (busy() ? 0.6 : 1) } : null),
          }}
        >
          {busy ? () => (busy() ? <Spinner size='small' style={{ color: fg }} /> : icon ? <Icon name={icon} size={size.icon} color={fg} /> : null) : icon ? <Icon name={icon} size={size.icon} color={fg} /> : null}
          <Text style={{ fontSize: size.font, fontWeight: '600', ...b.ownText, color: fg }}>{b.text('text')}</Text>
        </View>
      </View>
    );
  }
};

defineBlock({
  type: 'Link',
  label: L('Link', '链接'),
  category: 'basic',
  icon: icons.link,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'text', label: L('Text', '文字'), default: L('A link', '一个链接') },
    { name: 'to', type: 'link', label: L('Goes to', '链接到'), default: '/' },
  ],
  render: (b) => {
    const to = b.get<string>('to') || '';
    const target = pathIn(to, b.ctx.lang, b.ctx.site);
    return (
      <Text
        testID={b.testID} href={b.ctx.editing || !to ? undefined : target} onPress={b.ctx.editing || !to ? undefined : () => navigator.go(target)}
        style={textStyle(b, { fontSize: 16, color: '$link' })}
      >
        {b.text('text')}
      </Text>
    );
  },
});

defineBlock({
  type: 'Icon',
  label: L('Icon', '图标'),
  category: 'basic',
  icon: icons.star,
  fields: [
    { name: 'icon', type: 'icon', label: L('Icon', '图标'), default: icons.star as any },
    { name: 'size', type: 'number', label: L('Size', '大小'), default: 24 },
    { name: 'color', type: 'color', label: L('Color', '颜色'), default: '$text' },
  ],
  events: ['press'],
  render: (b) => {
    const color = colorValue(b.get('color') || '$text', b.ctx.site);
    const icon = iconOf(b.get('icon')) || icons.star;
    return (
      <View testID={b.testID} href={hrefOf(b)} onPress={b.on('press')} style={{ alignItems: 'flex-start', ...b.view }}>
        <Icon name={icon} size={num(b.get('size'), 24)} color={color as any} />
      </View>
    );
  },
});
