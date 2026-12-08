import { act, check, click, drag, exists, openGroup, shot, showDemo, sleep, text, until } from '../tester';

const caret = (s: string) => s.replace(/[|_]$/, '');

/** the effects in the animation group */
export const testEffects = async () => {
  await openGroup('animation');

  await showDemo('fx-typewriter');
  check('Typewriter: types', await until(() => caret(text('fx-typewriter')).length > 3, 3000));
  check('Typewriter: the first text', await until(() => caret(text('fx-typewriter')) === 'Hello, world.', 4000));
  check('Typewriter: deletes', await until(() => caret(text('fx-typewriter')).length < 6, 5000));
  check('Typewriter: once', await until(() => caret(text('fx-typewriter-once')) === 'Only once, without a loop.', 4000));
  const word = text('fx-words-word');
  check('WordRotate: a word', ['iOS', 'Android', 'macOS', 'Windows', 'the web'].includes(word));
  check('WordRotate: the next one', await until(() => text('fx-words-word') !== word, 2500));
  await shot('fx-typewriter', 200);

  await showDemo('fx-gradient');
  check('GradientText: its size', Number(act('fx-gradient', 'width')) > 150 && Number(act('fx-gradient', 'height')) >= 34);
  await shot('fx-gradient', 600);

  await showDemo('fx-ripple');
  await click('fx-ripple', 60);
  check('Ripple: onPress', text('fx-ripple-count'), 'pressed 1');
  await drag('fx-ripple', [40, 30], [41, 30], { steps: 1, hold: 150 });
  await shot('fx-ripple', 0);
  await click('fx-shimmer-toggle', 50);
  await click('fx-shimmer-toggle', 400);
  check('Shimmer', exists('fx-shimmer'));
  await shot('fx-shimmer', 300);

  await showDemo('fx-list');
  check('AnimatedList: rows', await until(() => exists('fx-list-Grace'), 2000));
  await click('fx-list-add', 150);
  await shot('fx-list', 100);
  check('AnimatedList: added', await until(() => exists('fx-list-Edsger'), 2000));

  await showDemo('fx-background');
  check('Background', exists('fx-background'));
  await shot('fx-background', 300);
  for (const kind of ['grid', 'radial', 'aurora', 'linear']) {
    await click(`fx-bg-kind-${kind}`, 50);
    await shot(`fx-background-${kind}`, 300);
  }

  await showDemo('fx-confetti');
  await click('fx-confetti', 350);
  await shot('fx-confetti', 0);
  await click('fx-rain', 900);
  await shot('fx-rain', 0);
};

/** the effects in the display group */
export const testEffectsDisplay = async () => {
  await openGroup('display');

  await showDemo('fx-rolling');
  check('RollingNumber', text('fx-rolling-value'), '1,234');
  await click('fx-rolling-more', 50);
  check('RollingNumber: the new value', text('fx-rolling-value'), '2,221');
  await shot('fx-rolling-moving', 150);
  await click('fx-rolling-less', 50);
  await click('fx-rolling-less', 50);
  check('RollingNumber: shorter', text('fx-rolling-value'), '221');
  await click('fx-rolling-text-next', 120);
  check('RollingText', text('fx-rolling-text-value'), 'BOARDING');
  await shot('fx-rolling', 900);

  await showDemo('fx-code');
  check('CodeBlock: the code', text('fx-code-code').startsWith('// a counter'));
  check('CodeBlock: line numbers', text('fx-code-lines').split('\n').length, 7);
  await click('fx-code-copy', 100);
  await shot('fx-code', 300);
  for (const language of ['json', 'bash', 'python']) {
    await click(`fx-code-lang-${language}`, 50);
    await shot(`fx-code-${language}`, 200);
  }

  await showDemo('fx-compare');
  await until(() => Number(act('fx-compare', 'width')) > 0);
  const w = Number(act('fx-compare', 'width'));
  await drag('fx-compare', [w / 2, 60], [w / 4, 62], { steps: 4 });
  check('CompareSlider: dragged', text('fx-compare-value'), (v: string) => Math.abs(parseInt(v) - 25) <= 2);
  await shot('fx-compare', 1200);

  await showDemo('fx-format');
  check('formatNumber', text('fx-format-number'), '1,234,567.891');
  check('formatNumber: compact', text('fx-format-compact'), '1.2K');
  check('formatFileSize', text('fx-format-size'), '1.5 MB');
  check('relativeTime', text('fx-format-ago'), (v: string) => /3/.test(v));
  check('Time', text('fx-time'), (v: string) => v.length > 0);
  await sleep(10);
  await shot('fx-format', 200);
};
