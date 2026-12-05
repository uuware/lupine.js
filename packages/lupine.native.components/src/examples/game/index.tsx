import { Canvas, createSignal, View } from 'lupine.native.core';
import { blendColor, Button, col, openOverlay, router, T, theme, tr, withAlpha } from '../../index';
import { createDragging, createProgress, createTimer, Cell, DPad, fits, GameButton, GamePassed, Hex, hexBoard, hexDisc, hexKey, hexNeighbours, inArea, Joystick, LevelGrid, parseShape, polygon, rotateShape, Shape, shapeSize, squareBoard, SquareBoard, HexBoard } from '../../game';
import type { Example } from '../types';
import { Pebbles } from './pebbles';
import { game } from './setup';
import * as icons from 'lupine.core/icons';

// ---- pieces to drag onto a grid

interface Piece {
  id: number;
  shape: Shape;
  color: string;
  /** on the board, or null: at its place below */
  at: Cell | null;
}
const [cols, rows] = [6, 4];
const start: Piece[] = [
  { id: 0, shape: parseShape('##\n#.\n#.'), color: '#ee7fac', at: null },
  { id: 1, shape: parseShape('###\n.#.'), color: '#338ced', at: null },
  { id: 2, shape: parseShape('##\n##'), color: '#f2a600', at: null },
  { id: 3, shape: parseShape('#\n#\n#'), color: '#00b894', at: null },
];

const Pieces = () => {
  const [pieces, setPieces] = createSignal(start);
  let board: SquareBoard = squareBoard({ cols, rows, width: 1, height: 1 });
  const place = (p: Piece) => {
    if (p.at) return board.cell(p.at.c, p.at.r);
    return { x: board.area.x + 8 + p.id * (board.area.w / 4), y: board.area.y + board.area.h + 22 };
  };
  const scale = (p: Piece) => (p.at || dragging.drag()?.piece.id === p.id ? 1 : 0.45);
  const free = (id: number) => (c: number, r: number) => board.inside(c, r) && !pieces().some((p) => p.id !== id && p.at && p.shape.some((s) => p.at!.c + s.c === c && p.at!.r + s.r === r));
  const target = (p: Piece, x: number, y: number) => {
    const at = board.snap(x, y);
    return fits(p.shape, at, free(p.id)) ? at : null;
  };
  const change = (id: number, part: Partial<Piece>) => setPieces((list) => list.map((p) => (p.id === id ? { ...p, ...part } : p)));
  const dragging = createDragging<Piece>({
    pick: (x, y) => {
      for (const p of [...pieces()].reverse()) {
        const at = place(p);
        const step = board.size * scale(p) + (p.at ? board.gap : 0);
        if (p.shape.some((s) => inArea({ x, y }, { x: at.x + s.c * step, y: at.y + s.r * step, w: step, h: step }, p.at ? 0 : 8))) {
          game.play('click', { volume: 0.5 });
          return { piece: p, ...at };
        }
      }
      return null;
    },
    tap: (p) => !p.at && change(p.id, { shape: rotateShape(p.shape) }),
    drop: (d) => {
      const at = target(d.piece, d.x, d.y);
      change(d.piece.id, { at });
      game.play(at ? 'connect' : 'tick');
      if (pieces().every((p) => p.at)) game.play('win');
    },
  });
  return (
    <>
      <T kind='secondary'>Drag the pieces onto the board; a tap turns one.</T>
      <Canvas
        testID='pieces' grabTouches onTouch={dragging.onTouch} style={{ width: '100%', height: 360 }}
        draw={(ctx, { width, height }) => {
          board = squareBoard({ cols, rows, width, height: height * 0.68, maxCell: 56, gap: 3, padding: 4 });
          const { c } = theme();
          ctx.fillStyle = withAlpha(c.text, 0.08);
          for (let i = 0; i < cols * rows; i++) {
            const p = board.ofIndex(i);
            const a = board.cell(p.c, p.r);
            ctx.beginPath();
            ctx.roundRect(a.x, a.y, a.w, a.h, 5);
            ctx.fill();
          }
          const paint = (p: Piece, x: number, y: number, color: string) => {
            const s = board.size * scale(p);
            const step = s + board.gap * scale(p);
            for (const q of p.shape) {
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.roundRect(x + q.c * step, y + q.r * step, s, s, 5);
              ctx.fill();
              ctx.fillStyle = withAlpha('#ffffff', 0.22);
              ctx.beginPath();
              ctx.roundRect(x + q.c * step + 3, y + q.r * step + 3, s - 6, s * 0.3, 3);
              ctx.fill();
            }
          };
          const d = dragging.drag();
          const shadow = d && target(d.piece, d.x, d.y);
          if (shadow) {
            const a = board.cell(shadow.c, shadow.r);
            paint(d.piece, a.x, a.y, withAlpha(d.piece.color, 0.35));
          }
          for (const p of pieces()) if (p.id !== d?.piece.id) paint(p, place(p).x, place(p).y, p.color);
          if (d) paint(d.piece, d.x, d.y, d.piece.color);
        }}
      />
      <T kind='caption' testID='pieces-value'>{() => pieces().map((p) => (p.at ? `${p.at.c},${p.at.r}` : '-')).join(' ') + ' ' + pieces().map((p) => shapeSize(p.shape).cols).join('')}</T>
    </>
  );
};

