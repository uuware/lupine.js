import { setLang, setThemePref } from '../index';
import { click, openGroup, shot, showDemo, sleep } from './tester';

/** Screenshots in the dark theme, in another one, and in the other languages. */
export const testLooks = async () => {
  const pages: [string, string[]][] = [
    ['forms', ['segmented', 'fields', 'form', 'progress']],
    ['pickers', ['wheel', 'calendar', 'color']],
    ['overlays', ['sheets', 'pictures']],
    ['lists', ['swipeable', 'carousel-demo', 'virtuallist']],
    ['animation', ['easing', 'presence', 'count']],
    ['nav', ['crumbs', 'editable', 'tree']],
    ['layout', ['floating', 'split', 'timeline']],
    ['data', ['paging', 'people', 'markdown']],
    ['charts', ['line', 'column', 'round', 'heat']],
    ['game', ['pebbles', 'pieces', 'levels']],
  ];
  setThemePref('dark');
  for (const [group, examples] of pages) {
    await openGroup(group);
    for (const demo of examples) {
      await showDemo(demo);
      await shot(`dark-${demo}`, 400);
    }
  }
  await openGroup('overlays');
  await click('open-dialog', 400);
  await shot('dark-dialog');
  await click('dialog-no', 400);
  await click('menu-left', 400);
  await shot('dark-menu');
  await click('popup-mask', 400);
  await click('tip-press', 400);
  await shot('dark-tooltip', 100);
  await click('tooltip-mask', 400);
  await click('tour-start', 400);
  await shot('dark-tour');
  await click('tour-skip', 400);
  await click('banner-show', 400);
  await shot('dark-banner');
  await sleep(500);
  await openGroup('forms');
  await showDemo('select');
  await click('select', 500);
  await shot('dark-select');
  await click('select-sheet-cancel', 400);
  await openGroup('pickers');
  await click('date', 700);
  await shot('dark-date');
  await click('date-sheet-cancel', 400);

  setThemePref('ocean');
  setLang('zh-CN');
  await openGroup('pickers');
  await showDemo('calendar');
  await shot('zh-calendar');
  await showDemo('dates');
  await click('date', 700);
  await shot('zh-date');
  await click('date-sheet-cancel', 400);
  await openGroup('forms');
  await shot('zh-forms');
  setThemePref('sand');
  setLang('ja');
  await openGroup('pickers');
  await showDemo('dates');
  await click('datetime', 700);
  await shot('ja-datetime');
  await click('datetime-sheet-cancel', 400);
  setThemePref('light');
  setLang('en');
};
