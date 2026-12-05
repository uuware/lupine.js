import { act, check, click, drag, exists, openGroup, shot, showDemo, sleep, text, touch, until } from '../tester';
import { infiniteScroll, loads, sectionScroll } from './index';

export const testLists = async () => {
  await openGroup('lists');
  await shot('lists');
  touch('swipe-1', 'start', 100, 20);
  touch('swipe-1', 'end', 100, 20);
  await sleep(100);
  check('Swipeable: press', text('swipe-value'), 'press Grace Hopper');
  await drag('swipe-0', [250, 20], [100, 24]);
  await sleep(400);
  await shot('swiped');
  await drag('swipe-2', [60, 20], [180, 24]);
  await sleep(400);
  await shot('swiped-left');
  await click('pin-2', 300);
  check('Swipeable: left action', text('swipe-value'), 'pin Alan Turing');
  await drag('swipe-1', [250, 20], [90, 24]);
  await sleep(300);
  await click('delete-1', 300);
  check('Swipeable: deleted', exists('swipe-1'), false);

  const order = () => text('sort-value');
  touch('sort-handle-0', 'start', 20, 20);
  for (let i = 1; i <= 5; i++) {
    await sleep(30);
    touch('sort-handle-0', 'move', 20, 20 + i * 20);
  }
  await shot('sorting', 300);
  touch('sort-handle-0', 'end', 20, 120);
  await sleep(500);
  check('SortList', order(), 'Viola Cello Banjo Double bass');
  await drag('sort-handle-3', [20, 20], [20, -200]);
  await sleep(500);
  check('SortList: to the top', order(), 'Double bass Viola Cello Banjo');

  touch('long-handle-0', 'start', 20, 20);
  touch('long-handle-0', 'move', 20, 80);
  touch('long-handle-0', 'move', 20, 150);
  await sleep(1500);
  await shot('sort-scroll', 0);
  touch('long-handle-0', 'end', 20, 150);
  await sleep(500);
  check('SortList: scrolls at its edge', /^first 2, 1 is number ([6-9]|1[0-2])$/.test(text('long-value')) || text('long-value'), true);

  await showDemo('carousel-demo');
  await click('carousel-dot-2', 0);
  check('Carousel', await until(() => text('carousel-value') === 'slide 3', 1000));
  check('Carousel: goes on and around', await until(() => text('carousel-value') === 'slide 1', 5000));
  await sleep(1800);
  check('Carousel (data, gap): the third first, paused', text('cards-value'), 'card 3');
  await click('cards-pause');
  check('Carousel: goes on when not paused', await until(() => text('cards-value') === 'card 4', 2500));
  check('Carousel: around', await until(() => text('cards-value') === 'card 1', 2500));
  await click('cards-pause');
  await click('cards-dot-1', 0);
  check('Carousel: a dot', await until(() => text('cards-value') === 'card 2', 1000));
  check('Accordion: open', Number(act('accordion', 'height')) > 190, true);
  const closed = Number(act('accordion', 'height'));
  await click('accordion-1', 500);
  check('Accordion: another height', Math.abs(Number(act('accordion', 'height')) - closed) > 10);
  await click('collapse-toggle', 500);
  check('Collapse', Math.round(Number(act('collapse', 'height'))), 70);
  await shot('folding');
  await click('collapse-toggle', 500);
  check('Collapse: closed', Math.round(Number(act('collapse', 'height'))), 0);

  await showDemo('virtuallist');
  check('VirtualList: only a few rows', exists('virtual-0') && !exists('virtual-60'));
  const h = [0, 1, 2, 3].map((i) => Number(act(`virtual-${i}`, 'height')));
  check('VirtualList: heights differ', new Set(h).size > 1);
  await click('virtual-go', 500);
  check('VirtualList: scrolled to a row', await until(() => exists('virtual-1000')));
  check('VirtualList: rows out of sight are gone', exists('virtual-0'), false);
  await shot('virtual');
  await click('virtual-top', 300);
  check('VirtualList: back', await until(() => exists('virtual-0')));

  await showDemo('sectionlist');
  sectionScroll(300);
  await sleep(300);
  await shot('sections');
  check('SectionList: a title stays', exists('section-A') || exists('section-B'));
  await showDemo('infinitelist');
  check('InfiniteList: first page', await until(() => exists('infinite-0')));
  infiniteScroll(1000);
  check('InfiniteList: second page', await until(() => loads().includes('1')));
  await sleep(800);
  infiniteScroll(2000);
  check('InfiniteList: last page', await until(() => loads().includes('2')));
  await sleep(800);
  infiniteScroll(3000);
  await sleep(600);
  check('InfiniteList: no more', loads().trim(), '0 1 2');
  await shot('infinite');
};
