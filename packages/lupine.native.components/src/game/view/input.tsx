import { Canvas, gesture, MaybeSignal, Style, TouchEvent, View, ViewStyle } from 'lupine.native.core';
import { createSignal, onCleanup } from 'lupine.core';
import { Direction } from '../logic/board';

/** onTouch: a short movement in one of four directions, as soon as it is clear. */
export const swipe = (o: { onSwipe: (d: Direction) => void; onTap?: (p: { x: number; y: number }) => void; min?: number }) => {
  let done = false;
  return gesture({
    slop: 8,
    onStart: () => (done = false),
    onPan: ({ dx, dy }) => {
      if (done || Math.max(Math.abs(dx), Math.abs(dy)) < (o.min ?? 24)) return;
      done = true;
      o.onSwipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    },
    onTap: o.onTap,
  });
};

export interface Drag<T> {
  piece: T;
  /** top left corner of the piece */
  x: number;
  y: number;
  /** where it was taken up */
  from: { x: number; y: number };
}

/**
 * Pieces that a finger moves. pick: the piece at a point and its top left corner; move: while it is dragged (for a shadow
 * where it would lie); drop; tap: it was not moved (turn it). lift: so much above the finger, to see it.
 *   const pieces = createDragging({ pick, drop }); <Canvas onTouch={pieces.onTouch} grabTouches draw={... pieces.drag() ...} />
 */
export const createDragging = <T,>(o: {
  pick: (x: number, y: number) => { piece: T; x: number; y: number } | null;
  drop: (d: Drag<T>) => void;
  move?: (d: Drag<T>) => void;
  tap?: (piece: T, p: { x: number; y: number }) => void;
  lift?: number;
  slop?: number;
}) => {
  const [drag, setDrag] = createSignal<Drag<T> | null>(null);
  let held: { piece: T; x: number; y: number } | null = null;
  let start = { x: 0, y: 0 };
  const at = (p: { dx: number; dy: number }): Drag<T> => ({ piece: held!.piece, x: held!.x + p.dx, y: held!.y + p.dy - (o.lift ?? 0), from: { x: held!.x, y: held!.y } });
  const onTouch: (e: TouchEvent) => void = gesture({
    slop: o.slop ?? 6,
    onStart: (p) => {
      start = p;
      held = o.pick(p.x, p.y);
    },
    onPan: (p) => {
      if (!held) return;
      setDrag(at(p));
      o.move?.(drag()!);
    },
    onTap: () => held && o.tap?.(held.piece, start),
    onEnd: (_, cancelled) => {
      const d = drag();
      held = null;
      setDrag(null);
      if (d) o.drop(cancelled ? { ...d, ...d.from } : d);
    },
  });
  return { drag, onTouch };
};

