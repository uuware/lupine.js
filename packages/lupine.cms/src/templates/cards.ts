// Cards to start from: how a List shows each item (Site › Pages › Cards › + Card). They read the item's fields by these
// names (a collection may have any of them; what is missing is left out): title, subtitle (or author), image, text,
// price, old_price, rating (0–5), tag, views, likes, date, level, count, progress (0–100), icon (an emoji), duration,
// place, link (where a press goes); a date of the last 7 days puts NEW on the cover. cardDocs() makes them as
// documents (an app's template: every card at once).

import type { CmsNode, I18nText, PageDoc, StyleProps } from '../shared/model';
import { doc, n, start, t } from './build';

export interface StarterCard {
  id: string;
  label: I18nText;
  /** the sketch in the dialog (see PageTemplate) */
  sketch: string[];
  /** the layouts it suits best */
  layouts: string[];
  root: () => CmsNode;
}

const b = (path: string) => ({ $bind: `item.${path}` });
const x = (expr: string) => ({ $expr: expr });
const has = (path: string) => x(`!!item.${path}`);
const muted: StyleProps = { color: '$textSecondary', fontSize: 13 };
const faint: StyleProps = { color: '$textTertiary', fontSize: 12 };
/** a press goes to item.link (when there is one) */
const press = { press: [{ action: 'go' as const, to: '{{ item.link }}', if: '{{ item.link }}' }] };
const box = (children: CmsNode[], style: StyleProps = {}, name?: string) => n('Box', null, children, { style: { base: { gap: 6, ...style } }, events: press, ...(name ? { name } : {}) });
const row = (children: CmsNode[], style: StyleProps = {}) => n('Row', { gap: 8 }, children, { style: { base: { alignItems: 'center', ...style } } });
const title = (lines = 1, style: StyleProps = {}) => n('Text', { text: b('title'), lines }, null, { style: { base: { fontSize: 15, fontWeight: '600', ...style } } });
const sub = (style: StyleProps = {}) => n('Text', { text: '{{ item.subtitle || item.author }}', lines: 1 }, null, { when: x('!!(item.subtitle || item.author)'), style: { base: { ...muted, ...style } } });
const pic = (ratio: number, radius = 10, style: StyleProps = {}) =>
  n('Image', { src: b('image'), alt: b('title'), ratio, placeholder: b('title'), shimmer: true }, null, { style: { base: { borderRadius: radius, ...style } } });
const thumb = (size: number, radius = 8) => n('Image', { src: b('image'), alt: b('title'), ratio: 1, placeholder: b('title'), shimmer: true }, null, { style: { base: { width: size, height: size, borderRadius: radius, flexShrink: 0 } } });
const tag = (style: StyleProps = {}) =>
  n('Text', { text: b('tag') }, null, {
    when: has('tag'),
    style: { base: { fontSize: 11, fontWeight: '600', color: '$primary', backgroundColor: '$primaryBg', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, alignSelf: 'flex-start', ...style } },
  });
const stars = () => n('Text', { text: '{{ stars(item.rating) }}' }, null, { when: has('rating'), style: { base: { color: '#f59e0b', fontSize: 13, letterSpacing: 1 } } });
const price = (size = 16) => n('Text', { text: "{{ money(item.price, '¥', 2) }}" }, null, { when: x('item.price != null'), style: { base: { color: '$primary', fontSize: size, fontWeight: '700' } } });
const oldPrice = () => n('Text', { text: "{{ money(item.old_price, '¥', 2) }}" }, null, { when: has('old_price'), style: { base: { ...faint, textDecorationLine: 'line-through' } } });
const meta = () =>
  n('Text', { text: "{{ join(filter([item.date ? date(item.date, 'MM-DD') : '', item.views != null ? '👁 ' + short(item.views) : '', item.likes != null ? '♥ ' + short(item.likes) : ''], 'len(item) > 0'), ' · ') }}" }, null, {
    style: { base: faint },
  });
const fill = (style: StyleProps): StyleProps => ({ position: 'absolute', left: 0, right: 0, ...style });

