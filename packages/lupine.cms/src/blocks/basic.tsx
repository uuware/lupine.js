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
import { L } from '../shared/i18n';
import { assetUrl } from '../render/client';


/** font sizes of the heading levels */
const SIZES = [0, 34, 28, 22, 19, 17, 15];

defineBlock({
  type: 'Heading',
  label: L('blocks.heading', 'Heading'),
  category: 'basic',
  icon: icons.heading,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'text', label: L('blocks.text', 'Text'), default: L('blocks.heading', 'Heading') },
    {
      name: 'level', type: 'select', label: L('blocks.level', 'Level'), default: 2,
      options: [1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: `H${n}` })),
      hint: L('blocks.oneH1PerPage', 'One H1 per page: its main title'),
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
  label: L('blocks.text2', 'Text'),
  category: 'basic',
  icon: icons.type,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'longtext', label: L('blocks.text', 'Text'), default: L('blocks.someText', 'Some text.') },
    { name: 'lines', type: 'number', label: L('blocks.atMostLines', 'At most lines'), default: 0, hint: L('blocks.n0All', '0: all') },
    { name: 'selectable', type: 'switch', label: L('blocks.canBeCopied', 'Can be copied'), default: false },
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
  label: L('blocks.richText', 'Rich text'),
  category: 'basic',
  icon: icons.fileText,
  primary: 'text',
  fields: [
    { name: 'text', type: 'markdown', label: L('blocks.textMarkdown', 'Text (Markdown)'), default: L('blocks.aTitleAParagraph', '## A title\n\nA paragraph with **bold** and a [link](/).') },
    { name: 'fontSize', type: 'number', label: L('blocks.fontSize', 'Font size'), default: 16 },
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
  label: L('blocks.picture', 'Picture'),
  category: 'media',
  icon: icons.image,
  fields: [
    { name: 'src', type: 'image', label: L('blocks.picture', 'Picture'), default: '' },
    { name: 'alt', type: 'text', label: L('blocks.description', 'Description'), default: '', hint: L('blocks.forScreenReadersAnd', 'For screen readers and search engines') },
    { name: 'ratio', type: 'number', label: L('blocks.widthHeight', 'Width / height'), default: 1.7778, step: 0.01, hint: L('blocks.n178Is16', '1.78 is 16:9, 1 is square; 0: by the height of the style') },
    {
      name: 'fit', type: 'select', label: L('blocks.fit', 'Fit'), default: 'cover',
      options: [{ value: 'cover', label: L('blocks.fillCutOff', 'Fill (cut off)') }, { value: 'contain', label: L('blocks.wholePicture', 'Whole picture') }, { value: 'stretch', label: L('blocks.stretch', 'Stretch') }],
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
  label: L('blocks.button', 'Button'),
  category: 'basic',
  icon: icons.mousePointer,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'text', label: L('blocks.text', 'Text'), default: L('blocks.button', 'Button') },
    {
      name: 'kind', type: 'select', label: L('blocks.kind', 'Kind'), default: 'primary',
      options: [
        { value: 'primary', label: L('blocks.main', 'Main') }, { value: 'secondary', label: L('blocks.normal', 'Normal') }, { value: 'outline', label: L('blocks.outline', 'Outline') },
        { value: 'ghost', label: L('blocks.plain', 'Plain') }, { value: 'destructive', label: L('blocks.danger', 'Danger') },
      ],
    },
    {
      name: 'size', type: 'select', label: L('blocks.size', 'Size'), default: 'medium',
      options: [{ value: 'small', label: L('blocks.small', 'Small') }, { value: 'medium', label: L('blocks.medium', 'Medium') }, { value: 'large', label: L('blocks.large', 'Large') }],
    },
    { name: 'icon', type: 'icon', label: L('blocks.icon', 'Icon'), default: '' },
    { name: 'block', type: 'switch', label: L('blocks.fullWidth', 'Full width'), default: false },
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
  label: L('blocks.link', 'Link'),
  category: 'basic',
  icon: icons.link,
  styleKind: 'text',
  primary: 'text',
  fields: [
    { name: 'text', type: 'text', label: L('blocks.text', 'Text'), default: L('blocks.aLink', 'A link') },
    { name: 'to', type: 'link', label: L('blocks.goesTo', 'Goes to'), default: '/' },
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
  label: L('blocks.icon', 'Icon'),
  category: 'basic',
  icon: icons.star,
  fields: [
    { name: 'icon', type: 'icon', label: L('blocks.icon', 'Icon'), default: icons.star as any },
    { name: 'size', type: 'number', label: L('blocks.size', 'Size'), default: 24 },
    { name: 'color', type: 'color', label: L('blocks.color', 'Color'), default: '$text' },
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
