import { fontNames } from '../../weapp/src/context';

// Text on the canvas of a mini game (as shells/windows/src/text.cpp does with DirectWrite): a paragraph is broken
// into lines that fit a width, with the parts (spans) of a Text in their own looks; what doesn't fit into
// numberOfLines ends with an ellipsis.

export interface Span {
  text: string;
  color: string;
  size: number;
  weight: string;
  decoration: string;
  background: string;
  /** spanPress has it; -1: none */
  id: number;
  style: string;
  family: string;
}

export interface TextSpec {
  text: string;
  /** see toSpans in src/components.ts; null: text only */
  spans: Span[] | null;
  family: string;
  size: number;
  lineHeight: number;
  letterSpacing: number;
  weight: number;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** left center right */
  align: 0 | 1 | 2;
  /** 0: any number */
  lines: number;
  wrap: boolean;
}

export interface Run {
  text: string;
  x: number;
  width: number;
  font: string;
  size: number;
  color: string;
  background: string;
  underline: boolean;
  strike: boolean;
  id: number;
}
export interface Line {
  runs: Run[];
  y: number;
  width: number;
  height: number;
  /** from the top of the line */
  baseline: number;
}
export interface Layout {
  lines: Line[];
  width: number;
  height: number;
  /** the text didn't fit into its lines */
  cut: boolean;
}

// "text US color US size US weight US decoration US background US id US style US family RS ..."
export const parseSpans = (text: unknown): Span[] =>
  String(text ?? '')
    .split('\u001e')
    .filter((s) => s !== '')
    .map((part) => {
      const [t, color, size, weight, decoration, background, id, style, family] = part.split('\u001f');
      return { text: t || '', color: color || '', size: Number(size) || 0, weight: weight || '', decoration: decoration || '', background: background || '', id: id === undefined || id === '' ? -1 : Number(id), style: style || '', family: family || '' };
    });

export const plainText = (spec: TextSpec) => (spec.spans ? spec.spans.map((s) => s.text).join('') : spec.text);

/** what the fonts that the app has loaded are called on this canvas (wx.loadFont gives another name) */
export const families = fontNames;
const familyOf = (family: string) => {
  if (!family) return 'sans-serif';
  const own = families.get(family);
  return own ? `"${own}"` : /^[\w-]+$/.test(family) ? family : `"${family}"`;
};
export const fontOf = (size: number, weight: number | string, italic: boolean, family: string) => `${italic ? 'italic ' : ''}${weight || 400} ${size}px ${familyOf(family)}`;

let ruler: any = null;
let rulerFont = '';
const widths = new Map<string, number>();
/** the canvas that measures (set by the runtime: an offscreen canvas of the platform) */
export const setRuler = (ctx: any) => (ruler = ctx);
export const measure = (text: string, font: string, spacing = 0) => {
  if (!text) return 0;
  const key = font + '\u0000' + text;
  let w = widths.get(key);
  if (w === undefined) {
    if (rulerFont !== font) {
      ruler.font = font;
      rulerFont = font;
    }
    w = ruler.measureText(text).width as number;
    if (widths.size > 4000) widths.clear();
    widths.set(key, w);
  }
  return w + spacing * [...text].length;
};
/** after fonts.load: the widths of the new font */
export const forgetWidths = () => {
  widths.clear();
  rulerFont = '';
};

// words with the spaces after them, each CJK character on its own, line breaks
const pieces = /\n|[⺀-鿿가-힯豈-﫿＀-￯][　-〿，．：；！？]?|[^\s⺀-鿿가-힯豈-﫿＀-￯]*[^\S\n]*/g;

type Piece = { text: string; span: number };

