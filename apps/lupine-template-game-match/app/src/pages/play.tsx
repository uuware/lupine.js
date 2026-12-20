// A level: the stack on a canvas, the tray below it, the helpers below that.
import { Canvas, createEffect, createSignal, Easing, onCleanup, Show, untrack, View } from 'lupine.native.core';
import { blendColor, col, openOverlay, Particles, ParticlesHandle, router, T, t, theme, tr, withAlpha } from 'lupine.native.components';
import { centerText, createLoop, createTimer, createTweens, formatTime, GameButton, GameHeader, GamePage, GamePassed, GameStats, GameTools, loadAutosave, autosave, seededRandom } from 'lupine.native.components/game';
import * as icons from 'lupine.core/icons';
import { config } from '../game.config';
import { dailyDone, game, levelTitle, markDaily, progress, shareGame, starText, today } from '../game';
import levels from '../levels.json';
import { deal, isFree, Level, makeLevel, putAside, revive, settle, shuffle, start, stars, State, status, take, Tile, undo } from '../rules';

const rules = { tray: config.tray, match: config.match };
export const levelCount = levels.length;

/** what is played: a level from 1, or the challenge of a day */
export const levelOf = (which: string): { level: Level; seed: string; title: string; number: number } => {
  if (which.startsWith('daily')) {
    const day = which.slice(6) || today();
    return { level: makeLevel(`daily-${day}`, config.daily), seed: `daily-${day}`, title: t('home.daily', 'Daily Challenge'), number: 0 };
  }
  const number = Math.max(1, Math.min(levels.length, Number(which) || 1));
  return { level: levels[number - 1] as Level, seed: `level-${number}`, title: levelTitle(number), number };
};

// ---- where things are on the canvas (the test taps there too)

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  layers: number;
}
export const boundsOf = (tiles: readonly Tile[]): Bounds => ({
  minX: Math.min(...tiles.map((t) => t.x)),
  maxX: Math.max(...tiles.map((t) => t.x)),
  minY: Math.min(...tiles.map((t) => t.y)),
  maxY: Math.max(...tiles.map((t) => t.y)),
  layers: Math.max(...tiles.map((t) => t.z)) + 1,
});

/** a higher layer lies a little up and to the left: the stack can be seen */
const lift = { x: 0.035, y: 0.06 };

export const geometry = (width: number, height: number, b: Bounds) => {
  const pad = 10;
  const slot = Math.min((width - pad * 2 - 16) / rules.tray, 56);
  const tray = { x: (width - slot * rules.tray - 16) / 2, y: height - slot - 16 - pad, w: slot * rules.tray + 16, h: slot + 16 };
  const asideY = tray.y - slot * 0.5 - 10;
  const top = pad;
  const bottom = asideY - slot * 0.5 - 12;
  const cols = b.maxX - b.minX + 1 + b.layers * lift.x;
  const rows = b.maxY - b.minY + 1 + b.layers * lift.y + 0.1;
  const size = Math.max(12, Math.min((width - pad * 2) / cols, (bottom - top) / rows, 78));
  const cx = width / 2 - ((b.minX + b.maxX) / 2) * size + ((b.layers - 1) * lift.x * size) / 2;
  const cy = (top + bottom) / 2 - ((b.minY + b.maxY) / 2) * size + ((b.layers - 1) * lift.y * size) / 2;
  return {
    size, slot, tray,
    board: (t: Tile) => ({ x: cx + t.x * size - t.z * lift.x * size, y: cy + t.y * size - t.z * lift.y * size }),
    inTray: (i: number) => ({ x: tray.x + 8 + slot * (i + 0.5), y: tray.y + 8 + slot / 2 }),
    /** the tiles that were set aside: a row above the tray, closer together when there are many */
    aside: (i: number, count: number) => {
      const step = Math.min(slot * 0.92, (width - pad * 2 - slot) / Math.max(1, count - 1));
      return { x: width / 2 + (i - (count - 1) / 2) * step, y: asideY };
    },
  };
};
export type Geometry = ReturnType<typeof geometry>;

// ---- a tile

