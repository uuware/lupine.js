import { act, check, click, openGroup, shot, showDemo, sleep, text, touch } from '../tester';

export const testChartsMore = async () => {
  await openGroup('charts');
  const tap = async (id: string, x: number, y: number) => {
    const [w, h] = [Number(act(id, 'width')), Number(act(id, 'height'))];
    touch(id, 'start', w * x, h * y);
    touch(id, 'end', w * x, h * y);
    await sleep(80);
  };
  await showDemo('composite');
  await sleep(700);
  await tap('composite-canvas', 0.8, 0.5);
  check('CompositeChart: touched', text('composite-value'), (s: string) => s === '5' || s === '6');
  await shot('composite');
  await showDemo('funnel');
  await sleep(700);
  await tap('funnel-canvas', 0.6, 0.5);
  await shot('funnel');
  await showDemo('radial');
  await sleep(700);
  await tap('radial-canvas', 0.75, 0.5);
  await shot('radial');
  await showDemo('bars-list');
  check('BarsList: the largest first', text('bars-0-value'), '4,820');
  await click('bars-1');
  check('BarsList: onPress', text('bars-value'), '/docs/getting-started');
  await shot('bars-list');
};
