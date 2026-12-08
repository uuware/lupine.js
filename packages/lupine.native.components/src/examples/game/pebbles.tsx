// Pebbles: a small game made with lupine.native.components/game. Swipe, and all pebbles slide; two of the same become
// one of double the number. The sea colors get deeper with the number.
import { Canvas, createEffect, createSignal, Easing, onCleanup, Show, untrack, View } from 'lupine.native.core';
import { blendColor, Button, col, contrastText, onKey, Particles, ParticlesHandle, T, theme, withAlpha } from '../../index';
import { autosave, centerText, createHistory, createLoop, createScore, createTimer, createTweens, Direction, GameStats, GameTools, loadAutosave, seededRandom, SquareBoard, squareBoard, swipe } from '../../game';
import { game } from './setup';
import * as icons from 'lupine.core/icons';

const size = 4;
interface Pebble {
  id: number;
  n: number;
  c: number;
  r: number;
}
interface State {
  pebbles: Pebble[];
  score: number;
}

// ---- rules

let nextId = 1;
const random = seededRandom();
const spawn = (pebbles: Pebble[]): Pebble[] => {
  const free = Array.from({ length: size * size }, (_, i) => ({ c: i % size, r: Math.floor(i / size) })).filter((p) => !pebbles.some((q) => q.c === p.c && q.r === p.r));
  return free.length ? [...pebbles, { ...random.pick(free), id: nextId++, n: random.chance(0.85) ? 1 : 2 }] : pebbles;
};
const newGame = (): State => ({ pebbles: spawn(spawn(spawn([]))), score: 0 });

/** where everything goes; merged: the new pebbles, which lie on the two they come from */
export const slide = (pebbles: Pebble[], d: Direction) => {
  const moves: { id: number; c: number; r: number }[] = [];
  const merged: Pebble[] = [];
  const left: Pebble[] = [];
  const across = d === 'left' || d === 'right';
  const back = d === 'right' || d === 'down';
  for (let line = 0; line < size; line++) {
    const along = (p: Pebble) => (across ? p.c : p.r);
    const list = pebbles.filter((p) => (across ? p.r : p.c) === line).sort((a, b) => (along(a) - along(b)) * (back ? -1 : 1));
    for (let i = 0, place = 0; i < list.length; i++, place++) {
      const at = back ? size - 1 - place : place;
      const to = across ? { c: at, r: line } : { c: line, r: at };
      moves.push({ id: list[i].id, ...to });
      if (list[i + 1]?.n === list[i].n) {
        moves.push({ id: list[++i].id, ...to });
        merged.push({ ...to, id: nextId++, n: list[i].n * 2 });
      } else left.push({ ...list[i], ...to });
    }
  }
  const changed = moves.some((m) => pebbles.some((p) => p.id === m.id && (p.c !== m.c || p.r !== m.r)));
  return changed ? { moves, merged, pebbles: [...left, ...merged] } : null;
};
const stuck = (pebbles: Pebble[]) => (['left', 'up', 'right', 'down'] as const).every((d) => !slide(pebbles, d));

// ---- looks

const shallow = ['#f3e3c3', '#e9c99a', '#8fd3c8', '#4fb3bf', '#2f8fb0', '#2a6fa8', '#334f9c', '#4a3a8c', '#6b2f7f', '#8c2a63', '#b3274a', '#d84a2b'];
const colorOf = (n: number) => shallow[Math.min(shallow.length - 1, Math.log2(n))];

interface Sprite {
  x: number;
  y: number;
  scale: number;
  n: number;
}

