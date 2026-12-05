// ?test (with #components): the tests of the examples in the browser, with the test hook of lupine.native.core/web. The
// console gets "TEST ok|FAIL <name>" and "TEST RESULT ..."; ?test=forms,pickers: only those groups.
import { runExampleTests, tester } from 'lupine.native.components/examples/run';

export const run = async (only?: string[]) => {
  await tester.until(() => tester.exists('page-home'), 10000);
  return runExampleTests({ only });
};
