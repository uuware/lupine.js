// The tests of one part (each starts the app with that part alone): --define=SUITE=components; the platform part without it
declare const SUITE: string;
const suite = typeof SUITE === 'undefined' ? 'gallery' : SUITE;
const suites: Record<string, () => Promise<unknown>> = {
  basics: () => import('./basics/index.test'),
  components: () => import('./components/index.test'),
  gallery: () => import('./gallery/index.test'),
  three: () => import('./three/index.test'),
  notes: () => import('./notes/index.test'),
  board: () => import('./board/index.test'),
  plugins: () => import('./plugins/index.test'),
  feel: () => import('./feel/index.test'),
  perf: () => import('./perf/index.test'),
};
(suites[suite] || (() => Promise.reject(new Error(`SUITE: ${Object.keys(suites).join(', ')}`))))().catch((e) => console.log(`TEST RESULT FAILED ${e}`));
