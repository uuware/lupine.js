import { act, check, click, exists, openGroup, shot, showDemo, sleep, text, type } from '../tester';

const width = (id: string) => Math.round(Number(act(id, 'width')));

export const testIcons = async () => {
  await openGroup('icons');
  // the browser: a category, one pressed, the words of an icon found (close: x)
  await click('icons-chevron-left', 100);
  check('browser: the icon pressed', text('icons-picked-name'), 'chevron-left');
  await shot('icons-browser', 300);
  await type('icons-search', 'close');
  await sleep(200);
  check('browser: found by its words', exists('icons-x'), true);
  await click('icons-x', 100);
  check('browser: x picked', text('icons-picked-name'), 'x');
  await type('icons-search', '');
  await showDemo('icon-sizes');
  check('Icon: xs is 14', width('icon-xs'), 14);
  check('Icon: xl is 36', width('icon-xl'), 36);
  check('Icon: duotone, two tones', width('icon-duotone'), 36);
  await shot('icons-sizes', 300);
  await showDemo('icon-looks');
  check('Icon: gradient', width('icon-gradient'), 36);
  await shot('icons-looks', 300);
  await showDemo('icon-frames');
  // md 22 and a frame of 0.4 of it on each side
  check('frame: the icon and its padding', width('icon-circle'), 22 + 9 * 2);
  check('badge: 99+', text('icon-many-badge'), '99+');
  check('a stack is as large as its size', width('icon-stack'), 36);
  await shot('icons-frames', 300);
  await showDemo('icon-motion');
  await sleep(500);
  await shot('icons-motion', 0);
  await click('icon-pause', 300);
  check('paused', text('icon-paused'), 'paused');
  await click('icon-pause', 100);
};
