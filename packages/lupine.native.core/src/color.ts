// CSS colors -> [0xrrggbb, alpha 0..1]

const names: { [name: string]: number } = {
  transparent: 0, black: 0, white: 0xffffff, red: 0xff0000, green: 0x008000, blue: 0x0000ff, gray: 0x808080, grey: 0x808080,
  orange: 0xffa500, yellow: 0xffff00, purple: 0x800080, pink: 0xffc0cb, brown: 0xa52a2a, cyan: 0x00ffff, magenta: 0xff00ff,
  lime: 0x00ff00, navy: 0x000080, teal: 0x008080, silver: 0xc0c0c0, gold: 0xffd700, darkgray: 0xa9a9a9, lightgray: 0xd3d3d3,
};

const cache = new Map<string, [number, number]>();

const parse = (text: string): [number, number] => {
  const s = text.trim().toLowerCase();
  if (s in names) return [names[s], s === 'transparent' ? 0 : 1];
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    return [parseInt(h.slice(0, 6), 16) || 0, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
  }
  const m = /^(rgb|hsl)a?\(([^)]*)\)/.exec(s);
  if (!m) return [0, 1];
  const parts = m[2].split(/[\s,/]+/).filter(Boolean);
  const n = (i: number) => parseFloat(parts[i]) || 0;
  const alpha = parts.length > 3 ? (parts[3].endsWith('%') ? n(3) / 100 : n(3)) : 1;
  if (m[1] === 'rgb') return [(Math.round(n(0)) << 16) | (Math.round(n(1)) << 8) | Math.round(n(2)), alpha];
  const [h, sat, l] = [n(0) / 60, n(1) / 100, n(2) / 100];
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const base = l - c / 2;
  const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  const byte = (v: number) => Math.round((v + base) * 255);
  return [(byte(r) << 16) | (byte(g) << 8) | byte(b), alpha];
};

export const parseColor = (text: string): [number, number] => {
  let c = cache.get(text);
  if (!c) {
    c = parse(text);
    if (cache.size > 500) cache.clear();
    cache.set(text, c);
  }
  return c;
};
