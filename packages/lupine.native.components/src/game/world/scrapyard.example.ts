import type { Move, Theme } from './index';

// A second theme, as small as one can be: broken robots in a scrapyard instead of animals in a forest. Only tests use it:
// it shows that nothing of a game is in the engine. Two zones, two kinds, a boss, two tools, a suit, seven goals.

const swing = (wind: number, hit: number, rest: number, power: number, more: Partial<Move> = {}): Move => ({ wind, hit, rest, reach: 62, arc: 0.3, power, stop: 2, push: 6, daze: 8, ...more });
const ground = { base: 'rust', moist: 'oil', dry: 'gravel', road: 'asphalt', shore: 'gravel', water: 'acid' };
const whole = { cut: 1, blunt: 1, pierce: 1 };
export const scrapyard: Theme = {
  plan: {
    columns: 2, rows: 1, zone: 96,
    grounds: [{ id: 'rust', walk: 1 }, { id: 'oil', walk: 0.8 }, { id: 'gravel', walk: 1 }, { id: 'asphalt', walk: 1.05 }, { id: 'acid', walk: 0.6, deep: true }],
    props: [
      { id: 'tyres', r: 12, gives: { rubber: [1, 2] }, hits: 2, back: 6000 },
      { id: 'wreck', r: 16, gives: { plate: [1, 2], screw: [0, 1] }, hits: 3, tool: 'wrench', back: 6000 },
      { id: 'cable', r: 0, gives: { wire: [1, 2] }, hits: 1, back: 6000 },
    ],
    zones: [
      { id: 'gate yard', at: [0, 0], ground, water: 0.1, high: 0.2, growths: [{ id: 'tyres', chance: 0.02 }, { id: 'wreck', chance: 0.02 }, { id: 'cable', chance: 0.03 }], places: [{ id: 'locker', n: 1, r: 4 }] },
      { id: 'press hall', at: [1, 0], ground, water: 0.2, high: 0.2, growths: [{ id: 'wreck', chance: 0.03, groups: 0.5 }, { id: 'cable', chance: 0.02 }], places: [] },
    ],
  },
  items: [
    { id: 'rubber', kind: 'stuff', tier: 1 }, { id: 'plate', kind: 'stuff', tier: 1 }, { id: 'screw', kind: 'stuff', tier: 1 }, { id: 'wire', kind: 'stuff', tier: 1 }, { id: 'motor', kind: 'stuff', tier: 1 }, { id: 'core', kind: 'stuff', tier: 2 },
    { id: 'battery', kind: 'food', tier: 1, eat: { heal: 40 } },
    { id: 'wrench', kind: 'weapon', tier: 1, cls: 'wrench', power: 11 }, { id: 'bigwrench', kind: 'weapon', tier: 2, cls: 'wrench', power: 19 },
    { id: 'overall', kind: 'wear', tier: 1, slot: 'body', guard: 6, set: 'yard' }, { id: 'helmet', kind: 'wear', tier: 1, slot: 'head', guard: 5, set: 'yard' },
  ],
  recipes: [
    { id: 'bigwrench', needs: { plate: 4, motor: 1 }, at: 'press', level: 1 }, { id: 'helmet', needs: { plate: 2, rubber: 1 }, at: 'press', level: 1 }, { id: 'battery', n: 2, needs: { wire: 2 }, at: 'press', level: 1 },
  ],
  classes: [{ id: 'wrench', harm: 'blunt', charge: 18, moves: [swing(4, 3, 8, 1), swing(4, 3, 8, 1), swing(7, 3, 12, 1.6)], heavy: swing(5, 4, 16, 2.6, { push: 16, daze: 24, stop: 4 }) }],
  states: [{ id: 'shock', hurts: 0.2, slow: 0.7 }],
  beasts: [
    {
      id: 'sweeper', tier: 1, hp: 70, walk: 1.1, run: 3, turn: 0.12, r: 14, long: 30, pause: 50, daze: 60, drops: { motor: [1, 1], wire: [1, 2] },
      parts: [{ id: 'brush', at: 12, r: 10, hp: 0.4, soft: whole, drops: { screw: [1, 1] } }, { id: 'case', at: -4, r: 14, soft: whole }],
      blows: [{ id: 'brush', shape: 'bite', min: 0, max: 60, wind: 18, hit: 4, rest: 20, reach: 34, wide: 26, power: 9 }],
      mind: { hunts: true, brave: 0.7, social: 0.5, shy: 0.1, sight: 240, range: 320 },
    },
    {
      id: 'crusher', tier: 2, hp: 400, walk: 0.9, run: 2.6, turn: 0.07, r: 26, long: 60, pause: 44, daze: 160, drops: { plate: [2, 3] },
      parts: [{ id: 'jaw', at: 26, r: 18, hp: 0.3, soft: whole, drops: { plate: [1, 2] } }, { id: 'tank', at: -10, r: 24, soft: { cut: 0.6, blunt: 1.2, pierce: 1 } }],
      blows: [
        { id: 'jaw', shape: 'bite', min: 0, max: 90, wind: 22, hit: 5, rest: 26, reach: 52, wide: 34, power: 16 },
        { id: 'run', shape: 'charge', min: 90, max: 420, wind: 28, hit: 26, rest: 34, reach: 320, wide: 34, power: 20, cool: 160 },
        { id: 'sparks', shape: 'stomp', min: 0, max: 130, wind: 26, hit: 4, rest: 30, reach: 110, wide: 110, power: 14, does: { shock: [60, 0.2] }, cool: 200 },
      ],
      mind: { hunts: true, brave: 1, social: 0, shy: 0, sight: 300, range: 400 },
    },
  ],
  herds: [[{ beast: 'sweeper', n: [1, 2], count: 6 }], [{ beast: 'sweeper', n: [2, 3], count: 4 }, { beast: 'crusher', n: [1, 1], count: 2 }]],
  bosses: [{ beast: 'crusher', zone: 0, hp: 700, power: 14, size: 1.4, blows: [], drops: { core: [1, 1] } }],
  buildings: [{ id: 'press', levels: [{ plate: 2, wire: 1 }] }],
  goals: [
    { id: 'plates', zone: 0, aim: { kind: 'gather', item: 'plate', n: 4 } },
    { id: 'press', zone: 0, aim: { kind: 'build', id: 'press', level: 1 } },
    { id: 'first', zone: 0, aim: { kind: 'hunt', beast: 'sweeper', n: 2 }, gives: { battery: 2 } },
    { id: 'helmet', zone: 0, aim: { kind: 'make', item: 'helmet' } },
    { id: 'tool', zone: 0, aim: { kind: 'make', item: 'bigwrench' } },
    { id: 'crusher', zone: 0, aim: { kind: 'beat', boss: 0 } },
    { id: 'hall', zone: 1, aim: { kind: 'find', place: 'camp', zone: 1 } },
  ],
  chests: { locker: [{ battery: 3 }] },
  start: { wear: { body: 'overall' }, belt: ['wrench'], bag: { battery: 2 } },
  slots: ['head', 'body'],
  sets: { yard: [2, ['speed', 0.06]] },
  player: { hp: 100, wind: 100, run: 3.6, bag: 30 },
  day: 9000,
};
