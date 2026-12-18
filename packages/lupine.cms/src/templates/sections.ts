// Ready-made parts of pages for the designer's palette: a header, menus, a hero, columns, cards, a footer and the
// layouts with menus at the side. They are nodes like any other: once on the page each block in them is edited alone.

import * as icons from 'lupine.core/icons';
import type { CmsNode, I18nText } from '../shared/model';
import { n, start, t } from './build';

export interface Section {
  id: string;
  label: I18nText;
  icon: { readonly [name: string]: string };
  /** a node with its children; given new ids when it is put on a page */
  make: () => CmsNode;
}

const link = (zh: string, en: string, to: string, style: object = {}) => n('Link', { text: t(zh, en), to }, null, { style: { base: { color: '$text', fontSize: 15, ...style } } });
const menu = (style: object = {}) => [link('首页', 'Home', '/', style), link('产品', 'Products', '/products', style), link('博客', 'Blog', '/blog', style), link('关于', 'About', '/about', style)];
const ITEMS = [
  { label: t('首页', 'Home'), link: '/' },
  { label: t('产品', 'Products'), link: '/products' },
  { label: t('博客', 'Blog'), link: '/blog' },
  { label: t('关于', 'About'), link: '/about' },
];
/** a Menu block: the menu main of the site (Site › Menus); its own items when the site has none */
const menuBlock = (o: { direction?: 'row' | 'column'; collapse?: string; gap?: number }, style: Record<string, any> = {}, name = 'Menu') =>
  n('Menu', { menu: 'main', items: ITEMS, direction: o.direction || 'row', collapse: o.collapse || 'none', gap: o.gap ?? 20 }, null, { name, style: Object.keys(style).length ? { base: style } : undefined });
const para = (zh: string, en: string, style: object = {}) => n('Text', { text: t(zh, en) }, null, { style: { base: { color: '$textSecondary', ...style } } });

const sideMenu = (): CmsNode =>
  n('Box', null, [
    n('Heading', { text: t('菜单', 'Menu'), level: 6 }, null, { style: { base: { color: '$textSecondary', marginBottom: 4 } } }),
    n('SideMenu', { menu: 'main', items: ITEMS }, null, { style: { base: { fontSize: 15 } } }),
  ], { name: 'Side menu', style: { base: { gap: 2, padding: 16, backgroundColor: '$sidebar', borderRadius: 8 } } });

const body = (): CmsNode =>
  n('Box', null, [
    n('Heading', { text: t('页面标题', 'Page title'), level: 1 }),
    para('这里是页面的主要内容。把左边的块拖进来，或者点一下块加到选中的元素后面。', 'The main content of the page. Drag blocks here from the left, or click one to add it after the selection.'),
  ], { name: 'Body', style: { base: { gap: 12 } } });

