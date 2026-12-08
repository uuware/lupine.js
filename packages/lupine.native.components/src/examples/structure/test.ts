import { act, check, click, exists, openGroup, shot, showDemo, sleep, text, type, until } from '../tester';
import { handles } from './index';

const num = (id: string, what: string) => Number(act(id, what));
const near = (a: number, b: number, d = 1.5) => Math.abs(a - b) <= d;

export const testStructureLayout = async () => {
  await openGroup('layout');

  // ---- Divider
  await showDemo('divider');
  check('Divider: a text', text('div-text-text'), 'or');
  check('Divider: vertical, thin and as high as its row', near(num('div-vertical', 'width'), 1) && num('div-vertical', 'height') > 10);
  check('Divider: dashed', num('div-dashed', 'width') > 100);
  await shot('structure-divider', 300);

  // ---- Card
  await showDemo('card-parts');
  check('Card: title, subtitle', text('card-a-title') === 'Lisbon in spring' && text('card-a-subtitle') === '3 days · 2 people');
  check('Card: cover, actions', exists('card-a-cover') && exists('card-a-actions'));
  await click('card-a-like', 150);
  check('Card: an action', text('card-a-like-title'), 'Liked');
  check('Card: as before without parts', exists('card-d-header') || exists('card-d-body'), false);
  await shot('structure-card', 800);

  // ---- Steps, Wizard vertical
  await showDemo('steps-vertical');
  check('Steps vertical: below each other', near(num('vsteps-1', 'screenX'), num('vsteps-0', 'screenX')) && near(num('vsteps-3', 'screenX'), num('vsteps-0', 'screenX')));
  check('Steps: a status', text('vsteps-2-title'), 'Payment refused');
  check('Wizard vertical: later steps not made yet', exists('vwiz-check'), false);
  await click('vwiz-next', 150);
  check('Wizard vertical: not valid yet', exists('vwiz-check'), false);
  await type('vwiz-name', 'Ada');
  act('vwiz-name', 'blur');
  await click('vwiz-next', 200);
  check('Wizard vertical: the next step', text('vwiz-check'), 'Hello Ada');
  check('Wizard vertical: its content under its title', near(num('vwiz-check', 'screenX'), num('vwiz-1-title', 'screenX')));
  await shot('structure-steps', 300);
  await click('vwiz-next', 200);
  await click('vwiz-next', 200);
  check('Wizard vertical: done', text('vwiz-done'), 'Done');

  // ---- Masonry
  await showDemo('masonry');
  await sleep(200);
  const placed = () => {
    const bottoms = [0, 0];
    for (let i = 0; i < 8; i++) {
      const c = bottoms[1] < bottoms[0] - 0.5 ? 1 : 0;
      const x = num(`masonry-${i}`, 'x');
      const y = num(`masonry-${i}`, 'y');
      if ((c === 0 ? x > 1 : x < 10) || !near(y, bottoms[c], 2)) return `#${i} at ${x},${y}, column ${c} at ${bottoms[c]}`;
      bottoms[c] += num(`masonry-${i}`, 'height') + 8;
    }
    return 'ok';
  };
  check('Masonry: each in the shortest column', placed(), 'ok');
  check('Masonry: two columns', near(num('masonry-0', 'width'), num('masonry-1', 'width')) && num('masonry-1', 'x') > num('masonry-0', 'width'));
  await click('masonry-add', 300);
  check('Masonry: one more', exists('masonry-8'));
  await shot('structure-masonry', 300);

  // ---- ScrollShadow
  await showDemo('scroll-shadow');
  await sleep(200);
  check('ScrollShadow: at the top, no fade above', exists('shadow-start'), false);
  check('ScrollShadow: more below, a fade', exists('shadow-end'));
  handles.shadow.scrollTo({ y: 120, animated: false });
  check('ScrollShadow: in the middle, both', await until(() => exists('shadow-start') && exists('shadow-end'), 1500), true);
  check('ScrollShadow: horizontal, more on the right', exists('shadow-h-end') && !(exists('shadow-h-start')));
  await shot('structure-shadow', 300);
  handles.shadow.scrollTo({ y: 5000, animated: false });
  check('ScrollShadow: at the end, none below', await until(() => !(exists('shadow-end')), 1500), true);

  // ---- Sticky
  await showDemo('sticky');
  check('Sticky: nothing stuck at the top', exists('sticky-stuck'), false);
  handles.sticky.scrollTo({ y: 150, animated: false });
  check('Sticky: a header stuck', await until(() => exists('sticky-stuck'), 1500), true);
  // (the title is in a padding of 8)
  check('Sticky: at the top', handles.stuck && near(handles.stuck.measure().pageY, handles.sticky.measure().pageY + 8, 2));
  await shot('structure-sticky', 300);
  handles.sticky.scrollTo({ y: 0, animated: false });
  check('Sticky: back, none', await until(() => !exists('sticky-stuck'), 1500), true);

  // ---- Anchor
  await showDemo('anchor');
  await sleep(200);
  check('Anchor: the first part', text('toc-active'), 'active: intro');
  await click('toc-usage', 900);
  check('Anchor: a press, marked', text('toc-active'), 'active: usage');
  check('Anchor: scrolled to it', near(handles['toc-usage'].measure().pageY, handles.anchor.measure().pageY, 14));
  await shot('structure-anchor', 300);
  await click('toc-h-faq', 900);
  check('Anchor: the last (short) one', text('toc-active'), 'active: faq');
  handles.anchor.scrollTo({ y: 0, animated: false });
  check('Anchor: marked while scrolling', await until(() => text('toc-active') === 'active: intro', 1500), true);

  // ---- OverflowList
  await showDemo('overflow-list');
  await sleep(200);
  const more = () => Number(text('ovf-more-text').replace('+', ''));
  const visible = () => Array.from({ length: 10 }, (_, i) => exists(`ovf-${i}`)).filter(Boolean).length;
  check('OverflowList: some and +N', exists('ovf-more') && visible() > 1 && visible() + more() === 10);
  check('OverflowList: in its width', num('ovf-more', 'screenX') + num('ovf-more', 'width') <= num('ovf', 'screenX') + num('ovf', 'width') + 1);
  const shown = visible();
  await click('ovf-more', 100);
  check('OverflowList: onMore, the hidden ones', text('ovf-hidden').split(', ').length, 10 - shown);
  await click('ovf-width', 400);
  check('OverflowList: narrower, fewer', await until(() => visible() < shown, 1500), true);
  await shot('structure-overflow', 300);
  await click('ovf-width', 300);
};

