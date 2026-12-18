// The tests of the examples, on a platform (a shell built with --test) or in a page: each prints "TEST ok|FAIL <name>"
// and at the end "TEST RESULT PASSED|FAILED".
import { testAnimation } from './animation/test';
import { testChartsMore } from './charts/test';
import { testChat } from './chat/test';
import { testCharts, testData } from './data/test';
import { testTableMore } from './data/table-test';
import { testDisplay } from './display/test';
import { testDisplayMore } from './display/more-test';
import { testEffects, testEffectsDisplay } from './effects/test';
import { testFormsMore } from './forms/more-test';
import { testPickersMore } from './forms/range-test';
import { testMedia } from './media/test';
import { testForms, testPickers } from './forms/test';
import { testGame } from './game/test';
import { testIcons } from './icons/test';
import { testInputsDisplay, testInputsForms, testInputsPickers } from './inputs/test';
import { exampleGroups } from './groups';
import { testLists } from './lists/test';
import { testLines } from './lines/test';
import { testLooks } from './looks';
import { testLayout, testNav } from './nav/test';
import { testOverlays } from './overlays/test';
import { testPages, testPlayers } from './pages/test';
import { testStructureForms, testStructureLayout, testStructureMedia } from './structure/test';
import { openGroup, result, showDemo, tester } from './tester';
import type { ExampleGroup } from './types';

/** the tests of the groups of the package (by the id of the group) */
export const exampleTests: { [group: string]: () => Promise<void> } = {
  forms: async () => (await testForms(), await testFormsMore(), await testStructureForms(), await testInputsForms()),
  icons: testIcons,
  pickers: async () => (await testPickers(), await testPickersMore(), await testInputsPickers()),
  overlays: testOverlays,
  lists: testLists,
  animation: async () => (await testAnimation(), await testEffects()),
  lines: testLines,
  nav: testNav,
  layout: async () => (await testLayout(), await testStructureLayout()),
  display: async () => (await testDisplay(), await testDisplayMore(), await testEffectsDisplay(), await testInputsDisplay()),
  media: async () => (await testMedia(), await testStructureMedia(), await testPlayers()),
  data: async () => (await testData(), await testTableMore()),
  charts: async () => (await testCharts(), await testChartsMore()),
  chat: testChat,
  pages: testPages,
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