// on a cover (a music app's cards): the numbers on dark glass at the top right, NEW at the top left (a date of the last 7
// days), the tag on light glass at the bottom left; readable on any picture, in both themes
const GLASS = 'rgba(14,18,28,0.62)';
const pill: StyleProps = { position: 'absolute', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, fontSize: 11, fontWeight: '700' };
const IS_NEW = '!!item.date && days(item.date, today()) >= 0 && days(item.date, today()) <= 7';
const newBadge = () => n('Text', { text: 'NEW' }, null, { when: x(IS_NEW), style: { base: { ...pill, left: 6, top: 6, fontSize: 10, fontWeight: '800', letterSpacing: 0.5, color: '#ffffff', backgroundImage: 'linear-gradient(135deg, #ff6a3d 0%, #e6246e 100%)' } } });
const statsPill = () =>
  n('Text', { text: "{{ join(filter([item.views != null ? '👁 ' + short(item.views) : '', item.likes != null ? '♥ ' + short(item.likes) : ''], 'len(item) > 0'), '  ') }}" }, null, {
    when: x('item.views != null || item.likes != null'),
    style: { base: { ...pill, right: 6, top: 6, color: '#ffffff', backgroundColor: GLASS } },
  });
const coverTag = () => n('Text', { text: b('tag') }, null, { when: has('tag'), style: { base: { ...pill, left: 6, bottom: 6, color: '#1c1c1e', backgroundColor: 'rgba(255,255,255,0.86)' } } });
/** a picture with what is on it */
const cover = (ratio: number, radius: number, on: CmsNode[]) => n('Box', null, [pic(ratio, radius), ...on], { style: { base: { position: 'relative' } } });
/** the gradients of the color tiles, by the place in the list (white letters on them, in both themes) */
const TILES = [
  'linear-gradient(135deg, #ff8a5b 0%, #e6246e 100%)',
  'linear-gradient(135deg, #5b8cff 0%, #6a3de8 100%)',
  'linear-gradient(135deg, #2ec4a6 0%, #1f8a70 100%)',
  'linear-gradient(135deg, #ffb347 0%, #f06d1a 100%)',
  'linear-gradient(135deg, #a78bfa 0%, #c2509f 100%)',
  'linear-gradient(135deg, #3cb5e8 0%, #2a6fdb 100%)',
];
const RING = 'linear-gradient(135deg, #ffb347 0%, #e6246e 55%, #6a3de8 100%)';
const shade = 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.72) 100%)';