export const makeLayout = (spec: TextSpec, maxWidth: number): Layout => {
  const parts: Span[] = spec.spans
    ? spec.spans
    : [{ text: spec.text, color: '', size: 0, weight: '', decoration: '', background: '', id: -1, style: '', family: '' }];
  const sizeOf = (s: Span) => s.size || spec.size;
  const fonts = parts.map((s) => fontOf(sizeOf(s), s.weight || spec.weight, s.style ? s.style === 'italic' : spec.italic, s.family || spec.family));
  const spacing = spec.letterSpacing || 0;
  const width = spec.wrap ? maxWidth : Infinity;
  const lines: Line[] = [];
  let runs: Run[] = [];
  let x = 0;
  let cut = false;
  const lineHeightOf = (rs: Run[]) => {
    const size = rs.length ? Math.max(...rs.map((r) => r.size)) : spec.size;
    return { size, height: spec.lineHeight > 0 ? spec.lineHeight : Math.ceil(size * 1.32) };
  };
  const endLine = () => {
    // spaces at the end of a line take no room
    const last = runs[runs.length - 1];
    if (last && /\s$/.test(last.text)) {
      const trimmed = last.text.replace(/\s+$/, '');
      const w = measure(trimmed, last.font, spacing);
      x -= last.width - w;
      last.text = trimmed;
      last.width = w;
    }
    const { size, height } = lineHeightOf(runs);
    lines.push({ runs, y: 0, width: x, height, baseline: (height - size * 1.32) / 2 + size * 1.04 });
    runs = [];
    x = 0;
  };
  const add = (text: string, span: number) => {
    if (!text) return;
    const p = parts[span];
    const font = fonts[span];
    const w = measure(text, font, spacing);
    const last = runs[runs.length - 1];
    if (last && last.font === font && last.id === p.id && last.color === p.color && last.background === p.background) {
      last.text += text;
      last.width += w;
    } else {
      const decoration = p.decoration;
      runs.push({ text, x, width: w, font, size: sizeOf(p), color: p.color, background: p.background, underline: decoration ? decoration === 'underline' : spec.underline, strike: decoration ? decoration === 'line-through' : spec.strike, id: p.id });
    }
    x += w;
  };
  const all: Piece[] = [];
  parts.forEach((p, i) => {
    for (const t of p.text.match(pieces) || []) if (t) all.push({ text: t, span: i });
  });
  for (const piece of all) {
    if (piece.text === '\n') {
      endLine();
      continue;
    }
    const font = fonts[piece.span];
    const w = measure(piece.text.replace(/\s+$/, ''), font, spacing);
    if (x > 0 && x + w > width + 0.01) endLine();
    if (w <= width + 0.01 || !isFinite(width)) {
      add(x === 0 ? piece.text.replace(/^[^\S\n]+(?=\S)/, (s) => (lines.length ? '' : s)) : piece.text, piece.span);
      continue;
    }
    // longer than a line: by characters
    for (const c of [...piece.text]) {
      const cw = measure(c, font, spacing);
      if (x > 0 && x + cw > width + 0.01) endLine();
      add(c, piece.span);
    }
  }
  if (runs.length || !lines.length) endLine();
  // a newline at the end is an empty line after it
  // numberOfLines: the rest goes, the last line ends with an ellipsis
  if (spec.lines > 0 && lines.length > spec.lines) {
    cut = true;
    lines.length = spec.lines;
    const line = lines[lines.length - 1];
    const lastRun = line.runs[line.runs.length - 1];
    if (lastRun) {
      const dots = measure('…', lastRun.font, spacing);
      while (line.runs.length) {
        const r = line.runs[line.runs.length - 1];
        if (r.x + r.width + dots <= width + 0.01 || !r.text) break;
        const chars = [...r.text];
        chars.pop();
        r.text = chars.join('');
        r.width = measure(r.text, r.font, spacing);
        if (!r.text && line.runs.length > 1) line.runs.pop();
      }
      const r = line.runs[line.runs.length - 1];
      r.text = r.text.replace(/\s+$/, '') + '…';
      r.width = measure(r.text, r.font, spacing);
      line.width = r.x + r.width;
    }
  }
  let y = 0;
  let widest = 0;
  for (const line of lines) {
    line.y = y;
    y += line.height;
    widest = Math.max(widest, line.width);
  }
  return { lines, width: widest, height: y, cut };
};

/** draws a layout with its top left at x, y in a box of this width (textAlign) */
export const drawLayout = (ctx: any, layout: Layout, x: number, y: number, boxWidth: number, align: number, color: string, spacing = 0, fill?: any) => {
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  for (const line of layout.lines) {
    const left = x + (align === 1 ? (boxWidth - line.width) / 2 : align === 2 ? boxWidth - line.width : 0);
    for (const r of line.runs) {
      if (!r.text) continue;
      const base = y + line.y + line.baseline;
      if (r.background) {
        ctx.fillStyle = r.background;
        ctx.fillRect(left + r.x, y + line.y, r.width, line.height);
      }
      ctx.font = r.font;
      ctx.fillStyle = fill || r.color || color;
      if (spacing) {
        let cx = left + r.x;
        for (const c of [...r.text]) {
          ctx.fillText(c, cx, base);
          cx += measure(c, r.font, spacing);
        }
      } else ctx.fillText(r.text, left + r.x, base);
      if (r.underline || r.strike) {
        const t = Math.max(1, r.size / 14);
        ctx.fillRect(left + r.x, r.underline ? base + t * 1.5 : base - r.size * 0.3, r.width, t);
      }
    }
  }
};

/** the id of the span at a point of a layout (-1: none) */
export const spanAt = (layout: Layout, x: number, y: number, boxWidth: number, align: number): number => {
  for (const line of layout.lines) {
    if (y < line.y || y >= line.y + line.height) continue;
    const left = align === 1 ? (boxWidth - line.width) / 2 : align === 2 ? boxWidth - line.width : 0;
    for (const r of line.runs) if (x >= left + r.x && x < left + r.x + r.width) return r.id;
  }
  return -1;
};

export const parseWeight = (w: unknown) => {
  const s = String(w ?? '');
  if (s === 'bold') return 700;
  if (s === 'normal' || !s) return 400;
  return Number(s) || 400;
};