export const Pebbles = () => {
  const state = createHistory<State>(newGame());
  const score = createScore(game.store, '-pebbles-best');
  const [over, setOver] = createSignal(false);
  const timer = createTimer({ running: () => !over() });
  const tweens = createTweens();
  const loop = createLoop({ running: tweens.active, frame: tweens.update });
  const sprites = new Map<number, Sprite>();
  const [repaint, setRepaint] = createSignal(0);
  let board: SquareBoard | null = null;
  let particles: ParticlesHandle;
  let busy = false;
  let gone = false;
  onCleanup(() => (gone = true));

  const saved = loadAutosave<{ state: State; seconds: number }>(game.store, '-pebbles');
  if (saved) {
    nextId = Math.max(nextId, ...saved.state.pebbles.map((p) => p.id + 1));
    state.reset(saved.state);
    timer.reset(saved.seconds);
  }
  autosave(game.store, () => (over() ? null : { state: state(), seconds: timer.seconds() }), { name: '-pebbles' });

  /** everything at its place */
  const place = () => {
    tweens.stop();
    sprites.clear();
    if (board) for (const p of state().pebbles) sprites.set(p.id, { ...board.center(p.c, p.r), scale: 1, n: p.n });
    setRepaint((n) => n + 1);
  };
  createEffect(() => {
    score.set(state().score);
    setOver(stuck(state().pebbles));
  });

  const move = async (d: Direction) => {
    if (busy || over() || !board) return;
    const b = board;
    const result = slide(state().pebbles, d);
    if (!result) return game.play('stop', { volume: 0.4 });
    busy = true;
    game.play('click', { volume: 0.6 });
    await Promise.all(result.moves.map((m) => tweens.to(sprites.get(m.id)!, b.center(m.c, m.r), { duration: 130 })));
    if (gone) return;
    const points = result.merged.reduce((sum, p) => sum + p.n, 0);
    const pebbles = spawn(result.pebbles);
    state.set({ pebbles, score: state().score + points });
    place();
    for (const p of pebbles) {
      const sprite = sprites.get(p.id)!;
      const isNew = !result.pebbles.includes(p);
      if (!isNew && !result.merged.includes(p)) continue;
      sprite.scale = isNew ? 0 : 1.25;
      tweens.to(sprite, { scale: 1 }, { duration: isNew ? 180 : 220, easing: isNew ? Easing.back : Easing.easeOut });
      if (isNew) continue;
      game.play('connect', { rate: 0.7 + Math.log2(p.n) * 0.12 });
      particles.burst({ x: sprite.x / width, y: sprite.y / height, count: 6 + Math.log2(p.n) * 3, colors: [colorOf(p.n), colorOf(p.n / 2)], shapes: ['circle'], size: [3, 7], speed: [60, 220], spread: 180, gravity: 300, life: [350, 700] });
    }
    if (points >= 8) game.vibrate('light');
    busy = false;
  };
  onKey((k) => k.key.startsWith('Arrow') && void move(k.key.slice(5).toLowerCase() as Direction));

  const start = () => {
    state.reset(newGame());
    timer.reset();
    place();
  };
  const undo = () => {
    if (busy || !state.undo()) return;
    game.play('tick');
    place();
  };

  let [width, height] = [1, 1];
  return (
    <View style={{ gap: 12 }}>
      <GameStats items={[{ label: 'Score', value: () => String(score.score()), testID: 'pebbles-score' }, { label: 'Best', value: () => String(score.best()) }, { label: 'Time', value: timer.text }]} />
      <View style={{ width: '100%', maxWidth: 380, alignSelf: 'center' }}>
        <Canvas
          testID='pebbles' grabTouches onTouch={swipe({ onSwipe: (d) => void move(d) })} style={{ width: '100%', aspectRatio: 1 }}
          draw={(ctx, s) => {
            loop.tick();
            repaint();
            if (!board || s.width !== width || s.height !== height) {
              [width, height] = [s.width, s.height];
              board = squareBoard({ cols: size, rows: size, ...s, gap: 10, padding: 12 });
              untrack(place);
            }
            const { c, mode } = theme();
            ctx.fillStyle = mode === 'dark' ? '#20303a' : '#dcebee';
            ctx.beginPath();
            ctx.roundRect(board.area.x, board.area.y, board.area.w, board.area.h, 20);
            ctx.fill();
            ctx.fillStyle = withAlpha(c.text, 0.06);
            for (let i = 0; i < size * size; i++) {
              const p = board.ofIndex(i);
              const m = board.center(p.c, p.r);
              ctx.beginPath();
              ctx.arc(m.x, m.y, board.size * 0.44, 0, Math.PI * 2);
              ctx.fill();
            }
            for (const p of sprites.values()) {
              const r = (board.size / 2) * p.scale;
              if (r <= 0) continue;
              const color = colorOf(p.n);
              const light = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
              light.addColorStop(0, blendColor(color, '#ffffff', 0.45));
              light.addColorStop(1, color);
              ctx.fillStyle = withAlpha('#000000', 0.16);
              ctx.beginPath();
              ctx.ellipse(p.x, p.y + r * 0.1, r * 0.98, r * 0.94, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = light;
              ctx.beginPath();
              ctx.ellipse(p.x, p.y, r * 0.98, r * 0.9, 0, 0, Math.PI * 2);
              ctx.fill();
              centerText(ctx, String(p.n), { x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 }, { size: r * 0.8, color: contrastText(color, '#ffffff', '#3a3320'), width: r * 1.35 });
            }
          }}
        />
        <Particles ref={(h) => (particles = h)} />
        <Show when={over}>
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: 'rgba(10,25,35,0.72)' }}>
            <T kind='title' style={{ color: '#ffffff' }}>No way left</T>
            <Button title='New game' kind='primary' onPress={start} testID='pebbles-again' />
          </View>
        </Show>
      </View>
      <GameTools
        testID='pebbles-tool'
        items={[
          { key: 'undo', icon: icons.undo, label: 'Undo', onPress: undo, disabled: () => !state.canUndo() },
          { key: 'new', icon: icons.rotateCcw, label: 'New game', onPress: start },
          { key: 'sound', icon: icons.volume2, label: 'Sound', onPress: () => game.setSound(!game.sound()), on: game.sound },
        ]}
      />
      <T kind='caption' testID='pebbles-moves' style={{ textAlign: 'center', color: col('textTertiary') }}>{() => `${state.moves()} moves, ${state().pebbles.length} pebbles`}</T>
    </View>
  );
};
