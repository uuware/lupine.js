/**
 * Loads many things at the same time, and tells how far it is (0 to 1): for the first page of a game.
 *   const got = await loadAll({ hero: () => stage.textures.load(hero), levels: () => fetchJson(url) }, { onProgress: setPart });
 *   got.hero, got.levels
 * tries: how often each is tried (2); at once: how many at the same time (6). The first that fails in the end is thrown.
 */
export const loadAll = async <T extends { [name: string]: () => unknown }>(tasks: T, o: { onProgress?: (part: number, name: string) => void; tries?: number; atOnce?: number } = {}): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> => {
  const names = Object.keys(tasks);
  const out: any = {};
  let [next, done] = [0, 0];
  let failed: { error: unknown } | null = null;
  const one = async () => {
    while (next < names.length && !failed) {
      const name = names[next++];
      for (let left = o.tries ?? 2; ; ) {
        try {
          out[name] = await tasks[name]();
          break;
        } catch (error) {
          if (--left > 0) continue;
          failed ??= { error };
          return;
        }
      }
      o.onProgress?.(++done / names.length, name);
    }
  };
  await Promise.all(Array.from({ length: Math.min(names.length, o.atOnce ?? 6) }, one));
  if (failed) throw (failed as { error: unknown }).error;
  return out;
};
