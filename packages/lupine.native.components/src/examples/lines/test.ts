import { decoLineKinds } from '../../index';
import { act, check, click, drag, exists, openGroup, shot, showDemo, text, until } from '../tester';

const h = (id: string) => Number(act(id, 'height'));

/** the decorative lines and the gradients */
export const testLines = async () => {
  await openGroup('lines');

  // every kind draws, in the default colours and then in six, and grows with the height
  for (const demo of ['deco-neon', 'deco-lights', 'deco-bands', 'deco-twist', 'deco-dots']) {
    await showDemo(demo);
    await shot(demo, 500);
  }
  check('DecoLine: every kind', decoLineKinds.every((k) => exists(`line-${k}`)));
  await showDemo('deco-twist');
  const rope = h('line-rope');
  await click('lines-height-8', 300);
  check('DecoLine: higher', await until(() => h('line-rope') > rope, 2000));
  await click('lines-colors-six', 300);
  await shot('deco-twist-six', 500);
  await click('lines-run', 100);
  check('DecoLine: paused', text('lines-run-title'), 'Run');
  await click('lines-run', 100);
  await click('lines-height-4', 100);
  await click('lines-colors-default', 100);

  // the editor: a colour more, one moved, the angle
  await showDemo('gradient-editor');
  const stops = () => (text('ge-css').match(/%/g) || []).length;
  check('GradientEditor: three colors', stops(), 3);
  await click('ge-add', 150);
  check('GradientEditor: a fourth', stops(), 4);
  await click('ge-remove', 150);
  check('GradientEditor: removed', stops(), 3);
  const w = Number(act('ge-bar', 'width'));
  const before = text('ge-css');
  await drag('ge-bar', [13 + (w - 26) * 0.6, 20], [13 + (w - 26) * 0.3, 20], { steps: 4 });
  check('GradientEditor: moved', await until(() => text('ge-css') !== before, 1500));
  await shot('gradient-editor', 300);

  // the list: choose one, then a new one is added there
  await showDemo('gradient-pick');
  await click('gp-open', 600);
  check('pickGradient: the list', await until(() => exists('gp-item-2'), 2000));
  await shot('gradient-pick-list', 300);
  await click('gp-item-2', 600);
  check('pickGradient: chosen', await until(() => text('gp-name') === 'Ocean', 2000));
};