export const STARTER_CARDS: StarterCard[] = [
  {
    id: 'tile', label: t('图块', 'Tile'), sketch: ['C'], layouts: ['grid', 'scroll', 'scroll2'],
    root: () => box([cover(1, 10, [newBadge(), statsPill()]), title(1, { fontSize: 14 }), sub()], { gap: 4 }),
  },
  {
    id: 'poster', label: t('海报', 'Poster'), sketch: ['C'], layouts: ['scroll', 'grid'],
    root: () => box([cover(0.72, 12, [newBadge(), statsPill()]), title(2, { fontSize: 14 }), stars()], { gap: 4 }),
  },
  {
    id: 'overlay', label: t('图上文字', 'Text on the picture'), sketch: ['X'], layouts: ['feature', 'grid', 'bento'],
    root: () =>
      box([
        pic(1.4, 14),
        n('Box', null, [n('Text', { text: b('title'), lines: 2 }, null, { style: { base: { color: '#ffffff', fontSize: 17, fontWeight: '700' } } }), n('Text', { text: '{{ item.subtitle || item.author }}', lines: 1 }, null, { style: { base: { color: '#ffffffcc', fontSize: 12 } } })], {
          style: { base: fill({ bottom: 0, padding: 14, gap: 2, backgroundImage: shade, borderBottomLeftRadius: 14, borderBottomRightRadius: 14 }) },
        }),
      ], { position: 'relative', gap: 0 }),
  },
  {
    id: 'line', label: t('一行', 'A line'), sketch: ['B'], layouts: ['list', 'scroll3', 'rank'],
    root: () => box([row([thumb(52), n('Box', null, [title(1), sub()], { style: { base: { flex: 1, gap: 2, minWidth: 0 } } }), n('Text', { text: '›' }, null, { style: { base: { ...faint, fontSize: 20 } } })], { gap: 12 })], { gap: 0 }),
  },
  {
    id: 'line-detail', label: t('一行（详细）', 'A line with more'), sketch: ['B'], layouts: ['list', 'wide'],
    root: () =>
      box([
        row([
          thumb(84, 10),
          n('Box', null, [title(1), n('Text', { text: b('text'), lines: 2 }, null, { when: has('text'), style: { base: muted } }), row([tag(), meta()], { gap: 6 })], { style: { base: { flex: 1, gap: 4, minWidth: 0 } } }),
        ], { gap: 12, alignItems: 'flex-start' }),
      ], { gap: 0 }),
  },
  {
    id: 'product', label: t('商品', 'Product'), sketch: ['C'], layouts: ['grid', 'scroll', 'columns'],
    root: () => box([cover(1, 12, [newBadge(), coverTag()]), title(2, { fontSize: 14, fontWeight: '500' }), stars(), row([price(), oldPrice()], { gap: 6, alignItems: 'baseline' })], { gap: 4 }),
  },
  {
    id: 'lesson', label: t('课程', 'Lesson'), sketch: ['X'], layouts: ['feature', 'scroll', 'wide'],
    root: () =>
      box([
        pic(1.78, 12),
        row([tag(), n('Text', { text: '{{ item.level }}' }, null, { when: has('level'), style: { base: faint } })]),
        title(2, { fontSize: 16 }),
        n('Box', null, [n('Box', null, null, { style: { base: { height: 6, width: '{{ min(100, item.progress || 0) }}%', backgroundColor: '$primary', borderRadius: 3 } } })], {
          when: x('item.progress != null'),
          style: { base: { height: 6, backgroundColor: '$separator', borderRadius: 3, overflow: 'hidden' } },
        }),
      ]),
  },
  {
    id: 'icon', label: t('图标', 'Icon'), sketch: ['C'], layouts: ['icons', 'scroll'],
    root: () =>
      box([
        n('Text', { text: "{{ item.icon || slice(item.title, 0, 1) }}" }, null, {
          style: { base: { width: 52, height: 52, borderRadius: 16, backgroundColor: '$primaryBg', fontSize: 24, textAlign: 'center', lineHeight: 52, alignSelf: 'center' } },
        }),
        n('Text', { text: b('title'), lines: 1 }, null, { style: { base: { fontSize: 12, textAlign: 'center' } } }),
      ], { alignItems: 'center', gap: 6 }),
  },
  {
    id: 'chip', label: t('标签', 'Chip'), sketch: ['M'], layouts: ['chips', 'scroll'],
    root: () =>
      box([n('Text', { text: "{{ (item.icon ? item.icon + ' ' : '') + item.title }}" }, null, { style: { base: { fontSize: 13, fontWeight: '500' } } })], {
        paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: '$border',
      }),
  },
  {
    id: 'stat', label: t('数字', 'A number'), sketch: ['C'], layouts: ['grid', 'scroll'],
    root: () =>
      box([
        n('Text', { text: '{{ short(item.count) }}' }, null, { style: { base: { fontSize: 28, fontWeight: '800', color: '$primary' } } }),
        n('Text', { text: b('title'), lines: 1 }, null, { style: { base: muted } }),
      ], { padding: 16, gap: 2 }),
  },
  {
    id: 'quote', label: t('引言', 'Quote'), sketch: ['B'], layouts: ['scroll', 'wide', 'columns'],
    root: () =>
      box([
        n('Text', { text: '“' }, null, { style: { base: { fontSize: 40, lineHeight: 40, color: '$primary', fontWeight: '800' } } }),
        n('Text', { text: '{{ item.text || item.title }}', lines: 5 }, null, { style: { base: { fontSize: 15, lineHeight: 24 } } }),
        n('Text', { text: "{{ '— ' + (item.author || item.subtitle || '') }}" }, null, { when: x('!!(item.author || item.subtitle)'), style: { base: muted } }),
      ], { padding: 16, gap: 4 }),
  },
  {
    id: 'profile', label: t('人物', 'Person'), sketch: ['C'], layouts: ['scroll', 'grid'],
    root: () =>
      box([
        n('Image', { src: b('image'), alt: b('title'), placeholder: b('title') }, null, { style: { base: { width: 72, height: 72, borderRadius: 36, alignSelf: 'center' } } }),
        n('Text', { text: b('title'), lines: 1 }, null, { style: { base: { fontSize: 15, fontWeight: '600', textAlign: 'center' } } }),
        n('Text', { text: '{{ item.subtitle || item.author }}', lines: 1 }, null, { style: { base: { ...muted, textAlign: 'center' } } }),
      ], { alignItems: 'stretch', padding: 12, gap: 4 }),
  },
  {
    id: 'news', label: t('新闻（无图）', 'News without a picture'), sketch: ['B'], layouts: ['list', 'scroll3', 'columns'],
    root: () => box([tag(), title(2, { fontSize: 16 }), meta()], { gap: 4 }),
  },
  {
    id: 'news-thumb', label: t('新闻（右图）', 'News, a picture on the right'), sketch: ['B'], layouts: ['list', 'wide'],
    root: () =>
      box([row([n('Box', null, [title(2, { fontSize: 15 }), meta()], { style: { base: { flex: 1, gap: 6, minWidth: 0 } } }), n('Image', { src: b('image'), alt: b('title'), placeholder: b('title') }, null, { when: has('image'), style: { base: { width: 110, height: 74, borderRadius: 8, flexShrink: 0 } } })], { gap: 12, alignItems: 'flex-start' })], { gap: 0 }),
  },
  {
    id: 'rank-line', label: t('排行一行', 'A line of a ranking'), sketch: ['B'], layouts: ['rank', 'list'],
    root: () =>
      box([row([thumb(48), n('Box', null, [title(1, { fontSize: 14.5 }), sub({ fontSize: 12 })], { style: { base: { flex: 1, gap: 2, minWidth: 0 } } }), n('Text', { text: "{{ '👁 ' + short(item.views || 0) }}" }, null, { style: { base: faint } })], { gap: 10 })], { gap: 0 }),
  },
  {
    id: 'banner', label: t('横幅', 'Banner'), sketch: ['X'], layouts: ['feature', 'wide'],
    root: () =>
      box([
        pic(2.4, 16),
        n('Box', null, [
          n('Text', { text: b('title'), lines: 2 }, null, { style: { base: { color: '#ffffff', fontSize: 22, fontWeight: '800' } } }),
          n('Text', { text: b('text'), lines: 2 }, null, { when: has('text'), style: { base: { color: '#ffffffd9', fontSize: 13 } } }),
        ], { style: { base: fill({ top: 0, bottom: 0, padding: 20, gap: 6, justifyContent: 'flex-end', backgroundImage: 'linear-gradient(90deg, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0) 80%)', borderRadius: 16 }) } }),
      ], { position: 'relative', gap: 0 }),
  },
  {
    id: 'color', label: t('色块', 'On its color'), sketch: ['C'], layouts: ['grid', 'scroll', 'bento'],
    root: () =>
      n('Box', null, [
        n('Text', { text: "{{ item.icon || '' }}" }, null, { when: has('icon'), style: { base: { fontSize: 26 } } }),
        n('Text', { text: '{{ short(item.count) }}' }, null, { when: x('item.count != null'), style: { base: { fontSize: 26, fontWeight: '800' } } }),
        n('Text', { text: b('title'), lines: 2 }, null, { style: { base: { fontSize: 17, fontWeight: '700' } } }),
        n('Text', { text: '{{ item.subtitle || item.text }}', lines: 2 }, null, { when: x('!!(item.subtitle || item.text)'), style: { base: { color: '$textSecondary', fontSize: 13 } } }),
      ], { style: { base: { swatch: "{{ item.swatch || 'aurora' }}", padding: 16, gap: 4, borderRadius: 14, minHeight: 110, justifyContent: 'flex-end' } }, events: press }),
  },
  {
    id: 'event', label: t('活动', 'Event'), sketch: ['B'], layouts: ['list', 'wide', 'scroll3'],
    root: () =>
      box([
        row([
          n('Box', null, [
            n('Text', { text: "{{ date(item.date, 'DD') }}" }, null, { style: { base: { fontSize: 22, fontWeight: '800', color: '$primary', textAlign: 'center' } } }),
            n('Text', { text: "{{ date(item.date, 'YYYY-MM') }}" }, null, { style: { base: { ...faint, fontSize: 10, textAlign: 'center' } } }),
          ], { style: { base: { width: 54, paddingVertical: 6, borderRadius: 10, backgroundColor: '$primaryBg', flexShrink: 0 } } }),
          n('Box', null, [title(2), n('Text', { text: "{{ '📍 ' + item.place }}", lines: 1 }, null, { when: has('place'), style: { base: muted } })], { style: { base: { flex: 1, gap: 4, minWidth: 0 } } }),
        ], { gap: 12 }),
      ], { gap: 0 }),
  },
  {
    id: 'plan', label: t('价格方案', 'A price plan'), sketch: ['C'], layouts: ['grid', 'scroll'],
    root: () =>
      box([
        row([n('Text', { text: b('title') }, null, { style: { base: { fontSize: 15, fontWeight: '700', flex: 1 } } }), tag()]),
        price(28),
        n('Text', { text: b('text') }, null, { when: has('text'), style: { base: { ...muted, lineHeight: 20 } } }),
        n('Button', { text: '{{ item.subtitle || "→" }}', kind: 'primary', block: true, icon: '' }, null, { events: press }),
      ], { padding: 18, gap: 8, borderWidth: 1, borderColor: '$border', borderRadius: 14 }),
  },
  {
    id: 'feature', label: t('特点', 'A feature'), sketch: ['C'], layouts: ['grid', 'wide', 'columns'],
    root: () =>
      box([
        n('Text', { text: "{{ item.icon || '✦' }}" }, null, { style: { base: { fontSize: 28 } } }),
        n('Text', { text: b('title') }, null, { style: { base: { fontSize: 16, fontWeight: '700' } } }),
        n('Text', { text: b('text'), lines: 4 }, null, { when: has('text'), style: { base: { ...muted, lineHeight: 20 } } }),
      ], { padding: 16, gap: 6 }),
  },
  {
    id: 'music', label: t('音乐', 'Music'), sketch: ['C'], layouts: ['scroll', 'scroll2', 'grid'],
    root: () =>
      box([
        n('Box', null, [
          pic(1, 12),
          n('Text', { text: '▶' }, null, { style: { base: { position: 'absolute', right: 8, bottom: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.55)', color: '#ffffff', fontSize: 13, textAlign: 'center', lineHeight: 32 } } }),
        ], { style: { base: { position: 'relative' } } }),
        title(1, { fontSize: 14 }),
        sub({ fontSize: 12 }),
      ], { gap: 4 }),
  },
  {
    id: 'video', label: t('视频', 'Video'), sketch: ['X'], layouts: ['grid', 'scroll', 'feature'],
    root: () =>
      box([
        n('Box', null, [
          pic(1.78, 10),
          newBadge(),
          n('Text', { text: b('duration') }, null, { when: has('duration'), style: { base: { position: 'absolute', right: 6, bottom: 6, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.65)', color: '#ffffff', fontSize: 11 } } }),
        ], { style: { base: { position: 'relative' } } }),
        title(2, { fontSize: 14 }),
        meta(),
      ], { gap: 4 }),
  },
  {
    id: 'place', label: t('地点', 'A place'), sketch: ['C'], layouts: ['grid', 'scroll', 'columns'],
    root: () => box([cover(1.33, 12, [newBadge(), statsPill()]), row([n('Text', { text: b('title'), lines: 1 }, null, { style: { base: { flex: 1, fontSize: 15, fontWeight: '600' } } }), stars()]), n('Text', { text: "{{ item.place || item.subtitle || '' }}", lines: 1 }, null, { style: { base: muted } }), tag()], { gap: 4 }),
  },
  {
    id: 'compact', label: t('名称和数值', 'A name and a value'), sketch: ['B'], layouts: ['list', 'scroll3'],
    root: () =>
      box([row([n('Text', { text: b('title'), lines: 1 }, null, { style: { base: { flex: 1, fontSize: 15 } } }), n('Text', { text: "{{ item.price != null ? money(item.price, '¥', 2) : short(item.count || 0) }}" }, null, { style: { base: { fontSize: 15, fontWeight: '700' } } })])], { gap: 0, paddingVertical: 2 }),
  },
  {
    id: 'framed', label: t('带边框', 'Framed'), sketch: ['C'], layouts: ['grid', 'wide', 'columns'],
    root: () =>
      box([title(2, { fontSize: 16 }), n('Text', { text: b('text'), lines: 3 }, null, { when: has('text'), style: { base: { ...muted, lineHeight: 20 } } }), n('Text', { text: '›' }, null, { style: { base: { color: '$primary', fontSize: 18, fontWeight: '700' } } })], {
        padding: 16, gap: 6, borderWidth: 1, borderColor: '$border', borderRadius: 14, backgroundColor: '$bgElevated',
      }),
  },
  {
    id: 'big-number', label: t('名次大字', 'A big number'), sketch: ['C'], layouts: ['scroll', 'grid'],
    root: () =>
      box([
        n('Box', null, [
          pic(0.75, 10),
          n('Text', { text: '{{ index + 1 }}' }, null, { style: { base: { position: 'absolute', left: -4, bottom: -10, fontSize: 56, fontWeight: '900', fontStyle: 'italic', color: '#ffffff' } } }),
        ], { style: { base: { position: 'relative' } } }),
        title(1, { fontSize: 14, marginTop: 6 }),
      ], { gap: 4 }),
  },
  {
    id: 'circle', label: t('圆形（彩环）', 'In a ring'), sketch: ['C'], layouts: ['scroll', 'icons', 'iconGrid'],
    root: () =>
      box([
        n('Box', null, [
          n('Box', null, [
            n('Image', { src: b('image'), alt: b('title'), ratio: 1, shimmer: true }, null, { when: has('image'), style: { base: { width: 58, height: 58, borderRadius: 29 } } }),
            n('Text', { text: '{{ item.icon || slice(item.title, 0, 1) }}' }, null, { when: x('!item.image'), style: { base: { width: 58, height: 58, borderRadius: 29, backgroundColor: '$primaryBg', fontSize: 24, fontWeight: '700', textAlign: 'center', lineHeight: 58 } } }),
          ], { style: { base: { width: 62, height: 62, borderRadius: 31, padding: 2, backgroundColor: '$bg' } } }),
        ], { style: { base: { width: 66, height: 66, borderRadius: 33, padding: 2, backgroundImage: RING, alignSelf: 'center' } } }),
        n('Text', { text: b('title'), lines: 1 }, null, { style: { base: { fontSize: 12, fontWeight: '500', textAlign: 'center' } } }),
      ], { alignItems: 'center', gap: 6 }),
  },
  {
    id: 'color-tile', label: t('彩色方块', 'A color tile'), sketch: ['C'], layouts: ['grid', 'scroll'],
    root: () =>
      n('Box', null, [
        n('Text', { text: b('title'), lines: 2 }, null, { style: { base: { position: 'absolute', left: 12, top: 10, right: 52, fontSize: 16, fontWeight: '800', color: '#ffffff' } } }),
        n('Image', { src: b('image'), alt: b('title'), ratio: 1 }, null, { when: has('image'), style: { base: { position: 'absolute', right: -6, bottom: -6, width: 58, height: 58, borderRadius: 10, rotate: 18, opacity: 0.95 } } }),
        n('Text', { text: '{{ item.icon }}' }, null, { when: x('!item.image && !!item.icon'), style: { base: { position: 'absolute', right: 6, bottom: 2, fontSize: 38, rotate: 18 } } }),
      ], {
        style: { base: { position: 'relative', height: 76, borderRadius: 14, overflow: 'hidden', backgroundImage: `{{ [${TILES.map((g) => `'${g}'`).join(', ')}][(index || 0) % ${TILES.length}] }}` } },
        events: press,
      }),
  },
  {
    id: 'continue', label: t('继续（进度）', 'Go on (progress)'), sketch: ['B'], layouts: ['scroll3', 'list', 'feature'],
    root: () =>
      box([
        row([
          thumb(56, 10),
          n('Box', null, [
            title(1, { fontSize: 14 }),
            n('Box', null, [n('Box', null, null, { style: { base: { height: 4, width: '{{ min(100, item.progress || 0) }}%', backgroundColor: '$primary', borderRadius: 2 } } })], {
              style: { base: { height: 4, backgroundColor: '$separator', borderRadius: 2, overflow: 'hidden' } },
            }),
            n('Text', { text: "{{ min(100, item.progress || 0) + '%' }}" }, null, { style: { base: faint } }),
          ], { style: { base: { flex: 1, gap: 5, minWidth: 0 } } }),
          n('Text', { text: t('继续', 'Continue') }, null, { style: { base: { fontSize: 12, fontWeight: '700', color: '$primary', backgroundColor: '$primaryBg', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 } } }),
        ], { gap: 10 }),
      ], { gap: 0, padding: 10, borderRadius: 14, backgroundColor: '$bgElevated' }),
  },
];

/** the starter cards as documents of kind card (ids card-<id>), for an app's template */
export const cardDocs = (sample?: string): PageDoc[] =>
  STARTER_CARDS.map((c) => {
    start();
    return doc(`card-${c.id}`, 'card', c.root(), { meta: { title: c.label }, ...(sample ? { sample: { collection: sample } } : {}) });
  });