const paintTile = (ctx: any, kind: number, x: number, y: number, s: number, covered: boolean, alpha = 1) => {
  const k = config.tiles[kind];
  const dark = theme().mode === 'dark';
  const r = s * 0.18;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = blendColor(k.color, '#000000', 0.35);
  ctx.beginPath();
  ctx.roundRect(x - s / 2, y - s / 2 + s * 0.08, s, s * 0.96, r);
  ctx.fill();
  ctx.fillStyle = dark ? '#f3ead8' : '#fffaf0';
  ctx.beginPath();
  ctx.roundRect(x - s / 2, y - s / 2, s, s * 0.96, r);
  ctx.fill();
  ctx.strokeStyle = k.color;
  ctx.lineWidth = Math.max(1.5, s * 0.05);
  ctx.stroke();
  centerText(ctx, k.face, { x: x - s / 2, y: y - s / 2, w: s, h: s * 0.96 }, { size: s * 0.56, color: '#3a2c1a', width: s * 0.8 });
  if (covered) {
    ctx.fillStyle = 'rgba(40,28,16,0.42)';
    ctx.beginPath();
    ctx.roundRect(x - s / 2, y - s / 2, s, s * 1.04, r);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
};

interface Sprite {
  x: number;
  y: number;
  /** of the size of a tile on the board */
  scale: number;
  alpha: number;
}

/** the game that is open: the test reads it */
export const playing: { state?: () => State; geometry?: () => Geometry | null } = {};

export const Play = (p: { which: string }) => {
  const { level, seed, title, number } = levelOf(p.which);
  const fresh = () => start(deal(level, seed, rules, config.tiles.length));
  const saved = loadAutosave<{ which: string; state: State; seconds: number }>(game.store, '-play');
  const resumed = saved && saved.which === p.which && status(saved.state, rules) === 'playing' ? saved : null;
  const [state, setState] = createSignal<State>(resumed?.state ?? fresh());
  const bounds = boundsOf([...state().board, ...state().aside, ...state().tray].length ? fresh().board : []);
  const [over, setOver] = createSignal<'' | 'won' | 'lost'>('');
  const timer = createTimer({ running: () => !over(), seconds: resumed?.seconds ?? 0 });
  const tweens = createTweens();
  const loop = createLoop({ running: tweens.active, frame: tweens.update });
  const sprites = new Map<number, Sprite>();
  const leaving = new Map<number, Sprite & { kind: number }>();
  const random = seededRandom();
  let geo: Geometry | null = null;
  let particles: ParticlesHandle | undefined;
  let busy = false;
  let gone = false;
  onCleanup(() => (gone = true));
  playing.state = state;
  playing.geometry = () => geo;
  onCleanup(() => (playing.state = playing.geometry = undefined));
  autosave(game.store, () => (over() ? null : { which: p.which, state: state(), seconds: timer.seconds() }), { name: '-play' });

  const placeOf = (s: State, id: number): { x: number; y: number; scale: number } | null => {
    if (!geo) return null;
    const i = s.tray.findIndex((t) => t.id === id);
    if (i >= 0) return { ...geo.inTray(i), scale: (geo.slot - 4) / geo.size };
    const a = s.aside.findIndex((t) => t.id === id);
    if (a >= 0) return { ...geo.aside(a, s.aside.length), scale: (geo.slot * 0.86) / geo.size };
    const b = s.board.find((t) => t.id === id);
    return b ? { ...geo.board(b), scale: 1 } : null;
  };
  /** everything goes to its place, moving if it was elsewhere */
  const sync = (moving = true) => {
    const s = untrack(state);
    const ids = new Set([...s.board, ...s.aside, ...s.tray].map((t) => t.id));
    for (const id of [...sprites.keys()]) if (!ids.has(id)) sprites.delete(id);
    for (const id of ids) {
      const to = placeOf(s, id)!;
      const sprite = sprites.get(id);
      if (!sprite || !moving) sprites.set(id, { ...to, alpha: 1 });
      else if (sprite.x !== to.x || sprite.y !== to.y || sprite.scale !== to.scale) {
        tweens.stop(sprite);
        void tweens.to(sprite, to, { duration: 170, easing: Easing.easeOut });
      }
    }
  };

  const end = (result: 'won' | 'lost') => {
    setOver(result);
    game.store.setJson('-play', null);
    if (result === 'lost') {
      game.play('gameover');
      game.vibrate('heavy');
      return;
    }
    const s = untrack(state);
    const got = stars(s, config.twoStars);
    if (number) progress.save('levels', number, { time: untrack(timer.seconds), stars: got });
    else markDaily(seed.slice(6));
    game.play('win');
    const close = openOverlay(() => (
      <GamePassed testID='passed' top={title} title={t('play.cleared', 'Cleared')} lines={[starText(got), `${t('play.time', 'Time')} ${formatTime(untrack(timer.seconds))}`]}>
        {number && number < levels.length ? (
          <GameButton testID='passed-next' main title={tr('play.next', 'Next Level')} icon={icons.play} onPress={() => (close(), router.replace(`/play/${number + 1}`))} />
        ) : null}
        <GameButton testID='passed-close' title={tr('play.levels', 'Levels')} onPress={() => (close(), router.back())} />
      </GamePassed>
    ));
    onCleanup(close);
  };

  /** a tile was tapped */
  const press = async (id: number) => {
    if (busy || over()) return;
    const next = take(untrack(state), id, rules);
    if (!next) return game.play('stop', { volume: 0.4 });
    busy = true;
    game.play('click', { volume: 0.7 });
    setState(next);
    sync();
    await new Promise((done) => setTimeout(done, 180));
    if (gone) return;
    const { state: after, kind } = settle(untrack(state), rules);
    if (kind !== null) {
      // the group pops where it is
      const group = untrack(state).tray.filter((t) => t.kind === kind && !after.tray.includes(t));
      for (const tile of group) {
        const sprite = sprites.get(tile.id);
        if (!sprite) continue;
        const ghost = { ...sprite, kind };
        leaving.set(tile.id, ghost);
        void tweens.to(ghost, { scale: 0, alpha: 0 }, { duration: 220, easing: Easing.easeIn }).then(() => leaving.delete(tile.id));
      }
      const middle = group.map((tile) => sprites.get(tile.id)).filter(Boolean) as Sprite[];
      setState(after);
      sync();
      game.play('connect');
      if (middle.length && geo && width)
        particles?.burst({ x: middle[1 % middle.length].x / width, y: middle[0].y / height, count: 14, colors: [config.tiles[kind].color, '#ffd36b'], shapes: ['circle', 'star'], size: [3, 7], speed: [80, 240], spread: 180, gravity: 260, life: [300, 650] });
    }
    busy = false;
    const now = status(untrack(state), rules);
    if (now !== 'playing') end(now);
  };

  const use = (next: State | null, sound = 'tick') => {
    if (!next || busy || over()) return game.play('stop', { volume: 0.4 });
    game.play(sound);
    setState(next);
    sync();
  };
  const left = (tool: keyof typeof config.tools) => config.tools[tool] - state().used[tool];
  const restart = () => {
    game.play('click');
    tweens.stop();
    setState(fresh());
    timer.reset();
    setOver('');
    sync(false);
  };
  const keepGoing = async () => {
    await shareGame();
    if (gone) return;
    setState(revive(untrack(state))!);
    setOver('');
    sync();
  };

  let [width, height] = [0, 0];
  createEffect(() => {
    // the theme or the language changed: paint again
    theme();
  });
  return (
    <GamePage testID='page-play'>
      <GameHeader title={title} game={game} onBack={() => void router.back()} />
      <View style={{ paddingTop: 10 }}>
        <GameStats
          items={[
            { label: tr('play.tiles', 'Tiles'), value: () => String(state().board.length + state().aside.length + state().tray.length), testID: 'play-tiles' },
            { label: tr('play.time', 'Time'), value: timer.text },
            { label: tr('play.stars', 'Stars'), value: () => starText(stars(state(), config.twoStars)) },
          ]}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Canvas
          testID='board' grabTouches style={{ flex: 1 }}
          onTouch={(e) => {
            if (e.type !== 'start' || !geo) return;
            const hit = hitTest(untrack(state), geo, e.point.x, e.point.y);
            if (hit !== null) void press(hit);
          }}
          draw={(ctx, s) => {
            loop.tick();
            state();
            const dark = theme().mode === 'dark';
            if (!geo || s.width !== width || s.height !== height) {
              [width, height] = [s.width, s.height];
              geo = geometry(width, height, bounds);
              untrack(() => sync(false));
            }
            const g = geo;
            const now = untrack(state);
            // the tray
            ctx.fillStyle = dark ? '#3b2f25' : '#8a5a33';
            ctx.beginPath();
            ctx.roundRect(g.tray.x, g.tray.y, g.tray.w, g.tray.h, 14);
            ctx.fill();
            ctx.fillStyle = withAlpha('#000000', 0.22);
            for (let i = 0; i < rules.tray; i++) {
              const m = g.inTray(i);
              ctx.beginPath();
              ctx.roundRect(m.x - g.slot / 2 + 2, m.y - g.slot / 2 + 2, g.slot - 4, g.slot - 4, 8);
              ctx.fill();
            }
            if (now.tray.length >= rules.tray - 1) {
              ctx.strokeStyle = '#ff5a4f';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.roundRect(g.tray.x, g.tray.y, g.tray.w, g.tray.h, 14);
              ctx.stroke();
            }
            // the board from the bottom layer up, then what is aside and in the tray
            const board = [...now.board].sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
            for (const tile of board) {
              const sp = sprites.get(tile.id);
              if (sp) paintTile(ctx, tile.kind, sp.x, sp.y, g.size * sp.scale, !isFree(tile, now.board), sp.alpha);
            }
            for (const tile of [...now.aside, ...now.tray]) {
              const sp = sprites.get(tile.id);
              if (sp) paintTile(ctx, tile.kind, sp.x, sp.y, g.size * sp.scale, false, sp.alpha);
            }
            for (const sp of leaving.values()) if (sp.scale > 0.01) paintTile(ctx, sp.kind, sp.x, sp.y, g.size * sp.scale, false, sp.alpha);
          }}
        />
        <Particles ref={(h) => (particles = h)} />
        <Show when={() => over() === 'lost'}>
          <View testID='lost' style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, backgroundColor: 'rgba(20,12,6,0.78)' }}>
            <T kind='title' style={{ color: '#ffffff', fontSize: 26 }}>{tr('play.full', 'The tray is full')}</T>
            {config.revive && !state().revived && (
              <GameButton testID='lost-revive' main icon={icons.shareNodes} title={tr('play.revive', 'Share to keep going')} onPress={() => void keepGoing()} style={{ minWidth: 240 }} />
            )}
            <GameButton testID='lost-again' icon={icons.rotateCcw} title={tr('play.again', 'Try again')} onPress={restart} style={{ minWidth: 240 }} />
          </View>
        </Show>
      </View>
      <View style={{ paddingTop: 4, paddingBottom: 16 }}>
        <GameTools
          testID='tool'
          items={[
            { key: 'undo', icon: icons.undo, label: tr('play.undo', 'Undo'), count: () => left('undo'), disabled: () => !left('undo') || !undo(state()), onPress: () => use(left('undo') > 0 ? undo(state()) : null) },
            { key: 'shuffle', icon: icons.shuffle, label: tr('play.shuffle', 'Shuffle'), count: () => left('shuffle'), disabled: () => !left('shuffle'), onPress: () => use(left('shuffle') > 0 ? shuffle(state(), random) : null, 'bonus') },
            { key: 'aside', icon: icons.arrowUpToLine, label: tr('play.aside', 'Move out'), count: () => left('aside'), disabled: () => !left('aside') || !state().tray.length, onPress: () => use(left('aside') > 0 ? putAside(state()) : null) },
            { key: 'restart', icon: icons.rotateCcw, label: tr('play.restart', 'Restart'), onPress: restart },
          ]}
        />
      </View>
    </GamePage>
  );
};

/** the tile under a point: what is aside, then the board from the top layer down (a covered one too: it says no) */
export const hitTest = (s: State, g: Geometry, x: number, y: number): number | null => {
  const inside = (m: { x: number; y: number }, size: number) => Math.abs(x - m.x) <= size / 2 && Math.abs(y - m.y) <= size / 2;
  for (let i = s.aside.length - 1; i >= 0; i--) if (inside(g.aside(i, s.aside.length), g.slot * 0.86)) return s.aside[i].id;
  const board = [...s.board].sort((a, b) => b.z - a.z || b.y - a.y);
  for (const t of board) if (inside(g.board(t), g.size)) return t.id;
  return null;
};

/** the middle of a tile on the canvas, wherever it is (for the test) */
export const centerOf = (s: State, g: Geometry, id: number) => {
  const a = s.aside.findIndex((t) => t.id === id);
  if (a >= 0) return g.aside(a, s.aside.length);
  const b = s.board.find((t) => t.id === id);
  return b ? g.board(b) : null;
};

export const isDailyDone = (day = today()) => dailyDone().includes(day);
