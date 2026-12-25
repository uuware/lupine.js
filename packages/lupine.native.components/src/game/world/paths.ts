// The way from one tile to another: A* over eight directions. free says where one can go; most: how many tiles are looked at.

export interface PathOptions {
  /** tiles that are looked at before it gives up (the way to the nearest one is given then) */
  most?: number;
  /** more than 1: this tile is slow */
  cost?: (x: number, y: number) => number;
  /** near enough, in tiles */
  near?: number;
}
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

/** The tiles x, y, x, y … after the first one, without those in the middle of a straight line; null: there is no way. */
export const findPath = (ax: number, ay: number, bx: number, by: number, free: (x: number, y: number) => boolean, o: PathOptions = {}): number[] | null => {
  const most = o.most ?? 600;
  const near = o.near ?? 0;
  const key = (x: number, y: number) => y * 65536 + x;
  // a heap of nodes: estimated length, number
  const xs: number[] = [ax];
  const ys: number[] = [ay];
  const from: number[] = [-1];
  const len: number[] = [0];
  const done: boolean[] = [false];
  const at = new Map<number, number>([[key(ax, ay), 0]]);
  const heap: number[] = [0];
  const guess = (x: number, y: number) => {
    const dx = Math.abs(x - bx);
    const dy = Math.abs(y - by);
    return (dx > dy ? dx + dy * 0.42 : dy + dx * 0.42) * 1.001;
  };
  const f: number[] = [guess(ax, ay)];
  const less = (a: number, b: number) => f[a] < f[b] || (f[a] === f[b] && a < b);
  const push = (n: number) => {
    let i = heap.length;
    heap.push(n);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(n, heap[p])) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = n;
  };
  const pop = () => {
    const top = heap[0];
    const n = heap.pop()!;
    const size = heap.length;
    if (size) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= size) break;
        if (c + 1 < size && less(heap[c + 1], heap[c])) c++;
        if (!less(heap[c], n)) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = n;
    }
    return top;
  };
  let best = 0;
  let looked = 0;
  let end = -1;
  while (heap.length && looked < most) {
    const n = pop();
    if (done[n]) continue;
    done[n] = true;
    looked++;
    const x = xs[n], y = ys[n];
    const left = guess(x, y);
    if (left < f[best] - len[best]) best = n;
    if (left <= near + 0.01) {
      end = n;
      break;
    }
    // the four sides first: a corner is only asked for when both sides of it are free
    const e = free(x + 1, y), w = free(x - 1, y), d = free(x, y + 1), u = free(x, y - 1);
    for (let q = 0; q < 8; q++) {
      const dx = DX[q], dy = DY[q];
      const nx = x + dx, ny = y + dy;
      if (q < 4) { if (!(q === 0 ? e : q === 1 ? w : q === 2 ? d : u)) continue; }
      else if (!(dx > 0 ? e : w) || !(dy > 0 ? d : u) || !free(nx, ny)) continue;
      const far = len[n] + (q < 4 ? 1 : 1.42) * (o.cost ? o.cost(nx, ny) : 1);
      const k = key(nx, ny);
      const old = at.get(k);
      if (old !== undefined && len[old] <= far) continue;
      const i = xs.length;
      xs.push(nx);
      ys.push(ny);
      from.push(n);
      len.push(far);
      done.push(false);
      f.push(far + guess(nx, ny));
      at.set(k, i);
      push(i);
    }
  }
  if (end < 0) {
    if (looked < most || best === 0) return null;
    end = best;
  }
  const out: number[] = [];
  for (let n = end; from[n] >= 0; n = from[n]) {
    const q = out.length;
    // in a straight line with the two before it: the one between goes
    if (q >= 4 && Math.sign(xs[n] - out[q - 2]) === Math.sign(out[q - 2] - out[q - 4]) && Math.sign(ys[n] - out[q - 1]) === Math.sign(out[q - 1] - out[q - 3])) out.length -= 2;
    out.push(xs[n], ys[n]);
  }
  const list: number[] = [];
  for (let i = out.length - 2; i >= 0; i -= 2) list.push(out[i], out[i + 1]);
  return list;
};
