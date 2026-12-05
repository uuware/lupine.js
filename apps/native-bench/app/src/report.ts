/** A line of JSON for bench/run.js. */
export const log = (x: { [name: string]: unknown }) => console.log(`TEST BENCH ${JSON.stringify(x)}`);
export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** The test actions; '' where a platform doesn't have one. */
export const act = (id: string, action: string, x?: unknown): any => {
  try {
    return (globalThis as any).__lupine.test?.(id, action, x);
  } catch {
    return '';
  }
};
export const median = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1];