export const testStructureForms = async () => {
  await openGroup('forms');

  // ---- prefix, suffix
  await showDemo('field-affix');
  check('TextField: prefix, suffix', text('affix-site-prefix') === 'https://' && text('affix-site-suffix') === '.com' && text('affix-weight-suffix') === 'kg');
  check('TextField: prefix before the input', num('affix-site-prefix', 'screenX') < num('affix-site', 'screenX'));
  await click('affix-unit-menu', 400);
  await click('popup-lb', 400);
  check('TextField: a menu as suffix', text('affix-unit-value'), 'lb');
  await shot('structure-affix', 300);

  // ---- grows
  await showDemo('field-grow');
  const h0 = num('grow', 'height');
  await click('grow-long', 200);
  const h1 = num('grow', 'height');
  check('TextField multiline: grows', h1 > h0 + 30);
  check('TextField multiline: up to maxRows', h1 < h0 * 3);
  await shot('structure-grow', 300);
  await click('grow-clear', 200);
  check('TextField multiline: back to minRows', near(num('grow', 'height'), h0));
  await type('grow', 'one\ntwo\nthree');
  check('TextField multiline: lines (a third line, by its real size)', num('grow', 'height') > h0 + 4);
  act('grow', 'blur');
  await click('grow-clear', 100);
};

export const testStructureMedia = async () => {
  await openGroup('media');

  // ---- ImageList
  await showDemo('image-list');
  check('ImageList: the pictures', exists('imgs-5') && !exists('imgs-6'));
  check('ImageList: 3 columns', near(num('imgs-3', 'screenX'), num('imgs-0', 'screenX')) && num('imgs-1', 'screenX') > num('imgs-0', 'screenX'));
  check('ImageList: square', near(num('imgs-0', 'width'), num('imgs-0', 'height')));
  check('ImageList: loaded', await until(() => exists('imgs-1-loaded'), 3000), true);
  await click('imgs-1', 600);
  check('ImageList: a press, the viewer', text('images-index'), '2 / 6');
  await click('images-close', 500);
  check('ImageList: captions', text('imgs-captions-1-caption'), 'Canyon');
  await shot('structure-images', 1500);

  // ---- LazyLoad
  await showDemo('lazy-load');
  await sleep(400);
  check('LazyLoad: the first is made', exists('lazy-0-content'));
  check('LazyLoad: a far one is not', exists('lazy-7-content') === false && exists('lazy-7-placeholder'));
  check('LazyLoad: below the scroll view (in the window) is not either (root)', exists('lazy-3-content'), false);
  handles.lazy.scrollTo({ y: 5000, animated: false });
  check('LazyLoad: made when near', await until(() => exists('lazy-7-content'), 2000), true);
  await shot('structure-lazy', 300);
};