export const SECTIONS: Section[] = [
  {
    id: 'header',
    label: t('页头（标志 + 菜单）', 'Header (logo + menu)'),
    icon: icons.layoutTemplate,
    make: () => {
      start();
      return n('Box', null, [
        n('Row', null, [
          n('Heading', { text: t('我的网站', 'My site'), level: 4 }, null, { style: { base: { color: '$primary' } } }),
          n('Spacer', { fill: true }, null, { style: { base: { height: 1 } } }),
          menuBlock({ collapse: 'mobileAbove' }),
          n('Button', { text: t('联系我们', 'Contact'), kind: 'primary', size: 'small' }, null, { events: { press: [{ action: 'go', to: '/contact' }] }, visible: { base: false, mobileAbove: true } }),
        ], { style: { base: { maxWidth: 1200, width: '100%', alignSelf: 'center', paddingHorizontal: 16, height: 56, alignItems: 'center', gap: 12, flexWrap: 'nowrap' } } }),
      ], { name: 'Header', style: { base: { backgroundColor: '$header', borderBottomWidth: 1, borderColor: '$separator' } } });
    },
  },
  {
    id: 'menu-row',
    label: t('横向菜单', 'Menu in a row'),
    icon: icons.menu,
    make: () => {
      start();
      return n('Box', null, [
        menuBlock({ gap: 24 }, { fontSize: 14, maxWidth: 1200, width: '100%', alignSelf: 'center' }),
      ], { name: 'Menu bar', style: { base: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '$bgSecondary', borderBottomWidth: 1, borderColor: '$separator' } } });
    },
  },
  {
    id: 'side-menu',
    label: t('侧边菜单', 'Side menu'),
    icon: icons.list,
    make: () => {
      start();
      return sideMenu();
    },
  },
  {
    id: 'hero',
    label: t('首屏大标题', 'Hero'),
    icon: icons.star,
    make: () => {
      start();
      return n('Section', { width: 'contained', maxWidth: 960 }, [
        n('Heading', { text: t('一句话说清楚你做什么', 'Say what you do in one line'), level: 1 }, null, { style: { base: { color: '#ffffff', textAlign: 'center', fontSize: 30 }, mobileAbove: { fontSize: 44 } } }),
        para('再用一两句话补充：为谁、有什么好处。', 'Then a sentence or two: for whom, and why it helps.', { color: '#e6ecff', textAlign: 'center', fontSize: 17 }),
        n('Row', null, [
          n('Button', { text: t('开始使用', 'Get started'), kind: 'secondary', size: 'large' }, null, { events: { press: [{ action: 'go', to: '/start' }] } }),
          n('Button', { text: t('了解更多', 'Learn more'), kind: 'outline', size: 'large' }, null, { style: { base: { borderColor: '#ffffff', color: '#ffffff' } }, events: { press: [{ action: 'go', to: '/about' }] } }),
        ], { style: { base: { justifyContent: 'center', gap: 12 } } }),
      ], { name: 'Hero', style: { base: { backgroundImage: 'linear-gradient(135deg, #1d4ed8, #7c3aed)', paddingVertical: 56, gap: 16 }, tabletAbove: { paddingVertical: 96 } } });
    },
  },
  {
    id: 'two-columns',
    label: t('两栏', 'Two columns'),
    icon: icons.columns2,
    make: () => {
      start();
      return n('Section', { width: 'contained', maxWidth: 1200 }, [
        n('Columns', { from: 'mobileAbove', gap: 24 }, [
          n('Column', null, [n('Heading', { text: t('左栏', 'Left'), level: 3 }), para('左栏的文字。', 'Text of the left column.')], { style: { base: { gap: 8 } } }),
          n('Column', null, [n('Heading', { text: t('右栏', 'Right'), level: 3 }), para('右栏的文字。', 'Text of the right column.')], { style: { base: { gap: 8 } } }),
        ]),
      ], { name: 'Two columns' });
    },
  },
  {
    id: 'cards',
    label: t('卡片（三列）', 'Cards (three)'),
    icon: icons.grid,
    make: () => {
      start();
      const card = (zh: string, en: string) =>
        n('Box', null, [
          n('Icon', { icon: icons.star as any, color: '$primary', size: 28 }),
          n('Heading', { text: t(zh, en), level: 4 }),
          para('一两句话的说明。', 'A sentence or two about it.', { fontSize: 14 }),
        ], { style: { base: { padding: 20, gap: 8, borderRadius: 12, backgroundColor: '$bgElevated', borderWidth: 1, borderColor: '$separator' } } });
      return n('Section', { width: 'contained', maxWidth: 1200 }, [
        n('Heading', { text: t('为什么选我们', 'Why us'), level: 2 }, null, { style: { base: { textAlign: 'center' } } }),
        n('Grid', { cols: 1, colsMobileAbove: 2, colsTabletAbove: 3, gap: 16 }, [card('快速', 'Fast'), card('简单', 'Simple'), card('可靠', 'Reliable')]),
      ], { name: 'Cards' });
    },
  },
  {
    id: 'layout-side',
    label: t('布局：左菜单 + 正文', 'Layout: menu at the left + body'),
    icon: icons.panelLeft,
    make: () => {
      start();
      return n('Section', { width: 'contained', maxWidth: 1200 }, [
        n('Columns', { from: 'tabletAbove', gap: 24 }, [
          n('Column', { width: 220 }, [sideMenu()], { name: 'Left' }),
          n('Column', { share: 1 }, [body()], { name: 'Main' }),
        ]),
      ], { name: 'Menu + body' });
    },
  },
  {
    id: 'layout-three',
    label: t('布局：左菜单 + 正文 + 右栏', 'Layout: menu, body and a right column'),
    icon: icons.layoutTemplate,
    make: () => {
      start();
      return n('Section', { width: 'contained', maxWidth: 1400 }, [
        n('Columns', { from: 'tabletAbove', gap: 24 }, [
          n('Column', { width: 200 }, [sideMenu()], { name: 'Left' }),
          n('Column', { share: 1 }, [body()], { name: 'Main' }),
          n('Column', { width: 260 }, [
            n('Box', null, [
              n('Heading', { text: t('右栏', 'Aside'), level: 5 }),
              para('相关链接、广告或者公告。', 'Related links, notices or ads.', { fontSize: 14 }),
            ], { style: { base: { padding: 16, gap: 8, backgroundColor: '$bgSecondary', borderRadius: 8 } } }),
          ], { name: 'Right' }),
        ]),
      ], { name: 'Menu + body + aside' });
    },
  },
  {
    id: 'cta',
    label: t('行动号召', 'Call to action'),
    icon: icons.megaphone,
    make: () => {
      start();
      return n('Section', { width: 'contained', maxWidth: 800 }, [
        n('Heading', { text: t('准备好了吗？', 'Ready?'), level: 2 }, null, { style: { base: { textAlign: 'center' } } }),
        para('现在就开始，几分钟就能做好。', 'Start now: it takes minutes.', { textAlign: 'center' }),
        n('Row', null, [n('Button', { text: t('开始', 'Start'), size: 'large' }, null, { events: { press: [{ action: 'go', to: '/start' }] } })], { style: { base: { justifyContent: 'center' } } }),
      ], { name: 'Call to action', style: { base: { gap: 12, paddingVertical: 48, backgroundColor: '$primaryBg' } } });
    },
  },
  {
    id: 'footer',
    label: t('页脚', 'Footer'),
    icon: icons.alignJustify,
    make: () => {
      start();
      return n('Section', { width: 'contained', maxWidth: 1200 }, [
        n('Columns', { from: 'mobileAbove', gap: 24 }, [
          n('Column', null, [n('Heading', { text: t('我的网站', 'My site'), level: 5 }), para('一句话介绍。', 'One line about it.', { fontSize: 14 })], { style: { base: { gap: 6 } } }),
          n('Column', null, menu({ fontSize: 14, color: '$textSecondary' }), { style: { base: { gap: 6 } } }),
        ]),
        n('Divider'),
        n('Text', { text: '© 2026' }, null, { style: { base: { fontSize: 13, color: '$textTertiary', textAlign: 'center' } } }),
      ], { name: 'Footer', style: { base: { backgroundColor: '$bgSecondary', gap: 16 } } });
    },
  },
];