/** color: '#rrggbb' */
const faded = (color: string, alpha: number) => `${color}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
const valueOf = (color: MaybeSignal<string> | undefined) => (typeof color === 'function' ? color() : color) ?? '#7c8aa8';

/** Four buttons in a cross; they repeat while they are held. color: '#rrggbb'. */
export const DPad = (p: { onPress: (d: Direction) => void; size?: number; repeat?: number; color?: MaybeSignal<string>; style?: Style<ViewStyle>; testID?: string }) => {
  const size = p.size ?? 144;
  const part = size / 3;
  const button = (d: Direction, left: number, top: number, rotate: number) => {
    const [down, setDown] = createSignal(false);
    let timer: any = 0;
    const stop = () => {
      clearTimeout(timer);
      clearInterval(timer);
      setDown(false);
    };
    onCleanup(stop);
    return (
      <View
        testID={p.testID && `${p.testID}-${d}`} grabTouches
        onTouch={(e) => {
          if (e.type === 'start') {
            setDown(true);
            p.onPress(d);
            timer = setTimeout(() => (timer = setInterval(() => p.onPress(d), p.repeat ?? 130)), 350);
          } else if (e.type !== 'move') stop();
        }}
        style={{
          position: 'absolute', left: left * part, top: top * part, width: part, height: part, borderRadius: part * 0.28, alignItems: 'center', justifyContent: 'center', scale: () => (down() ? 0.94 : 1),
          backgroundColor: () => faded(valueOf(p.color), down() ? 0.5 : 0.22),
        }}
      >
        <Canvas
          style={{ width: part, height: part, rotate }}
          draw={(ctx) => {
            ctx.strokeStyle = valueOf(p.color);
            ctx.lineWidth = part * 0.1;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(part * 0.3, part * 0.6);
            ctx.lineTo(part * 0.5, part * 0.4);
            ctx.lineTo(part * 0.7, part * 0.6);
            ctx.stroke();
          }}
        />
      </View>
    );
  };
  return (
    <View testID={p.testID} style={{ width: size, height: size, ...p.style }}>
      {button('up', 1, 0, 0)}
      {button('right', 2, 1, 90)}
      {button('down', 1, 2, 180)}
      {button('left', 0, 1, 270)}
    </View>
  );
};

/** onMove gets x and y from -1 to 1, 0 0 when it is let go. */
export const Joystick = (p: { onMove: (x: number, y: number) => void; size?: number; color?: MaybeSignal<string>; style?: Style<ViewStyle>; testID?: string }) => {
  const size = p.size ?? 130;
  const [at, setAt] = createSignal({ x: 0, y: 0 });
  const move = (x: number, y: number) => {
    const [dx, dy] = [(x - size / 2) / (size * 0.34), (y - size / 2) / (size * 0.34)];
    const far = Math.max(1, Math.hypot(dx, dy));
    set({ x: dx / far, y: dy / far });
  };
  const set = (v: { x: number; y: number }) => {
    setAt(v);
    p.onMove(v.x, v.y);
  };
  return (
    <Canvas
      testID={p.testID} grabTouches style={{ width: size, height: size, ...p.style }}
      onTouch={(e) => (e.type === 'start' || e.type === 'move' ? move(e.point.x, e.point.y) : set({ x: 0, y: 0 }))}
      draw={(ctx) => {
        const color = valueOf(p.color);
        ctx.fillStyle = faded(color, 0.16);
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = faded(color, 0.75);
        ctx.beginPath();
        ctx.arc(size / 2 + at().x * size * 0.28, size / 2 + at().y * size * 0.28, size * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }}
    />
  );
};

/**
 * Looks at a large board: one finger moves it, two make it larger. The board is drawn with ctx.translate(view().x, view().y)
 * and ctx.scale(view().scale, …); toBoard() turns a touch into a place on it. size: of the board, room: of the view.
 */
export const createPanZoom = (o: { size: () => { width: number; height: number }; room: () => { width: number; height: number }; min?: number; max?: number; onTap?: (p: { x: number; y: number }) => void }) => {
  const [view, setView] = createSignal({ x: 0, y: 0, scale: 1 });
  const keep = (v: { x: number; y: number; scale: number }) => {
    const [size, room] = [o.size(), o.room()];
    const scale = Math.min(o.max ?? 4, Math.max(o.min ?? Math.min(1, room.width / size.width, room.height / size.height), v.scale));
    const side = (at: number, length: number, space: number) => (length * scale <= space ? (space - length * scale) / 2 : Math.min(0, Math.max(space - length * scale, at)));
    return { x: side(v.x, size.width, room.width), y: side(v.y, size.height, room.height), scale };
  };
  const toBoard = (p: { x: number; y: number }) => ({ x: (p.x - view().x) / view().scale, y: (p.y - view().y) / view().scale });
  let start = view();
  let pinch: { scale: number; x: number; y: number } | null = null;
  const pan = gesture({
    slop: 8,
    onStart: () => (start = view()),
    onPan: (p) => {
      if (!pinch) setView(keep({ ...start, x: start.x + p.dx, y: start.y + p.dy }));
    },
    onTap: (p) => o.onTap?.(toBoard(p)),
    onPinchStart: (p) => {
      const at = { x: p.x, y: p.y };
      pinch = { scale: view().scale, ...toBoard(at) };
    },
    onPinch: (p) => {
      if (!pinch) return;
      const { scale } = keep({ ...view(), scale: pinch.scale * p.scale });
      setView(keep({ scale, x: p.x - pinch.x * scale, y: p.y - pinch.y * scale }));
    },
    onPinchEnd: () => {
      pinch = null;
      start = view();
    },
  });
  return {
    view, toBoard, onTouch: pan,
    /** all of it, in the middle */
    fit: () => setView(keep({ x: 0, y: 0, scale: 0 })),
    set: (v: { x: number; y: number; scale: number }) => setView(keep(v)),
    /** a place of the board to the middle of the view */
    show: (p: { x: number; y: number }, scale = view().scale) => setView(keep({ scale, x: o.room().width / 2 - p.x * scale, y: o.room().height / 2 - p.y * scale })),
  };
};
