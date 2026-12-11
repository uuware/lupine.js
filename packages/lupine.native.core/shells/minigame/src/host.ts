// The host of a mini game: it shows the views of tree.ts on the one canvas of the game and gives them the fingers
// and the keyboard. The work of shells/windows/src (host.cpp, paint.cpp, input.cpp) in JavaScript, with the 2d
// context of the canvas instead of Direct2D.
import { forgetWidths, drawLayout, makeLayout, parseSpans, parseWeight, plainText, spanAt as spanOfLayout, type Layout } from './text';
import {
  Animated, apply, flat, invert, isControl, isInput, makeView, matrixOf, maxX, maxY, multiply, now, parseGradient, parseShadow, rounded, toWindow, translate, visible,
  type Matrix, type Stop, type View,
} from './view';
import { complete, RecordedPath } from '../../weapp/src/context';
import { download, mp } from '../../weapp/src/wx';
import { ROOT, type Host } from './tree';
import type { Frame, Insets } from './yoga';

export interface Platform {
  /** the canvas on the screen and its 2d context */
  ctx: any;
  /** device pixels per CSS pixel */
  scale: number;
  /** a canvas that isn't shown */
  offscreen(width: number, height: number): any;
  /** an image of the platform for a path or an address */
  loadImage(src: string, done: (image: any) => void, fail: (error: string) => void): void;
  /** a selectable text, pressed long */
  copy(text: string): void;
  frame(fn: () => void): void;
  /** a player of the platform over the canvas (wx.createVideo) */
  video(o: { x: number; y: number; width: number; height: number; src: string; loop: boolean; muted: boolean; controls: boolean; fit: string; autoplay: boolean }): any;
  keyboard: {
    show(o: { value: string; maxLength: number; multiple: boolean; confirm: string }): void;
    update(value: string): void;
    hide(): void;
  };
}

type Emit = (node: number, name: string, payload?: unknown) => void;

const corners = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'];
const ACCENT = '#0a7aff';

interface Pointer {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  samples: { x: number; y: number; time: number }[];
  chain: number[];
  touching: number[];
  press: number;
  span: number;
  slider: number;
  scroll: number;
  scrollX: number;
  scrollY: number;
  moved: boolean;
}

