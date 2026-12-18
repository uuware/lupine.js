// What a new page, frame or global block starts with: the dialog that makes one shows these, each with a small sketch.
// They are made of the ready-made sections (sections.ts); every node gets a new id.

import type { CmsNode, DocKind, I18nText } from '../shared/model';
import { STARTER_CARDS } from './cards';
import { cloneNew } from '../shared/tree';
import { n, start, t } from './build';
import { SECTIONS } from './sections';

export interface PageTemplate {
  id: string;
  kind: DocKind;
  label: I18nText;
  hint?: I18nText;
  /**
   * The sketch of the layout: rows from the top, each a list of parts (letters) side by side: 'H' header, 'M' menu,
   * 'X' hero, 'B' body, 'S' side menu, 'A' aside, 'C' cards, 'F' footer, '*' the page (in a frame).
   */
  sketch: string[];
  /** has its own header and footer: no frame around it */
  frameless?: boolean;
  /** the root of the document */
  make: () => CmsNode;
}

const section = (id: string): CmsNode => {
  const s = SECTIONS.find((x) => x.id === id);
  if (!s) throw new Error(`no section ${id}`);
  return s.make();
};
/** a root with these children; each node gets an id of its own */
const root = (type: 'Page' | 'Box', children: CmsNode[], slots?: { [slot: string]: CmsNode[] }): CmsNode => {
  const ids = new Set<string>(['root']);
  const fresh = children.map((c) => cloneNew(c, ids));
  return { id: 'root', type, slots: { ...(type === 'Page' ? { top: [], bottom: [] } : {}), ...(slots || {}), default: fresh } };
};
const para = (zh: string, en: string, style: object = {}) => n('Text', { text: t(zh, en) }, null, { style: { base: { color: '$textSecondary', ...style } } });
const slot = () => n('Slot', null, null, { id: 'slot' });

const article = (): CmsNode => {
  start();
  return n('Section', { width: 'contained', maxWidth: 760 }, [
    n('Heading', { text: t('文章标题', 'The title of the article'), level: 1 }),
    para('2026 年 12 月 · 作者', 'December 2026 · the author', { fontSize: 14 }),
    n('Image', { src: '', alt: '', ratio: 1.78 }, null, { style: { base: { borderRadius: 12 } } }),
    n('Markdown', {
      text: t(
        '第一段：说清楚这篇文章讲什么。\n\n## 小标题\n\n正文。可以有**粗体**、[链接](/about) 和列表：\n\n- 第一点\n- 第二点',
        'The first paragraph: what this is about.\n\n## A heading\n\nThe text, with **bold**, [links](/about) and lists:\n\n- one point\n- another',
      ),
    }),
  ], { name: 'Article', style: { base: { gap: 16, paddingVertical: 32 } } });
};

const faq = (): CmsNode => {
  start();
  const item = (qz: string, qe: string, az: string, ae: string) => n('AccordionItem', { title: t(qz, qe) }, [n('Text', { text: t(az, ae) })]);
  return n('Section', { width: 'contained', maxWidth: 860 }, [
    n('Heading', { text: t('常见问题', 'Questions people ask'), level: 1 }),
    n('Accordion', { firstOpen: true }, [
      item('怎么开始？', 'How do I start?', '注册一个账号，然后按提示做。', 'Make an account, then follow the steps.'),
      item('要多少钱？', 'What does it cost?', '基本功能免费。', 'The basics are free.'),
      item('怎么联系你们？', 'How do I reach you?', '页面下方有联系方式。', 'See the bottom of the page.'),
    ]),
  ], { name: 'Questions', style: { base: { gap: 16, paddingVertical: 32 } } });
};

const plain = (): CmsNode => {
  start();
  return n('Section', { width: 'contained', maxWidth: 1200 }, [
    n('Heading', { text: t('页面标题', 'Page title'), level: 1 }),
    para('这里是页面的内容。', 'The content of the page.'),
  ], { name: 'Body', style: { base: { gap: 12, paddingVertical: 32 } } });
};

/** layout 3 of the plan: the menu as a column at the left, the header and the body at its right */
const leftFirst = (): CmsNode => {
  start();
  const side = section('side-menu');
  return n('Columns', { from: 'tabletAbove', gap: 0 }, [
    n('Column', { width: 240 }, [side], { name: 'Left', style: { base: { backgroundColor: '$sidebar', padding: 12 } } }),
    n('Column', { share: 1 }, [section('header'), plain()], { name: 'Right' }),
  ], { name: 'Menu + header and body', style: { base: { flex: 1 } } });
};

