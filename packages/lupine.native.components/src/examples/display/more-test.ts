import { act, check, click, exists, openGroup, shot, showDemo, sleep, text, type, until } from '../tester';

const long =
  'Lupine native draws its views with the controls of each platform: the same code runs on iOS, Android, macOS, Windows and in a browser. ' +
  'Signals change only what depends on them, so a list of thousands of rows stays fast, and the controls follow the theme and the language of the app.';

export const testDisplayMore = async () => {
  await openGroup('display');

  // ---- Countdown
  await showDemo('countdown');
  check('Countdown: blocks', text('cd-year-1').trim(), 'days');
  await click('cd-reset', 100);
  check('Countdown: 3 seconds', text('cd-short'), '00:03');
  const ended = text('cd-ended');
  await sleep(1300);
  check('Countdown: it counts down', text('cd-short'), (v: string) => v === '00:02' || v === '00:01');
  check('Countdown: onEnd', await until(() => text('cd-ended') !== ended, 3500), true);
  check('Countdown: 0', text('cd-short'), '00:00');
  await click('cd-reset', 100);
  await click('cd-pause', 100);
  const paused = text('cd-short');
  await sleep(1200);
  check('Countdown: paused', text('cd-short'), paused);
  await click('cd-start', 1200);
  check('Countdown: goes on', text('cd-short') !== paused);
  const ms = text('cd-ms');
  await sleep(150);
  check('Countdown: millisecond', text('cd-ms') !== ms);
  await click('cd-ms-toggle', 100);
  const stopped = text('cd-ms');
  await sleep(300);
  check('Countdown: paused (a signal)', text('cd-ms'), stopped);
  await click('cd-ms-toggle', 100);
  await click('cd-code', 100);
  check('createCountdown', text('cd-code-title'), (v: string) => /^Send again in (10|9) s$/.test(v));
  await shot('display-countdown', 300);

  // ---- TextEllipsis
  await showDemo('ellipsis');
  check('TextEllipsis: longer, a toggle', await until(() => exists('ellipsis-toggle'), 2000), true);
  check('TextEllipsis: a short text has none', exists('ellipsis-short-toggle'), false);
  check('TextEllipsis: the whole text is there', text('ellipsis-text'), long);
  const cut = Number(act('ellipsis-text', 'height'));
  check('TextEllipsis: more', text('ellipsis-toggle'), 'more');
  await click('ellipsis-toggle', 300);
  check('TextEllipsis: expanded', Number(act('ellipsis-text', 'height')), (h: number) => h > cut + 10);
  check('TextEllipsis: less', text('ellipsis-toggle'), 'less');
  await shot('display-ellipsis', 300);
  await click('ellipsis-toggle', 300);
  check('TextEllipsis: collapsed', Math.abs(Number(act('ellipsis-text', 'height')) - cut) < 2);

  // ---- Highlight
  await showDemo('highlight');
  check('Highlight: the text', text('hl'), 'Signals make it fast: only what changes is drawn again.');
  check('Highlight: a search', text('hl-live'), long);
  await type('hl-search', ' platform');
  check('Highlight: other words, the same text', text('hl-live'), long);
  await shot('display-highlight', 300);

  // ---- NoticeBar
  await showDemo('noticebar');
  const x = Number(act('notice-text', 'screenX'));
  await sleep(1500);
  check('NoticeBar: a long text scrolls', Number(act('notice-text', 'screenX')) !== x);
  check('NoticeBar: a short one does not', exists('notice-short-text'), true);
  const item = text('notice-items-text');
  check('NoticeBar: items, one after another', await until(() => text('notice-items-text') !== item, 4000), true);
  await shot('display-noticebar', 300);
  await click('notice-close', 100);
  check('NoticeBar: closed', exists('notice'), false);
  check('NoticeBar: onClose', text('notice-closed'), 'closed 1');
  await click('notice-again', 100);
  check('NoticeBar: again', exists('notice'), true);

  // ---- Marquee
  await showDemo('marquee');
  const start = Number(act('marquee-text', 'screenX'));
  await sleep(800);
  check('Marquee: it rests at its start first', Number(act('marquee-text', 'screenX')), start);
  check('Marquee: then a long title moves', await until(() => Number(act('marquee-text', 'screenX')) < start, 3000), true);
  await click('marquee-run', 100);
  const held = act('marquee-text', 'screenX');
  await sleep(500);
  check('Marquee: running={false} holds it', act('marquee-text', 'screenX'), held);
  await click('marquee-text', 100);
  check('Marquee: a short title is at its start and stays', await until(() => Number(act('marquee-text', 'screenX')) === start, 1000), true);
  await click('marquee-run', 100);
  await sleep(2500);
  check('Marquee: it fits, so it does not move', Number(act('marquee-text', 'screenX')), start);
  await click('marquee-text', 100);
};