export const makeHost = (platform: Platform, emit: Emit, assetPath: (src: string) => string = (s) => s) => {
  const views = new Map<number, View>();
  const root = makeView(ROOT, 'view');
  root.background = '#ffffff';
  views.set(ROOT, root);
  let width = 0;
  let height = 0;
  let dark = false;
  let dirty = true;
  let ticking = false;
  let frameWanted: (() => void) | null = null;
  let pointers: Pointer[] = [];
  let flings: { node: number; vx: number; vy: number; time: number }[] = [];
  let spinning = false;
  let editing = 0;
  let holdTimer: any = 0;
  let afterPaint: (() => void)[] = [];
  const stats = { paints: 0, ms: 0, longest: 0 };

  const find = (id: number) => views.get(id);
  const view = (id: number) => {
    const v = views.get(id);
    if (!v) throw new Error(`no view ${id}`);
    return v;
  };
  const on = (v: View, event: string) => v.events.has(event);
  const send = (v: View, event: string, payload?: unknown) => on(v, event) && emit(v.id, event, payload);

  // ---- drawing, once per frame of the screen

  const redraw = () => {
    dirty = true;
    startTicking();
  };
  const startTicking = () => {
    if (ticking) return;
    ticking = true;
    platform.frame(tick);
  };

  const tick = () => {
    ticking = false;
    const time = now();
    let moving = false;
    const rolled: View[] = [];
    views.forEach((v) => {
      let changed = v.opacity.step(time);
      changed = v.tx.step(time) || changed;
      changed = v.ty.step(time) || changed;
      changed = v.scale.step(time) || changed;
      changed = v.scaleX.step(time) || changed;
      changed = v.scaleY.step(time) || changed;
      let scrolled = v.scrollX.step(time);
      scrolled = v.scrollY.step(time) || scrolled;
      if (scrolled) rolled.push(v);
      moving = moving || changed || scrolled;
    });
    flings = flings.filter((f) => {
      const v = find(f.node);
      const t = (time - f.time) / 1000;
      const keep = Math.exp(-t * 2.5);
      if (v) scrollTo(v, v.scrollX.now + f.vx * t, v.scrollY.now + f.vy * t, 0);
      f.vx *= keep;
      f.vy *= keep;
      f.time = time;
      moving = true;
      return !(!v || Math.hypot(f.vx, f.vy) < 15 || (f.vy && (v.scrollY.now <= 0 || v.scrollY.now >= maxY(v))) || (f.vx && (v.scrollX.now <= 0 || v.scrollX.now >= maxX(v))));
    });
    for (const v of rolled) {
      if (!views.has(v.id)) continue;
      scrolled(v);
      if (v.snap > 0 && v.scrollX.ms <= 0 && v.scrollY.ms <= 0) rest(v);
    }
    if (moving) dirty = true;
    const frame = frameWanted;
    frameWanted = null;
    if (frame) frame();
    if (dirty || spinning) paintScene();
    if (moving || spinning || frameWanted) startTicking();
  };

  const paintScene = () => {
    const begin = now();
    dirty = false;
    spinning = false;
    const ctx = platform.ctx;
    const s = platform.scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width * s, height * s);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    paintView(ctx, root, 1);
    const took = now() - begin;
    stats.paints++;
    stats.ms += took;
    stats.longest = Math.max(stats.longest, took);
    if (players.size) placePlayers();
    const list = afterPaint;
    afterPaint = [];
    for (const fn of list) fn();
  };

  // a path of the box with its corners: canvases of mini games don't all have roundRect
  const boxPath = (ctx: any, x: number, y: number, w: number, h: number, r: number[]) => {
    ctx.beginPath();
    if (!r.some((c) => c > 0)) return ctx.rect(x, y, w, h);
    const k = Math.min(1, w / Math.max(1e-6, r[0] + r[1]), w / Math.max(1e-6, r[3] + r[2]), h / Math.max(1e-6, r[0] + r[3]), h / Math.max(1e-6, r[1] + r[2]));
    const [a, b, c, d] = r.map((n) => Math.max(0, n * k));
    ctx.moveTo(x + a, y);
    ctx.lineTo(x + w - b, y);
    if (b) ctx.arcTo(x + w, y, x + w, y + b, b);
    ctx.lineTo(x + w, y + h - c);
    if (c) ctx.arcTo(x + w, y + h, x + w - c, y + h, c);
    ctx.lineTo(x + d, y + h);
    if (d) ctx.arcTo(x, y + h, x, y + h - d, d);
    ctx.lineTo(x, y + a);
    if (a) ctx.arcTo(x, y, x + a, y, a);
    ctx.closePath();
  };
  const radii = (v: View, inset = 0) => v.corners.map((c) => Math.max(0, (c >= 0 ? c : v.radius) - inset));
  const shape = (ctx: any, v: View, inset = 0) => boxPath(ctx, inset, inset, v.frame.width - inset * 2, v.frame.height - inset * 2, radii(v, inset));
  const roundBox = (ctx: any, x: number, y: number, w: number, h: number, r: number, color: string) => {
    boxPath(ctx, x, y, w, h, [r, r, r, r]);
    ctx.fillStyle = color;
    ctx.fill();
  };
  // as in CSS: the corners of the box get the first and the last color
  const linear = (ctx: any, angle: number, x0: number, y0: number, w: number, h: number, stops: Stop[]) => {
    const a = (angle * Math.PI) / 180;
    const length = (Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))) / 2;
    const x = Math.sin(a) * length;
    const y = -Math.cos(a) * length;
    const g = ctx.createLinearGradient(x0 + w / 2 - x, y0 + h / 2 - y, x0 + w / 2 + x, y0 + h / 2 + y);
    for (const s of stops) g.addColorStop(Math.min(1, Math.max(0, s.at)), s.color);
    return g;
  };

  const layoutOf = (v: View, w: number): Layout => {
    if (!v.layout || Math.abs(w - v.layoutWidth) > 0.01) {
      v.layout = makeLayout(v.spec, w);
      v.layoutWidth = w;
    }
    return v.layout;
  };
  const textColor = (v: View) => v.color || (dark ? '#ffffff' : '#000000');

  const paintView = (ctx: any, v: View, alpha: number) => {
    if (v.hidden || v.opacity.now < 0.004) return;
    const w = v.frame.width;
    const h = v.frame.height;
    const placed = matrixOf(v);
    if (flat(placed)) return;
    const a = alpha * v.opacity.now * (v.pressed && v.feedback ? 0.6 : 1);
    ctx.save();
    ctx.transform(placed[0], placed[1], placed[2], placed[3], placed[4], placed[5]);
    ctx.globalAlpha = a;
    const clips = v.clip || v.type === 'scroll';
    const own = isControl(v) || isInput(v);
    if (v.shadow && visible(v.shadow.color)) {
      ctx.save();
      const s = platform.scale;
      ctx.shadowColor = v.shadow.color;
      ctx.shadowBlur = v.shadow.blur * s;
      ctx.shadowOffsetX = v.shadow.x * s;
      ctx.shadowOffsetY = v.shadow.y * s;
      shape(ctx, v);
      ctx.fillStyle = visible(v.background) ? v.background : '#ffffff';
      ctx.fill();
      ctx.restore();
    }
    if (visible(v.background) && !own) {
      shape(ctx, v);
      ctx.fillStyle = v.background;
      ctx.fill();
    }
    if (v.gradient.length) {
      shape(ctx, v);
      ctx.fillStyle = linear(ctx, v.gradientAngle, 0, 0, w, h, v.gradient);
      ctx.fill();
    }
    if (clips) {
      shape(ctx, v);
      ctx.clip();
    }
    paintContent(ctx, v);
    if (v.type === 'scroll') {
      ctx.save();
      ctx.translate(-v.scrollX.now, -v.scrollY.now);
    }
    for (const c of v.children) {
      // what a scroll view has out of sight isn't drawn
      if (v.type === 'scroll' && !c.rotate && c.scale.now === 1) {
        const x = c.frame.x + c.tx.now - v.scrollX.now;
        const y = c.frame.y + c.ty.now - v.scrollY.now;
        if (x > w || y > h || x + c.frame.width < 0 || y + c.frame.height < 0) continue;
      }
      paintView(ctx, c, a);
    }
    if (v.type === 'scroll') {
      ctx.restore();
      ctx.globalAlpha = a;
      if (v.indicator && !v.horizontal && maxY(v) > 0.5 && scrollingNow(v)) {
        const size = Math.max(24, (h * h) / v.content.height);
        const top = ((h - size) * v.scrollY.now) / maxY(v);
        roundBox(ctx, w - 5, top + 2, 3, size - 4, 1.5, 'rgba(128,128,128,0.4)');
      }
    }
    if (v.borderWidth > 0 && visible(v.border) && !own) {
      ctx.save();
      shape(ctx, v);
      if (!clips) ctx.clip();
      ctx.lineWidth = v.borderWidth * 2;
      ctx.strokeStyle = v.border;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };
  // the bar shows while it scrolls
  const scrollingNow = (v: View) => v.scrollY.ms > 0 || pointers.some((p) => p.scroll === v.id) || flings.some((f) => f.node === v.id);

  const paintContent = (ctx: any, v: View) => {
    const w = v.frame.width;
    const h = v.frame.height;
    const faint = v.disabled ? 0.4 : 1;
    const t = v.type;
    if (t === 'text') {
      const box = w - v.padding.left - v.padding.right;
      const layout = layoutOf(v, box);
      const fill = v.textGradient.length ? linear(ctx, v.textAngle, v.padding.left, v.padding.top, box, h - v.padding.top - v.padding.bottom, v.textGradient) : undefined;
      drawLayout(ctx, layout, v.padding.left, v.padding.top, box, v.spec.align, textColor(v), v.spec.letterSpacing, fill);
    } else if (isInput(v)) {
      paintInput(ctx, v);
    } else if (t === 'canvas' || t.includes('.')) {
      if (!v.surface) return;
      ctx.save();
      if (rounded(v)) {
        shape(ctx, v);
        ctx.clip();
      }
      ctx.drawImage(v.surface, 0, 0, w, h);
      ctx.restore();
    } else if (t === 'image') {
      const p = v.picture;
      if (!p || !p.width) return;
      let dw = w;
      let dh = h;
      if (v.mode === 'center') {
        dw = p.width;
        dh = p.height;
      } else if (v.mode !== 'stretch') {
        const k = v.mode === 'contain' ? Math.min(w / p.width, h / p.height) : Math.max(w / p.width, h / p.height);
        dw = p.width * k;
        dh = p.height * k;
      }
      ctx.save();
      shape(ctx, v);
      ctx.clip();
      ctx.drawImage(v.tint ? tinted(v) : p, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.restore();
    } else if (t === 'icon') {
      if (!v.path) return;
      const k = Math.min(w, h) / 24;
      ctx.save();
      ctx.scale(k, k);
      ctx.beginPath();
      pathOf(v.path).drawOn(ctx);
      if (v.filled) {
        ctx.fillStyle = textColor(v);
        ctx.fill();
      } else {
        ctx.strokeStyle = textColor(v);
        ctx.lineWidth = v.strokeWidth;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.stroke();
      }
      ctx.restore();
    } else if (t === 'spinner') {
      const lw = v.number ? 3.5 : 2;
      const start = ((now() / 800) % 1) * 2 * Math.PI;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.min(w, h) / 2 - lw, start, start + 1.5 * Math.PI);
      ctx.strokeStyle = v.color || ACCENT;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.stroke();
      spinning = true;
    } else if (t === 'button') {
      const r = v.radius > 0 ? v.radius : 4;
      roundBox(ctx, 0, 0, w, h, r, dark ? '#454545' : '#d1d1d1');
      roundBox(ctx, 1, 1, w - 2, h - 2, r - 1, visible(v.background) ? v.background : dark ? '#2d2d2d' : '#fbfbfb');
      const layout = layoutOf(v, 1e5);
      ctx.globalAlpha *= faint;
      drawLayout(ctx, layout, (w - layout.width) / 2, (h - layout.height) / 2, layout.width, 0, textColor(v));
    } else if (t === 'switch') {
      const on = v.number !== 0;
      const y = (h - 20) / 2;
      const x = w - 40;
      ctx.globalAlpha *= faint;
      if (on) roundBox(ctx, x, y, 40, 20, 10, ACCENT);
      else {
        boxPath(ctx, x + 0.5, y + 0.5, 39, 19, [9.5, 9.5, 9.5, 9.5]);
        ctx.strokeStyle = dark ? '#9a9a9a' : '#8a8a8a';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      roundBox(ctx, x + (on ? 24 : 4), y + 4, 12, 12, 6, on ? (dark ? '#000000' : '#ffffff') : dark ? '#cfcfcf' : '#5d5d5d');
    } else if (t === 'slider') {
      const y = h / 2;
      const at = 10 + (w - 20) * (v.max > v.min ? Math.min(1, Math.max(0, (v.number - v.min) / (v.max - v.min))) : 0);
      ctx.globalAlpha *= faint;
      roundBox(ctx, 10, y - 2, w - 20, 4, 2, dark ? '#9a9a9a' : '#8a8a8a');
      roundBox(ctx, 10, y - 2, at - 10, 4, 2, ACCENT);
      roundBox(ctx, at - 10, y - 10, 20, 20, 10, dark ? '#5a5a5a' : '#d1d1d1');
      roundBox(ctx, at - 9, y - 9, 18, 18, 9, dark ? '#454545' : '#ffffff');
      roundBox(ctx, at - 6, y - 6, 12, 12, 6, ACCENT);
    }
  };

  // the text of an input, in the view
  const inputBox = (v: View) => {
    const frame = v.bare ? 0 : 8;
    const x = v.padding.left + frame;
    const w = Math.max(0, v.frame.width - x - v.padding.right - frame);
    if (v.type === 'textarea') {
      const y = v.padding.top + (v.bare ? 0 : 6);
      return { x, y, width: w, height: Math.max(0, v.frame.height - y - v.padding.bottom - (v.bare ? 0 : 6)) };
    }
    const line = Math.ceil(v.spec.size * 1.45);
    const space = v.frame.height - v.padding.top - v.padding.bottom;
    const h = Math.min(line, Math.max(0, space));
    return { x, y: v.padding.top + (space - h) / 2, width: w, height: h };
  };

  const shown = (v: View) => (v.password ? '●'.repeat([...v.value].length) : v.value);
  const paintInput = (ctx: any, v: View) => {
    const w = v.frame.width;
    const h = v.frame.height;
    const active = editing === v.id;
    if (v.bare) {
      if (visible(v.background)) {
        shape(ctx, v);
        ctx.fillStyle = v.background;
        ctx.fill();
      }
    } else {
      const r = v.radius > 0 ? v.radius : 4;
      roundBox(ctx, 0, 0, w, h, r, visible(v.border) ? v.border : dark ? '#454545' : '#d1d1d1');
      roundBox(ctx, 1, 1, w - 2, h - 2, r - 1, visible(v.background) ? v.background : dark ? '#2d2d2d' : '#ffffff');
      ctx.fillStyle = active ? ACCENT : dark ? '#9a9a9a' : '#868686';
      ctx.fillRect(r / 2, h - (active ? 2 : 1), w - r, active ? 2 : 1);
    }
    const box = inputBox(v);
    const empty = !v.value;
    const spec = { ...v.spec, text: empty ? v.placeholder : shown(v), spans: null, wrap: v.type === 'textarea', lines: 0 };
    const layout = makeLayout(spec, box.width);
    const y = spec.wrap ? box.y : box.y + (box.height - layout.height) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y - 2, box.width, box.height + 4);
    ctx.clip();
    // a long line shows its end while it is typed
    const shift = !spec.wrap && active && layout.width > box.width ? box.width - layout.width - 2 : 0;
    drawLayout(ctx, layout, box.x + shift, y, box.width, v.spec.align, !empty ? textColor(v) : v.placeholderColor || (dark ? '#9a9a9a' : '#767676'));
    if (active) {
      // the caret at the end of the text
      const last = layout.lines[layout.lines.length - 1];
      const cx = empty ? box.x : box.x + shift + (v.spec.align === 1 ? (box.width + last.width) / 2 : v.spec.align === 2 ? box.width : last.width);
      ctx.fillStyle = ACCENT;
      ctx.fillRect(Math.min(cx, box.x + box.width - 1), y + last.y + 2, 1.5, last.height - 4);
    }
    ctx.restore();
  };

  // ---- pictures

  // what to draw (a path of wx made from svg text may draw nothing: context.ts)
  const paths = new Map<string, RecordedPath>();
  const pathOf = (d: string) => {
    let p = paths.get(d);
    if (p === undefined) paths.set(d, (p = new RecordedPath(d)));
    return p;
  };
  // an image in the color of tintColor (its alpha stays)
  const tintedCache = new WeakMap<any, { color: string; canvas: any }>();
  const tinted = (v: View) => {
    const p = v.picture;
    const old = tintedCache.get(p);
    if (old && old.color === v.tint) return old.canvas;
    const canvas = platform.offscreen(p.width, p.height);
    const c = canvas.getContext('2d');
    c.drawImage(p, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = v.tint;
    c.fillRect(0, 0, p.width, p.height);
    tintedCache.set(p, { color: v.tint, canvas });
    return canvas;
  };

  /** src of a picture or video: with headers, downloaded with them first (a temporary file) */
  const fetched = (v: View, src: string) => {
    const o = v as any;
    o.from = src;
    const use = (path: string) => (v.type === 'video' ? videoProp(v, 'src', path) : setSource(v, path));
    if (!o.hd || !/^https?:/i.test(src)) return use(src);
    const asked = (o.fetching = src + '\n' + o.hd);
    download(src, o.hd).then(
      (file) => o.fetching === asked && use(file),
      (e) => {
        if (o.fetching !== asked || !find(v.id)) return;
        use('');
        send(v, 'error', e.message);
      }
    );
  };
  const setSource = (v: View, src: string) => {
    v.src = src;
    if (!src) {
      v.picture = null;
      return redraw();
    }
    platform.loadImage(
      src,
      (image) => {
        const me = find(v.id);
        if (!me || me.src !== src) return;
        me.picture = image;
        redraw();
        send(me, 'load', { width: image.width, height: image.height });
      },
      (error) => {
        const me = find(v.id);
        if (me && me.src === src) send(me, 'error', error);
      }
    );
  };

  // ---- props

  const setLook = (v: View, name: string, value: any): boolean => {
    const animate = v.parent ? v.transition : 0;
    const num = (fallback: number) => (value === null || value === undefined || value === '' ? fallback : Number(value));
    if (name === 'backgroundColor') {
      v.background = value ? String(value) : '';
      if (v.id === ROOT && !visible(v.background)) v.background = dark ? '#000000' : '#ffffff';
    } else if (name === 'backgroundImage') {
      const g = parseGradient(String(value || ''));
      v.gradient = g.stops;
      v.gradientAngle = g.angle;
    } else if (name === 'boxShadow') v.shadow = parseShadow(String(value || ''));
    else if (name === 'borderColor') v.border = value ? String(value) : '';
    else if (name === 'borderWidth') v.borderWidth = num(0);
    else if (name === 'borderRadius') v.radius = num(0);
    else if (corners.includes(name)) v.corners[corners.indexOf(name)] = num(-1);
    else if (name === 'overflow') v.clip = value === 'hidden';
    else if (name === 'opacity') v.opacity.go(num(1), animate);
    else if (name === 'scale') v.scale.go(num(1), animate);
    else if (name === 'scaleX') v.scaleX.go(num(1), animate);
    else if (name === 'scaleY') v.scaleY.go(num(1), animate);
    else if (name === 'rotate') v.rotate = num(0);
    else if (name === 'rotateX') v.rotateX = num(0);
    else if (name === 'rotateY') v.rotateY = num(0);
    else if (name === 'transition') v.transition = num(0);
    else if (name === 'hidden') v.hidden = !!value;
    else return false;
    return true;
  };

  const setTextProp = (v: View, name: string, value: any): boolean => {
    const s = v.spec;
    if (name === 'text' || name === 'title') {
      s.text = value === null || value === undefined ? '' : String(value);
      s.spans = null;
    } else if (name === 'spans') s.spans = parseSpans(value);
    else if (name === 'fontSize') s.size = Number(value) || 14;
    else if (name === 'fontWeight') s.weight = parseWeight(value);
    else if (name === 'fontStyle') s.italic = value === 'italic';
    else if (name === 'fontFamily') s.family = value ? String(value) : '';
    else if (name === 'lineHeight') s.lineHeight = Number(value) || 0;
    else if (name === 'letterSpacing') s.letterSpacing = Number(value) || 0;
    else if (name === 'textDecorationLine') {
      s.underline = value === 'underline';
      s.strike = value === 'line-through';
    } else if (name === 'textAlign') s.align = value === 'center' ? 1 : value === 'right' ? 2 : 0;
    else if (name === 'numberOfLines') s.lines = Number(value) || 0;
    else if (name === 'color') v.color = value ? String(value) : '';
    else if (name === 'textGradient') {
      const g = parseGradient(String(value || ''));
      v.textGradient = g.stops;
      v.textAngle = g.angle;
    } else return false;
    v.layout = null;
    contentSizeLater(v);
    return true;
  };

  const writeInput = (v: View, text: string) => {
    if (text === v.value) return;
    v.value = text;
    if (editing === v.id) platform.keyboard.update(text);
    contentSizeLater(v);
  };

  const setProp = (id: number, name: string, value: any) => {
    const v = view(id);
    if (name === 'testID') v.testID = value === null || value === undefined ? undefined : String(value);
    else if (name === 'value') {
      if (isInput(v)) writeInput(v, value === null || value === undefined ? '' : String(value));
      else v.number = v.type === 'switch' ? (value ? 1 : 0) : Number(value) || 0;
    } else if (name === 'min') v.min = Number(value) || 0;
    else if (name === 'max') v.max = value === null || value === undefined ? 1 : Number(value);
    else if (name === 'step') v.step = Number(value) || 0;
    else if (name === 'path') v.path = value ? String(value) : '';
    else if (name === 'fill') v.filled = !!value;
    else if (name === 'strokeWidth') v.strokeWidth = value === null || value === undefined ? 2 : Number(value);
    else if (name === 'headers') {
      (v as any).hd = value ? String(value) : '';
      if ((v as any).from) fetched(v, (v as any).from);
    } else if (name === 'src') fetched(v, value ? String(value) : '');
    else if (v.type === 'video' && (name === 'paused' || name === 'muted' || name === 'loop' || name === 'controls' || name === 'resizeMode')) videoProp(v, name, value);
    else if (name === 'resizeMode') v.mode = value ? String(value) : 'cover';
    else if (name === 'tintColor') v.tint = value ? String(value) : '';
    else if (name === 'selectable') (v as any).selectable = !!value;
    else if (name === 'size') v.number = value === 'large' ? 1 : 0;
    else if (name === 'bare') v.bare = !!value;
    else if (name === 'keyboardType') v.numeric = value === 'number' || value === 'decimal';
    else if (name === 'placeholder') v.placeholder = value ? String(value) : '';
    else if (name === 'placeholderColor') v.placeholderColor = value ? String(value) : '';
    else if (name === 'secureTextEntry') v.password = !!value;
    else if (name === 'maxLength') v.maxLength = Number(value) || 0;
    else if (name === 'editable') v.editable = value === null || value === undefined || !!value;
    else if (name === 'returnKey') v.returnKey = value ? String(value) : 'done';
    else if (name === 'autoFocus') {
      if (value) setTimeout(() => find(id) && focusInput(view(id)), 0);
    } else if (name === 'horizontal') v.horizontal = !!value;
    else if (name === 'paging') v.paging = !!value;
    else if (name === 'page') showPage(v, Number(value) || 0);
    else if (name === 'scrollEnabled') v.locked = !(value === null || value === undefined || value);
    else if (name === 'showsIndicator') v.indicator = !!value;
    else if (name === 'feedback') v.feedback = !!value;
    else if (name === 'catchTouches') v.catchTouches = !!value;
    else if (name === 'grabTouches') v.grab = value === true ? 1 : value === 'x' || value === 'y' ? value : 0;
    else if (name === 'pointerEvents') {
      v.through = value === 'none';
      v.boxNone = value === 'box-none';
    } else if (name === 'snapInterval') v.snap = Number(value) || 0;
    else if (name === 'disabled') v.disabled = !!value;
    else if (name === 'antialias') (v as any).antialias = value !== false;
    else if (name === 'alpha') (v as any).alpha = !!value;
    else if (name === 'appearance') {
      dark = value === 'dark';
      if (!visible(root.background) || root.background === '#ffffff' || root.background === '#000000') root.background = dark ? '#000000' : '#ffffff';
    } else if (name === 'exit') {
      try {
        (globalThis as any).wx?.exitMiniProgram?.();
      } catch {}
    } else if (!setLook(v, name, value) && !setTextProp(v, name, value)) return;
    if (v.opacity.ms > 0 || v.scale.ms > 0 || v.scaleX.ms > 0 || v.scaleY.ms > 0) startTicking();
    redraw();
  };

  // ---- the size of what an input holds (onContentSize)

  const contentSizeLater = (v: View) => {
    if (!isInput(v) || !on(v, 'contentSize')) return;
    setTimeout(() => {
      const me = find(v.id);
      if (!me || me.frame.width <= 0) return;
      const box = inputBox(me);
      const wrap = me.type === 'textarea';
      let text = me.value || 'X';
      if (text.endsWith('\n')) text += 'X';
      const layout = makeLayout({ ...me.spec, text, spans: null, wrap, lines: 0 }, wrap ? Math.max(1, box.width) : 1e5);
      const across = me.padding.left + me.padding.right + (me.bare ? 0 : 16);
      const down = me.padding.top + me.padding.bottom + (me.bare ? (wrap ? 0 : 2) : 12);
      const s = platform.scale;
      const w = Math.max(me.frame.width, Math.ceil((layout.width + across) * s) / s);
      const h = Math.ceil((layout.height + down) * s) / s;
      if (Math.abs(w - me.contentWidth) < 0.01 && Math.abs(h - me.contentHeight) < 0.01) return;
      me.contentWidth = w;
      me.contentHeight = h;
      emit(me.id, 'contentSize', { width: w, height: h });
    }, 0);
  };

  // ---- scrolling

  const scrolled = (v: View) => send(v, 'scroll', { x: v.scrollX.now, y: v.scrollY.now, contentWidth: v.content.width, contentHeight: v.content.height, width: v.frame.width, height: v.frame.height });

  const scrollTo = (v: View, x: number, y: number, ms: number) => {
    x = Math.min(Math.max(x, 0), maxX(v));
    y = Math.min(Math.max(y, 0), maxY(v));
    if (v.scrollX.to === x && v.scrollY.to === y && v.scrollX.now === x && v.scrollY.now === y) return;
    v.scrollX.go(x, ms);
    v.scrollY.go(y, ms);
    if (ms > 0) return startTicking();
    redraw();
    scrolled(v);
  };

  // to the stop next to where it would end by itself; speed: px per second
  const snapTo = (v: View, speed: number) => {
    const s = v.horizontal ? v.scrollX : v.scrollY;
    const max = v.horizontal ? maxX(v) : maxY(v);
    const to = Math.min(Math.round(Math.min(Math.max(s.now + speed / 2.5, 0), max) / v.snap) * v.snap, max);
    s.go(to, speed === 0 ? 200 : Math.min(2500, Math.max(150, (3000 * Math.abs(to - s.now)) / Math.abs(speed))));
    startTicking();
  };
  const rest = (v: View) => {
    const at = v.horizontal ? v.scrollX.now : v.scrollY.now;
    const max = v.horizontal ? maxX(v) : maxY(v);
    const index = Math.round(at / v.snap);
    if (Math.abs(at - Math.min(index * v.snap, max)) > 0.5) snapTo(v, 0);
    else send(v, 'snap', index);
  };
  const showPage = (v: View, page: number) => {
    v.page = page;
    v.scrollX.go(page * v.frame.width, v.frame.width > 0 ? 250 : 0);
    startTicking();
  };
  const userPage = (v: View, page: number) => {
    const changed = page !== v.page;
    showPage(v, page);
    if (changed) send(v, 'page', page);
  };
  const pull = (v: View, distance: number) => {
    distance = Math.max(0, distance);
    if (distance === v.pulled) return;
    v.pulled = distance;
    emit(v.id, 'overscroll', distance);
  };

  // ---- fingers

  const hit = (v: View, x: number, y: number): View | null => {
    if (v.hidden || v.through || v.opacity.now < 0.01 || x < 0 || y < 0 || x >= v.frame.width || y >= v.frame.height) return null;
    const sx = v.type === 'scroll' ? v.scrollX.now : 0;
    const sy = v.type === 'scroll' ? v.scrollY.now : 0;
    for (let i = v.children.length - 1; i >= 0; i--) {
      const m = matrixOf(v.children[i]);
      if (flat(m)) continue;
      const [cx, cy] = apply(invert(m), x + sx, y + sy);
      const found = hit(v.children[i], cx, cy);
      if (found) return found;
    }
    return v.boxNone ? null : v;
  };
  const hitAt = (x: number, y: number) => hit(root, x, y);

  const setPressed = (id: number, pressed: boolean) => {
    const v = find(id);
    if (!v || v.pressed === pressed) return;
    v.pressed = pressed;
    if (v.feedback) redraw();
  };

  const fixed = (n: number) => n.toFixed(2);
  const sendTouch = (node: number, type: string, about: Pointer) => {
    const v = find(node);
    if (!v) return;
    const inverse = invert(toWindow(v));
    let list = '';
    let index = 0;
    let n = 0;
    for (const p of pointers.concat(pointers.includes(about) ? [] : [about])) {
      if (!p.touching.includes(node)) continue;
      if (p.id === about.id) index = n;
      const [x, y] = apply(inverse, p.x, p.y);
      list += `${n++ ? ';' : ''}${p.id},${fixed(x)},${fixed(y)},${fixed(p.x)},${fixed(p.y)}`;
    }
    if (n) emit(node, 'touch', `${type},${Math.round(now())},${index}|${list}`);
  };
  // something else has taken over: the first views of the chain lose the finger
  const cancelTouches = (p: Pointer, below: number) => {
    for (let i = 0; i < below && i < p.chain.length; i++) {
      const node = p.chain[i];
      if (!p.touching.includes(node)) continue;
      sendTouch(node, 'cancel', p);
      p.touching = p.touching.filter((t) => t !== node);
    }
  };

  const spanOf = (v: View, x: number, y: number) => {
    const [lx, ly] = apply(invert(toWindow(v)), x, y);
    const box = v.frame.width - v.padding.left - v.padding.right;
    return spanOfLayout(layoutOf(v, box), lx - v.padding.left, ly - v.padding.top, box, v.spec.align);
  };

  const pointerDown = (id: number, x: number, y: number) => {
    const top = hitAt(x, y);
    if (!top) return;
    flings = [];
    const p: Pointer = { id, x, y, startX: x, startY: y, samples: [{ x, y, time: now() }], chain: [], touching: [], press: 0, span: -1, slider: 0, scroll: 0, scrollX: 0, scrollY: 0, moved: false };
    let pressable = true;
    let input = 0;
    for (let v: View | null = top; v; v = v.parent) {
      p.chain.push(v.id);
      if (on(v, 'touch')) p.touching.push(v.id);
      if (isInput(v) && v.editable) input = v.id;
      if (v.type === 'slider' && !v.disabled) p.slider = v.id;
      if (pressable && !p.press && on(v, 'spanPress') && (p.span = spanOf(v, x, y)) >= 0) p.press = v.id;
      if (pressable && !p.press && (on(v, 'press') || on(v, 'longPress') || v.type === 'button' || v.type === 'switch')) p.press = v.id;
      if (v.catchTouches) pressable = false;
    }
    const pressed = find(p.press);
    if (pressed && pressed.disabled) p.press = 0;
    pointers.push(p);
    if (input) focusInput(view(input));
    else if (editing) closeEdit();
    // a text that can be selected: a long press copies it (the system tells that it has been copied)
    const copied = !p.press && !input && p.chain.map(view).find((v) => v && v.type === 'text' && (v as any).selectable);
    if (copied) {
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        const first = pointers[0];
        if (first && !first.moved && find(copied.id)) platform.copy(plainText(copied.spec));
      }, 500);
    }
    if (p.press) {
      if (p.span < 0) setPressed(p.press, true);
      if (p.span < 0 && on(view(p.press), 'longPress')) {
        clearTimeout(holdTimer);
        holdTimer = setTimeout(() => {
          const first = pointers[0];
          if (!first || !first.press) return;
          const node = first.press;
          first.press = 0;
          setPressed(node, false);
          emit(node, 'longPress');
        }, 500);
      }
    }
    if (p.slider) dragSlider(view(p.slider), p);
    for (const node of p.touching.slice()) sendTouch(node, 'start', p);
  };

  const pointerMove = (id: number, x: number, y: number) => {
    const p = pointers.find((q) => q.id === id);
    if (!p || (p.x === x && p.y === y)) return;
    p.x = x;
    p.y = y;
    p.samples.push({ x, y, time: now() });
    if (p.samples.length > 8) p.samples.shift();
    if (!p.moved && Math.hypot(x - p.startX, y - p.startY) > 8) {
      p.moved = true;
      clearTimeout(holdTimer);
      if (!p.slider) startScroll(p);
    }
    if (p.scroll) return dragScroll(p);
    const slider = find(p.slider);
    if (slider) return dragSlider(slider, p);
    for (const node of p.touching.slice()) sendTouch(node, 'move', p);
  };

  const pointerUp = (id: number, cancelled: boolean) => {
    const at = pointers.findIndex((q) => q.id === id);
    if (at < 0) return;
    clearTimeout(holdTimer);
    const p = pointers[at];
    pointers.splice(at, 1);
    for (const node of p.touching) sendTouch(node, cancelled ? 'cancel' : 'end', p);
    if (p.scroll) return endScroll(p);
    if (!p.press) return;
    setPressed(p.press, false);
    if (cancelled) return;
    // let go where it was pressed
    for (let v = hitAt(p.x, p.y); v; v = v.parent) {
      if (v.id !== p.press) continue;
      if (p.span < 0) activate(v);
      else if (spanOf(v, p.x, p.y) === p.span) emit(v.id, 'spanPress', p.span);
      return;
    }
  };

  // what happens if a view is pressed; a view without a reaction of its own leaves it to the one it is in
  const activate = (v: View): boolean => {
    if (v.disabled) return false;
    if (v.type === 'switch') {
      v.number = v.number ? 0 : 1;
      redraw();
      send(v, 'valueChange', !!v.number);
      return true;
    }
    for (let p: View | null = v; p; p = p.parent) {
      if (on(p, 'press')) {
        emit(p.id, 'press');
        return true;
      }
      if (p.catchTouches) break;
    }
    return v.type === 'button';
  };

  const startScroll = (p: Pointer) => {
    const sideways = Math.abs(p.x - p.startX) > Math.abs(p.y - p.startY);
    for (let i = 0; i < p.chain.length; i++) {
      const v = find(p.chain[i]);
      if (!v) continue;
      if (v.grab === 1 || v.grab === (sideways ? 'x' : 'y')) return;
      if (v.type !== 'scroll' || v.locked || v.horizontal !== sideways || ((sideways ? maxX(v) : maxY(v)) <= 0 && (sideways || !on(v, 'overscroll')))) continue;
      p.scroll = v.id;
      p.startX = p.x;
      p.startY = p.y;
      p.scrollX = v.scrollX.now;
      p.scrollY = v.scrollY.now;
      setPressed(p.press, false);
      p.press = 0;
      cancelTouches(p, i);
      return;
    }
  };
  const dragScroll = (p: Pointer) => {
    const v = find(p.scroll);
    if (!v) return;
    if (!v.horizontal && on(v, 'overscroll')) pull(v, (p.y - p.startY - p.scrollY) / 2);
    scrollTo(v, v.horizontal ? p.scrollX + p.startX - p.x : v.scrollX.now, v.horizontal ? v.scrollY.now : p.scrollY + p.startY - p.y, 0);
  };
  const endScroll = (p: Pointer) => {
    const v = find(p.scroll);
    if (!v) return;
    if (v.pulled > 0) pull(v, 0);
    const first = p.samples[0];
    const last = p.samples[p.samples.length - 1];
    const time = now() - last.time < 80 ? (last.time - first.time) / 1000 : 0;
    const vx = time > 0.005 && v.horizontal ? -(last.x - first.x) / time : 0;
    const vy = time > 0.005 && !v.horizontal ? -(last.y - first.y) / time : 0;
    if (v.paging && v.frame.width > 0) {
      const pages = Math.max(1, Math.round(v.content.width / v.frame.width));
      const at = v.scrollX.now / v.frame.width;
      const to = Math.abs(vx) > 200 ? (vx > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) : Math.round(at);
      return userPage(v, Math.min(Math.max(to, 0), pages - 1));
    }
    if (v.snap > 0) return snapTo(v, v.horizontal ? vx : vy);
    if (Math.hypot(vx, vy) < 50) return redraw();
    flings.push({ node: v.id, vx, vy, time: now() });
    startTicking();
  };

  const setSlider = (v: View, value: number) => {
    value = Math.min(Math.max(value, Math.min(v.min, v.max)), Math.max(v.min, v.max));
    if (v.step > 0) value = Math.min(v.max, v.min + Math.round((value - v.min) / v.step) * v.step);
    if (value === v.number) return;
    v.number = value;
    redraw();
    send(v, 'valueChange', value);
  };
  const dragSlider = (v: View, p: Pointer) => {
    const [x] = apply(invert(toWindow(v)), p.x, p.y);
    setSlider(v, v.min + (v.max - v.min) * Math.min(1, Math.max(0, (x - 10) / Math.max(1, v.frame.width - 20))));
  };

  // ---- the keyboard

  const focusInput = (v: View) => {
    if (!isInput(v) || !v.editable || v.disabled) return;
    if (editing === v.id) return;
    if (editing) closeEdit();
    editing = v.id;
    platform.keyboard.show({ value: v.value, maxLength: v.maxLength > 0 ? v.maxLength : 1000, multiple: v.type === 'textarea', confirm: v.returnKey || 'done' });
    send(v, 'focus');
    redraw();
  };
  const closeEdit = () => {
    const v = find(editing);
    editing = 0;
    platform.keyboard.hide();
    if (v) send(v, 'blur');
    redraw();
  };
  /** what the keyboard has (wx.onKeyboardInput) */
  const typed = (value: string) => {
    const v = find(editing);
    if (!v || value === v.value) return;
    v.value = value;
    v.layout = null;
    send(v, 'changeText', value);
    contentSizeLater(v);
    redraw();
  };
  const confirmed = (value: string) => {
    const v = find(editing);
    if (!v) return;
    if (value !== v.value) typed(value);
    if (v.type === 'input') send(v, 'submit', v.value);
  };
  /** the keyboard has gone (wx.onKeyboardComplete) */
  const keyboardGone = () => {
    const v = find(editing);
    editing = 0;
    if (v) send(v, 'blur');
    redraw();
  };

  // ---- Host

  const host: Host = {
    createView: (id, type) => {
      views.set(id, makeView(id, type));
    },
    destroyView: (id) => {
      if (editing === id) closeEdit();
      const player = players.get(id);
      if (player) {
        players.delete(id);
        try {
          player.destroy();
        } catch {}
      }
      views.delete(id);
      pointers.forEach((p) => {
        if (p.press === id) p.press = 0;
        if (p.scroll === id) p.scroll = 0;
        if (p.slider === id) p.slider = 0;
        p.touching = p.touching.filter((t) => t !== id);
      });
    },
    insertView: (parent, child, index) => {
      const p = view(parent);
      const c = view(child);
      if (c.parent) c.parent.children.splice(c.parent.children.indexOf(c), 1);
      c.parent = p;
      p.children.splice(index, 0, c);
      redraw();
    },
    detachView: (parent, child) => {
      const p = view(parent);
      const c = view(child);
      p.children.splice(p.children.indexOf(c), 1);
      c.parent = null;
      redraw();
    },
    setProp,
    setPadding: (id, padding: Insets) => {
      const v = view(id);
      v.padding = padding;
      v.layout = null;
      contentSizeLater(v);
      redraw();
    },
    listen: (id, event) => {
      const v = view(id);
      v.events.add(event);
      if (event === 'contentSize') contentSizeLater(v);
      if (event === 'context' && v.type === 'gl.view') setTimeout(() => openGl(id), 0);
    },
    setFrame: (id, f: Frame) => {
      const v = view(id);
      const resized = f.width !== v.frame.width || f.height !== v.frame.height;
      v.frame = f;
      if (v.paging) v.scrollX.set(v.page * f.width);
      if (resized && v.type === 'gl.view' && v.surface) clientSize(v);
      contentSizeLater(v);
      redraw();
    },
    setTranslate: (id, x, y) => {
      const v = view(id);
      const ms = v.translated ? v.transition : 0;
      v.translated = true;
      if (v.tx.to !== x) v.tx.go(x, ms);
      if (v.ty.to !== y) v.ty.go(y, ms);
      redraw();
    },
    setContentSize: (id, size) => {
      const v = view(id);
      v.content = size;
      if (!v.paging) scrollTo(v, v.scrollX.to, v.scrollY.to, 0);
      redraw();
    },
    measure: (id, maxWidth, maxHeight) => {
      const v = view(id);
      const s = platform.scale;
      const up = (n: number) => Math.ceil(n * s) / s;
      const full = isFinite(maxWidth) ? maxWidth : 200;
      if (v.type === 'text') {
        const layout = makeLayout(v.spec, isFinite(maxWidth) ? maxWidth : 1e5);
        return { width: layout.width > 0 ? up(layout.width) + 1 / s : 0, height: up(layout.height) };
      }
      if (v.type === 'button') {
        const layout = makeLayout(v.spec, 1e5);
        return { width: Math.max(72, up(layout.width) + 24), height: Math.max(32, up(layout.height) + 12) };
      }
      if (isInput(v)) {
        let text = v.value;
        if (!text || v.type === 'input') text = 'Xg';
        if (text.endsWith('\n')) text += 'X';
        const frame = v.bare ? 0 : 8;
        const layout = makeLayout({ ...v.spec, text, spans: null, wrap: v.type === 'textarea', lines: 0 }, v.type === 'input' ? 1e5 : Math.max(1, full - frame * 2));
        const h = up(layout.height) + (v.bare ? 2 : 12);
        return { width: full, height: v.type === 'input' ? h : Math.max(40, h) };
      }
      if (v.type === 'slider') return { width: full, height: 32 };
      if (v.type === 'spinner') return v.number ? { width: 36, height: 36 } : { width: 20, height: 20 };
      return { width: 40, height: 20 };
    },
    command: (id, name, value) => {
      const v = view(id);
      if (name === 'focus') setTimeout(() => find(id) && focusInput(view(id)), 0);
      else if (name === 'blur') {
        if (editing === id) closeEdit();
      } else if (name === 'scrollTo') {
        const [x, y, animated] = String(value ?? '0,0,1').split(',').map(Number);
        setTimeout(() => {
          const me = find(id);
          if (!me) return;
          scrollTo(me, x || 0, y || 0, animated === 0 ? 0 : 250);
          if (me.snap > 0 && animated === 0) rest(me);
        }, 0);
      } else if (playerOf(v)) {
        const player = playerOf(v);
        if (name === 'play') player.play();
        else if (name === 'pause') player.pause();
        else if (name === 'seek') player.seek(Number(value) || 0);
        else if (name === 'fullscreen') value ? player.requestFullScreen?.(0) : player.exitFullScreen?.();
      }
    },
  };

  /** a Canvas view: paints with the 2d context of a canvas of its own, which the scene shows */
  const paint = (id: number, w: number, h: number, fn: (ctx: any) => void) => {
    const v = find(id);
    if (!v || w <= 0 || h <= 0) return;
    const s = platform.scale;
    const pw = Math.max(1, Math.round(w * s));
    const ph = Math.max(1, Math.round(h * s));
    if (!v.surface || v.surface.width !== pw || v.surface.height !== ph) {
      v.surface = platform.offscreen(pw, ph);
      v.surface.context2d = complete(v.surface.getContext('2d'));
    }
    const ctx = v.surface.context2d;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    try {
      fn(ctx);
    } catch (e) {
      console.error('[lupine] paint', e);
    }
    redraw();
  };

  // as a <canvas> on the web knows its size in the page
  const clientSize = (v: View) => {
    const id = v.id;
    const side = (k: 'width' | 'height') => () => find(id)?.frame[k] ?? 0;
    try {
      Object.defineProperty(v.surface, 'clientWidth', { configurable: true, get: side('width') });
      Object.defineProperty(v.surface, 'clientHeight', { configurable: true, get: side('height') });
    } catch {}
  };
  // GL (gl.ts): WebGL on a canvas of its own, which the scene shows (the app sizes it)
  const openGl = (id: number) => {
    const v = find(id);
    if (!v) return;
    const canvas = platform.offscreen(Math.max(1, v.frame.width * platform.scale), Math.max(1, v.frame.height * platform.scale));
    const options = { antialias: (v as any).antialias !== false, alpha: !!(v as any).alpha, stencil: true, preserveDrawingBuffer: true };
    const gl = canvas.getContext('webgl2', options) || canvas.getContext('webgl', options);
    if (!gl) return send(v, 'error', 'WebGL is not available');
    v.surface = gl.canvas || canvas;
    clientSize(v);
    send(v, 'context', { gl, scale: platform.scale });
    redraw();
  };

  // ---- video: a player of the platform, over the canvas where the view is

  const fits: { [mode: string]: string } = { cover: 'cover', contain: 'contain', stretch: 'fill', center: 'contain' };
  const players = new Map<number, any>();
  const playerOf = (v: View) => players.get(v.id);
  const openVideo = (v: View) => {
    const old = playerOf(v);
    if (old) {
      try {
        old.destroy();
      } catch {}
      players.delete(v.id);
    }
    if (!v.src) return;
    const o = v as any;
    const r = placeOf(v);
    const player = platform.video({ ...(r || { x: -10000, y: 0, width: 1, height: 1 }), src: v.src, loop: !!o.loop, muted: !!o.muted, controls: !!o.controls, fit: fits[v.mode] || 'contain', autoplay: !o.paused });
    if (!player) return send(v, 'error', 'video: not available');
    players.set(v.id, player);
    o.placed = r ? `${r.x},${r.y},${r.width},${r.height}` : '';
    let loaded = false;
    let duration = -1;
    player.onTimeUpdate?.((e: any) => {
      const me = find(v.id);
      if (!me) return;
      duration = e.duration ?? duration;
      if (!loaded && duration > 0) {
        loaded = true;
        const told = (w: number, h: number) => send(me, 'load', { width: w || me.frame.width, height: h || me.frame.height, duration });
        // the player doesn't tell the size of the video: a file can (a server's video, without headers, can't)
        if (e.videoWidth || typeof mp.getVideoInfo !== 'function' || /^https?:\/\/(?!tmp\/)/i.test(me.src)) told(e.videoWidth, e.videoHeight);
        else mp.getVideoInfo({ src: me.src, success: (i: any) => told(i.width, i.height), fail: () => told(0, 0) });
      }
      send(me, 'progress', { position: e.position || 0, duration });
    });
    player.onWaiting?.(() => find(v.id) && send(v, 'buffering', true));
    player.onPlay?.(() => find(v.id) && send(v, 'buffering', false));
    player.onEnded?.(() => find(v.id) && send(v, 'end'));
    player.onError?.((e: any) => find(v.id) && send(v, 'error', String((e && e.errMsg) || 'video error')));
  };
  /** where the view is in the window; null: out of sight */
  const placeOf = (v: View) => {
    for (let p: View | null = v; p; p = p.parent) if (p.hidden || p.opacity.now < 0.01 || (!p.parent && p.id !== ROOT)) return null;
    const m = toWindow(v);
    const [x, y] = apply(m, 0, 0);
    const [x2, y2] = apply(m, v.frame.width, v.frame.height);
    const r = { x: Math.round(Math.min(x, x2)), y: Math.round(Math.min(y, y2)), width: Math.round(Math.abs(x2 - x)), height: Math.round(Math.abs(y2 - y)) };
    return r.width > 0 && r.height > 0 && r.x < width && r.y < height && r.x + r.width > 0 && r.y + r.height > 0 ? r : null;
  };
  const placePlayers = () => {
    players.forEach((player, id) => {
      const v = find(id);
      if (!v) return;
      const r = placeOf(v) || { x: -10000, y: 0, width: 1, height: 1 };
      const key = `${r.x},${r.y},${r.width},${r.height}`;
      if ((v as any).placed === key) return;
      (v as any).placed = key;
      Object.assign(player, r);
    });
  };
  const videoProp = (v: View, name: string, value: any) => {
    const o = v as any;
    const player = playerOf(v);
    if (name === 'src') {
      v.src = value ? assetPath(String(value)) : '';
      return openVideo(v);
    }
    o[name] = name === 'resizeMode' ? value : !!value;
    if (name === 'resizeMode') v.mode = value || 'contain';
    if (!player) return;
    if (name === 'paused') value ? player.pause() : player.play();
    else if (name === 'muted') player.muted = !!value;
    else if (name === 'loop') player.loop = !!value;
    else if (name === 'resizeMode') player.objectFit = fits[v.mode] || 'contain';
  };

  // ---- tests (builds with --test): the actions of cpp/lupine/host.h

  const test = (id: number, action: string, arg: any): any => {
    const v = view(id);
    const m = toWindow(v);
    switch (action) {
      case 'click':
      case 'toggle':
        if (isInput(v)) {
          focusInput(v);
          return true;
        }
        return activate(v);
      case 'longPress':
        if (!on(v, 'longPress')) return false;
        emit(id, 'longPress');
        return true;
      case 'touch':
        if (!on(v, 'touch')) return false;
        emit(id, 'touch', arg);
        return true;
      case 'tapText': {
        const [x, y] = String(arg).split(',').map(Number);
        const box = v.frame.width - v.padding.left - v.padding.right;
        const span = spanOfLayout(layoutOf(v, box), x - v.padding.left, y - v.padding.top, box, v.spec.align);
        if (span >= 0) emit(id, 'spanPress', span);
        return span >= 0;
      }
      case 'finger': {
        // "down | move | up,x,y" in the view
        const [type, xs, ys] = String(arg).split(',');
        const [x, y] = apply(m, Number(xs), Number(ys));
        if (type === 'down') pointerDown(7, x, y);
        else if (type === 'move') pointerMove(7, x, y);
        else pointerUp(7, false);
        return true;
      }
      case 'drag': {
        const [dx, dy] = String(arg).split(',').map(Number);
        const [x, y] = apply(m, v.frame.width / 2, v.frame.height / 2);
        pointerDown(8, x, y);
        pointerMove(8, x + dx / 2, y + dy / 2);
        pointerMove(8, x + dx, y + dy);
        pointerUp(8, false);
        return true;
      }
      case 'focus':
        if (isInput(v)) focusInput(v);
        return isInput(v) ? editing === id : false;
      case 'focused':
        return editing === id;
      case 'blur':
        if (editing === id) closeEdit();
        return true;
      case 'caret':
        if (arg !== null && arg !== undefined) return true;
        return [...v.value].length;
      case 'type': {
        if (!isInput(v)) return false;
        if (editing !== id) focusInput(v);
        for (const c of [...String(arg ?? '')]) {
          if (c === '\n' && v.type === 'input') confirmed(v.value);
          else typed(v.value + c);
        }
        return true;
      }
      case 'text':
        return isInput(v) ? v.value : plainText(v.spec);
      case 'fits': {
        const box = v.frame.width - v.padding.left - v.padding.right;
        return layoutOf(v, box).height <= v.frame.height - v.padding.top - v.padding.bottom + 1 && !layoutOf(v, box).cut;
      }
      case 'lines': {
        const box = v.frame.width - v.padding.left - v.padding.right;
        return layoutOf(v, box).lines.length;
      }
      case 'screenX':
        return m[4];
      case 'screenY':
        return m[5];
      case 'value':
        return v.type === 'slider' ? v.number : isInput(v) ? v.value : v.number !== 0;
      case 'enabled':
        return !v.disabled;
      case 'loaded':
        return v.type === 'image' ? !!v.picture : true;
      case 'x':
        return v.frame.x + v.tx.now;
      case 'y':
        return v.frame.y + v.ty.now;
      case 'width':
        return v.frame.width;
      case 'height':
        return v.frame.height;
      case 'pixel': {
        // "x,y" in the view -> "r,g,b,a": what the screen shows there
        const [x, y] = String(arg).split(',').map(Number);
        let base = v.parent ? toWindow(v.parent) : ([1, 0, 0, 1, 0, 0] as Matrix);
        if (v.parent && v.parent.type === 'scroll') base = multiply(base, translate(-v.parent.scrollX.now, -v.parent.scrollY.now));
        const [px, py] = apply(multiply(base, translate(v.frame.x + v.tx.now, v.frame.y + v.ty.now)), x, y);
        if (dirty) paintScene();
        const s = platform.scale;
        const d = platform.ctx.getImageData(Math.floor(px * s), Math.floor(py * s), 1, 1).data;
        return `${d[0]},${d[1]},${d[2]},${d[3]}`;
      }
      case 'screenshot':
        console.log(`SHOT ${String(arg || 'shot').replace(/^shot-|\.png$/g, '')}`);
        return true;
      case 'paints': {
        const text = `${stats.paints},${stats.ms},${stats.longest}`;
        stats.paints = stats.ms = stats.longest = 0;
        return text;
      }
      case 'renderer':
        return 'canvas';
      case 'exit':
        return true;
    }
    return null;
  };

  return {
    host,
    views,
    paint,
    test,
    redraw,
    /** the next frame of the screen calls this once */
    frame: (fn: () => void) => {
      // what the app draws then (GL, a canvas) is shown in that frame
      frameWanted = () => {
        fn();
        dirty = true;
      };
      startTicking();
    },
    whenPainted: (fn: () => void) => {
      afterPaint.push(fn);
      redraw();
    },
    setSize: (w: number, h: number) => {
      width = w;
      height = h;
      root.frame = { x: 0, y: 0, width: w, height: h };
      redraw();
    },
    setDark: (on: boolean) => (dark = on),
    fontsChanged: () => {
      forgetWidths();
      views.forEach((v) => (v.layout = null));
      redraw();
    },
    touch: (kind: 'start' | 'move' | 'end' | 'cancel', list: { identifier: number; clientX: number; clientY: number }[]) => {
      for (const t of list) {
        if (kind === 'start') pointerDown(t.identifier, t.clientX, t.clientY);
        else if (kind === 'move') pointerMove(t.identifier, t.clientX, t.clientY);
        else pointerUp(t.identifier, kind === 'cancel');
      }
    },
    keyboard: { typed, confirmed, gone: keyboardGone },
    pageOf: (id: number) => {
      const [x, y] = apply(toWindow(view(id)), 0, 0);
      return [x, y];
    },
    Animated,
  };
};

export type MgHost = ReturnType<typeof makeHost>;
