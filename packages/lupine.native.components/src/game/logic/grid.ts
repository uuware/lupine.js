/**
 * Finds what is near among thousands of moving things: put all of them in once a frame, then ask. cell: about the size of
 * the largest one. Lists are used again, so nothing is thrown away while the game runs.
 */
export const createNearby = <T extends { x: number; y: number }>(cell: number) => {
  const cells = new Map<number, T[]>();
  const spare: T[][] = [];
  const key = (cx: number, cy: number) => cx * 73856093 + cy * 19349663;
  return {
    clear: () => {
      for (const list of cells.values()) {
        list.length = 0;
        spare.push(list);
      }
      cells.clear();
    },
    add: (item: T) => {
      const k = key(Math.floor(item.x / cell), Math.floor(item.y / cell));
      const list = cells.get(k);
      if (list) list.push(item);
      else {
        const fresh = spare.pop() ?? [];
        fresh.push(item);
        cells.set(k, fresh);
      }
    },
    /** calls back for each one within the radius (its middle); return true to stop */
    each: (x: number, y: number, radius: number, found: (item: T, far2: number) => boolean | void) => {
      const r2 = radius * radius;
      for (let cx = Math.floor((x - radius) / cell); cx <= Math.floor((x + radius) / cell); cx++)
        for (let cy = Math.floor((y - radius) / cell); cy <= Math.floor((y + radius) / cell); cy++)
          for (const item of cells.get(key(cx, cy)) ?? []) {
            // two far cells can have the same key: their things are too far away
            const far2 = (item.x - x) ** 2 + (item.y - y) ** 2;
            if (far2 <= r2 && Math.floor(item.x / cell) === cx && Math.floor(item.y / cell) === cy && found(item, far2)) return;
          }
    },
  };
};

/** Objects that are used again (bullets, sparks): take() gives an old one, drop(one) puts it back. */
export const createPool = <T>(make: () => T, reset?: (item: T) => void) => {
  const free: T[] = [];
  return {
    take: (): T => {
      const item = free.pop() ?? make();
      reset?.(item);
      return item;
    },
    drop: (item: T) => void free.push(item),
    size: () => free.length,
  };
};
