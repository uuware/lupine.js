import * as THREE from 'three';

// How bright a picture is and how well bodies stand out from the land, in numbers: for tests and for tuning the light.

export interface Brightness {
  /** how light the picture is to the eye (CIE L*, 0 black to 100 white): the middle one of all points, and the one that only a quarter is darker than */
  middle: number;
  dark: number;
  /** how far the colours of a body are from the land behind it (CIE delta E; from about 10 on one sees it at a glance), and what part of the picture it covers */
  hunter: number;
  animals: number;
  covers: [number, number];
}

const line = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const curve = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
/** L*, a*, b* of a point */
export const lab = (r: number, g: number, b: number): [number, number, number] => {
  const [R, G, B] = [line(r / 255), line(g / 255), line(b / 255)];
  const x = curve((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505);
  const y = curve(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = curve((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const middleOf = (list: number[], at = 0.5) => (list.length ? list.sort((a, b) => a - b)[Math.floor(list.length * at)] : 0);

type Without = '' | 'hunter' | 'animals';
/** shot(what): draws the picture without the hunter, without animals or whole */
export const probe = (renderer: THREE.WebGLRenderer, shot: (without: Without) => void, every = 5): Brightness => {
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const read = (without: Without) => {
    shot(without);
    const all = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, all);
    return all;
  };
  const whole = read('');
  const light: number[] = [];
  for (let y = 0; y < h; y += every) for (let x = 0; x < w; x += every) { const i = (y * w + x) * 4; light.push(lab(whole[i], whole[i + 1], whole[i + 2])[0]); }
  const against = (without: Without): [number, number] => {
    const bare = read(without);
    const far: number[] = [];
    let points = 0;
    // a hunter is small: every second point
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      points++;
      const i = (y * w + x) * 4;
      if (Math.abs(whole[i] - bare[i]) + Math.abs(whole[i + 1] - bare[i + 1]) + Math.abs(whole[i + 2] - bare[i + 2]) < 12) continue;
      const a = lab(whole[i], whole[i + 1], whole[i + 2]), b = lab(bare[i], bare[i + 1], bare[i + 2]);
      far.push(Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2));
    }
    return [middleOf(far), far.length / points];
  };
  const middle = middleOf(light), dark = middleOf(light, 0.25);
  const [hunter, c0] = against('hunter');
  const [animals, c1] = against('animals');
  shot('');
  return { middle, dark, hunter, animals, covers: [c0, c1] };
};

/** Is the land drawn as it should be? black: what part of it is black; edges: how much more its colour jumps where two tiles meet than inside of them (about 1: one can't see the tiles) */
export const landProbe = (renderer: THREE.WebGLRenderer, shot: () => void, toView: (x: number, y: number) => { x: number; y: number }, x0: number, y0: number, tile: number, width: number, height: number): { black: number; edges: number; points: number } => {
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  shot();
  const all = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, all);
  const point = (x: number, y: number) => {
    const v = toView(x, y);
    const px = Math.floor((v.x / width) * w), py = h - 1 - Math.floor((v.y / height) * h);
    if (px < 0 || py < 0 || px >= w || py >= h) return null;
    const i = (py * w + px) * 4;
    return lab(all[i], all[i + 1], all[i + 2]);
  };
  const jump = (ax: number, ay: number, bx: number, by: number) => {
    const a = point(ax, ay), b = point(bx, by);
    return a && b ? Math.min(40, Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) : -1;
  };
  let edge = 0, inside = 0, n = 0, black = 0;
  const e = tile * 0.07;
  const X = Math.floor(x0 / tile) * tile, Y = Math.floor(y0 / tile) * tile;
  for (let j = -9; j <= 9; j++) for (let i = -6; i <= 6; i++) for (let k = 1; k < 6; k++) {
    const x = X + i * tile, y = Y + j * tile, d = (k / 6) * tile;
    for (const [a, b] of [[jump(x - e, y + d, x + e, y + d), jump(x + tile / 2 - e, y + d, x + tile / 2 + e, y + d)], [jump(x + d, y - e, x + d, y + e), jump(x + d, y + tile / 2 - e, x + d, y + tile / 2 + e)]]) {
      if (a < 0 || b < 0) continue;
      (edge += a), (inside += b), n++;
    }
    const q = point(x + d, y + d);
    if (q && q[0] < 4) black++;
  }
  return { black: black / Math.max(1, n / 2), edges: edge / Math.max(0.5, inside), points: n };
};