// ---- hexagons

const cells = hexDisc(2);
const Hexes = () => {
  const [on, setOn] = createSignal<ReadonlySet<string>>(new Set([hexKey({ q: 0, r: 0 })]));
  let board: HexBoard = hexBoard({ cells, width: 1, height: 1 });
  const press = (h: Hex | null) => {
    if (!h) return;
    const next = new Set(on());
    for (const n of [h, ...hexNeighbours(h)]) if (!next.delete(hexKey(n))) next.add(hexKey(n));
    setOn(next);
    game.play('click', { rate: 1.2 });
  };
  return (
    <>
      <Canvas
        testID='hexes' style={{ width: '100%', height: 260 }} onTouch={(e) => e.type === 'end' && press(board.at(e.point.x, e.point.y))}
        draw={(ctx, { width, height }) => {
          board = hexBoard({ cells, width, height, gap: 6 });
          for (const h of cells) {
            const lit = on().has(hexKey(h));
            const color = lit ? '#f2a600' : blendColor(theme().c.bgElevated, theme().c.text, 0.1);
            polygon(ctx, board.corners(h));
            ctx.fillStyle = blendColor(color, '#000000', 0.18);
            ctx.fill();
            polygon(ctx, board.corners(h, 3).map((p) => ({ x: p.x, y: p.y - 2 })));
            ctx.fillStyle = color;
            ctx.fill();
          }
        }}
      />
      <T kind='caption' testID='hexes-value'>{() => `${on().size} lit`}</T>
    </>
  );
};

// ---- controls

const Controls = () => {
  const [at, setAt] = createSignal({ x: 0, y: 0 });
  const [last, setLast] = createSignal('');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' }}>
      <DPad testID='pad' onPress={setLast} size={132} />
      <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primary'), translateX: () => at().x * 14, translateY: () => at().y * 14 }}>
        <T testID='pad-value' style={{ color: col('onPrimary'), fontSize: 13 }}>{last}</T>
      </View>
      <Joystick testID='stick' onMove={(x, y) => setAt({ x, y })} size={120} />
    </View>
  );
};

const progress = createProgress(game.store, '-demo');
const Levels = () => {
  const timer = createTimer({ limit: 90 });
  const solve = (level: number) => {
    const remove = openOverlay(() => (
      <GamePassed testID='passed' top='Level solved' title='Well done' lines={[`Level ${level}`, 'Time 0:42']}>
        <GameButton testID='passed-next' main title={tr('common.next_level', 'Next Level')} icon={icons.play} onPress={() => (progress.save('demo', level, { time: 42 }), remove())} />
        <GameButton title={tr('common.close', 'Close')} onPress={() => remove()} />
      </GamePassed>
    ));
  };
  return (
    <View style={{ marginHorizontal: -14, marginBottom: -14 }}>
      <LevelGrid count={8} isOpen={(l) => progress.isOpen('demo', l, 8)} note={(l) => (progress.best('demo', l) ? `${progress.best('demo', l)!.time}s` : undefined)} onOpen={solve} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 14, alignItems: 'center' }}>
        <Button testID='open-settings' title={tr('settings.title', 'Settings')} icon={icons.settings} size='small' onPress={() => router.push('/settings')} />
        <T kind='secondary' testID='countdown'>{timer.text}</T>
      </View>
    </View>
  );
};

export const games: Example[] = [
  { id: 'pebbles', title: 'A game: Pebbles', render: Pebbles },
  { id: 'pieces', title: 'createDragging, squareBoard', render: Pieces },
  { id: 'hexes', title: 'hexBoard', render: Hexes },
  { id: 'pad', title: 'DPad, Joystick', render: Controls },
  { id: 'levels', title: 'LevelGrid, GamePassed, settings', render: Levels },
];
