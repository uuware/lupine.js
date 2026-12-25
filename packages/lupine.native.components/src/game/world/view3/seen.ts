/** What the eye sees of the land, in metres: it looks straight ahead (to smaller z) and down, never to a side. */
export const createSeen = () => {
  let [ex, ey, ez, sin, cos, tx, ty] = [0, 0, 0, 1, 0, 1, 1];
  let [gx, gy] = [1, 1];
  const seen = {
    /** x, y, z of the eye; pitch: how far it looks down; tall, wide: half of what it sees, a metre away */
    set: (x: number, y: number, z: number, pitch: number, tall: number, wide: number) => {
      (ex = x), (ey = y), (ez = z), (sin = Math.sin(pitch)), (cos = Math.cos(pitch)), (tx = wide), (ty = tall);
      (gx = Math.sqrt(1 + tx * tx)), (gy = Math.sqrt(1 + ty * ty));
    },
    /** is some of a ball in the picture? */
    ball: (x: number, y: number, z: number, r: number): boolean => {
      const a = ey - y, b = ez - z;
      const d = a * sin + b * cos;
      return d > -r && Math.abs(b * sin - a * cos) <= d * ty + r * gy && Math.abs(x - ex) <= d * tx + r * gx;
    },
    /** the last and the first z of the ground that is in the picture, between two heights */
    far: (low: number) => ez - ((ey - low) * (cos + ty * sin)) / Math.max(0.1, sin - ty * cos),
    near: (high: number) => ez - ((ey - high) * (cos - ty * sin)) / (sin + ty * cos),
    /** half of the width that is seen there */
    half: (y: number, z: number) => Math.max(0, (ey - y) * sin + (ez - z) * cos) * tx,
    x: () => ex,
  };
  return seen;
};
export type Seen = ReturnType<typeof createSeen>;
