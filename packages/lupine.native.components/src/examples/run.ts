// The tests of the examples, on a platform (a shell built with --test) or in a page: each prints "TEST ok|FAIL <name>"
// and at the end "TEST RESULT PASSED|FAILED".
import { testAnimation } from './animation/test';
import { testCharts, testData } from './data/test';
import { testForms, testPickers } from './forms/test';
import { testGame } from './game/test';
import { exampleGroups } from './groups';
import { testLists } from './lists/test';
import { testLooks } from './looks';
import { testLayout, testNav } from './nav/test';
import { testOverlays } from './overlays/test';
import { openGroup, result, showDemo, tester } from './tester';
import type { ExampleGroup } from './types';

/** the tests of the groups of the package (by the id of the group) */
export const exampleTests: { [group: string]: () => Promise<void> } = {
  forms: testForms,
  pickers: testPickers,
  overlays: testOverlays,
  lists: testLists,
  animation: testAnimation,
  nav: testNav,
  layout: testLayout,
  data: testData,
  charts: testCharts,
  game: testGame,
};

/**
 * Runs the tests of the examples in the ExampleBrowser that is shown: those of each example (at the top of its page),
 * then that of its group. only: ids of groups; looks: screenshots in the dark theme and other languages afterwards.
 */
export const runExampleTests = async (o: { groups?: ExampleGroup[]; only?: string[]; looks?: boolean } = {}) => {
  const groups = (o.groups || exampleGroups).filter((g) => !o.only || o.only.includes(g.id));
  for (const g of groups) {
    for (const e of g.examples) {
      if (!e.test) continue;
      await openGroup(g.id);
      await showDemo(e.id);
      await e.test(tester);
    }
    const test = g.test || exampleTests[g.id];
    if (test) await test(tester);
  }
  if (o.looks) await testLooks();
  return result();
};

export { tester };
export type { Tester } from './tester';