export const PAGE_TEMPLATES: PageTemplate[] = [
  { id: 'blank', kind: 'page', label: t('空白（用网站的框架）', 'Blank (in the site frame)'), sketch: ['*'], make: () => root('Page', []) },
  { id: 'plain', kind: 'page', label: t('标题和文字（用框架）', 'A title and text (in the frame)'), sketch: ['*'], make: () => root('Page', [plain()]) },
  { id: 'article', kind: 'page', label: t('文章（用框架）', 'An article (in the frame)'), sketch: ['*'], make: () => root('Page', [article()]) },
  { id: 'faq', kind: 'page', label: t('常见问题（用框架）', 'Questions (in the frame)'), sketch: ['*'], make: () => root('Page', [faq()]) },
  {
    id: 'landing', kind: 'page', frameless: true, label: t('落地页', 'Landing page'), sketch: ['H', 'X', 'CCC', 'BB', 'F'],
    make: () => root('Page', ['header', 'hero', 'cards', 'two-columns', 'cta', 'footer'].map(section)),
  },
  {
    id: 'menu-row', kind: 'page', frameless: true, label: t('页头 + 横向菜单 + 正文 + 页脚', 'Header, a menu row, the body, a footer'), sketch: ['H', 'M', 'B', 'F'],
    make: () => root('Page', [section('header'), section('menu-row'), plain(), section('footer')]),
  },
  {
    id: 'side', kind: 'page', frameless: true, label: t('页头 + 左菜单和正文 + 页脚', 'Header, a menu at the left and the body, a footer'), sketch: ['H', 'SB', 'F'],
    make: () => root('Page', [section('header'), section('layout-side'), section('footer')]),
  },
  {
    id: 'left-first', kind: 'page', frameless: true, label: t('左菜单，右边页头和正文', 'A menu at the left, the header and the body at its right'), sketch: ['SH', 'SB'],
    make: () => root('Page', [leftFirst()]),
  },
  {
    id: 'three', kind: 'page', frameless: true, label: t('页头 + 左菜单、正文、右栏 + 页脚', 'Header, menu, body and an aside, a footer'), sketch: ['H', 'SBA', 'F'],
    make: () => root('Page', [section('header'), section('layout-three'), section('footer')]),
  },
  // frames: the page is where the Slot is
  { id: 'frame-blank', kind: 'frame', label: t('只有页面位置', 'Only the place of the page'), sketch: ['*'], make: () => root('Page', [slot()]) },
  { id: 'frame-hf', kind: 'frame', label: t('页头 + 页面 + 页脚', 'Header, the page, a footer'), sketch: ['H', '*', 'F'], make: () => root('Page', [section('header'), slot(), section('footer')]) },
  {
    id: 'frame-menu', kind: 'frame', label: t('页头 + 横向菜单 + 页面 + 页脚', 'Header, a menu row, the page, a footer'), sketch: ['H', 'M', '*', 'F'],
    make: () => root('Page', [section('header'), section('menu-row'), slot(), section('footer')]),
  },
  {
    id: 'frame-side', kind: 'frame', label: t('页头 + 左菜单和页面 + 页脚', 'Header, a menu at the left and the page, a footer'), sketch: ['H', 'S*', 'F'],
    make: () => {
      start();
      const cols = n('Section', { width: 'contained', maxWidth: 1200 }, [
        n('Columns', { from: 'tabletAbove', gap: 24 }, [n('Column', { width: 220 }, [section('side-menu')], { name: 'Left' }), n('Column', { share: 1 }, [slot()], { name: 'Main' })]),
      ], { name: 'Menu + page' });
      return root('Page', [section('header'), cols, section('footer')]);
    },
  },
  // global blocks
  { id: 'global-blank', kind: 'global', label: t('空白', 'Blank'), sketch: ['B'], make: () => root('Box', []) },
  { id: 'global-header', kind: 'global', label: t('页头', 'Header'), sketch: ['H'], make: () => root('Box', [section('header')]) },
  { id: 'global-footer', kind: 'global', label: t('页脚', 'Footer'), sketch: ['F'], make: () => root('Box', [section('footer')]) },
  // cards: the item of a List
  { id: 'card-blank', kind: 'card', label: t('空白', 'Blank'), sketch: ['B'], make: () => root('Box', []) },
  ...STARTER_CARDS.map((c) => ({ id: `card-${c.id}`, kind: 'card' as DocKind, label: c.label, sketch: c.sketch, make: () => c.root() })),
];
