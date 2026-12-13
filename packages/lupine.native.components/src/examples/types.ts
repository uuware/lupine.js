import { Child } from 'lupine.native.core';
import type { IconName } from '../index';
import type { Tester } from './tester';

/** One example: a component, or a few that belong together, in use. */
export interface Example {
  /** unique in its group; its card has the testID 'demo-<id>' */
  id: string;
  /** names of the components (what the search finds) */
  title: string;
  /** a normal component: signals make it interactive */
  render: () => Child;
  /** the source shown under it (npm run examples in lupine.native.components fills those of the package) */
  code?: string;
  /** an automated test, with the example at the top of its page */
  test?: (t: Tester) => Promise<void>;
}
export interface ExampleGroup {
  id: string;
  /** in English; the text 'examples.<id>' in other languages */
  name: string;
  icon: IconName;
  color: string;
  examples: Example[];
  /** shown at the top of the page, above the examples (it doesn't scroll with them) */
  header?: () => Child;
  /** a test of the whole group (after those of the examples): opens the page itself */
  test?: (t: Tester) => Promise<void>;
}
