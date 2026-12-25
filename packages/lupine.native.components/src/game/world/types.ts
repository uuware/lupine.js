import type { Bag, Item, Recipe, Wear } from './items';
import type { LandPlan } from './land';
import type { Wish } from './minds';

// A theme: everything that makes one game of the family, as data. And the state of a world: plain numbers and lists, so it
// can be stored, sent and compared.

export type Harm = 'cut' | 'blunt' | 'pierce';
/** Poison, fire and so on: what a state does while it lasts. */
export interface StateKind {
  id: string;
  /** part of the power that hurts every half second */
  hurts?: number;
  /** speed times this */
  slow?: number;
  /** breath comes back slower */
  tires?: boolean;
}
/** one swing of a weapon; steps are 1/30 second */
export interface Move {
  wind: number;
  hit: number;
  rest: number;
  /** units in front, cosine of half its angle */
  reach: number;
  arc: number;
  power: number;
  /** a step to the front */
  step?: number;
  push?: number;
  /** both stand still for so many steps when it hits */
  stop?: number;
  /** how much it shakes the other one */
  daze?: number;
  shot?: { speed: number; life: number; r: number; through?: boolean; blast?: number; lob?: boolean; n?: number };
}
export interface WeaponClass {
  id: string;
  harm: Harm;
  moves: readonly Move[];
  /** held and let go; after `charge` steps it is full */
  heavy: Move;
  charge: number;
  /** breath of a heavy one */
  wind?: number;
  /** one walks this fast while holding it */
  pace?: number;
  /** on a mount: so much of its power goes into the mount's charge */
  rides?: number;
}
/** one attack of an animal */
export interface Blow {
  id: string;
  /** bite: a disc in front · sweep: around it, or behind (dir) · stomp: around it · charge: it runs in a line · leap: it jumps to where one stood · spit: shots · breath: a cone that lasts · call: help, or fear */
  shape: 'bite' | 'sweep' | 'stomp' | 'charge' | 'leap' | 'spit' | 'breath' | 'call';
  min: number;
  max: number;
  wind: number;
  hit: number;
  rest: number;
  reach: number;
  wide: number;
  power: number;
  push?: number;
  /** poison, fire …: [steps, power] */
  does?: { [state: string]: readonly [number, number] };
  /** what kind of harm it is besides blows: clothes resist it */
  kind?: string;
  dir?: 'front' | 'back' | 'round';
  /** only while this part is whole */
  part?: string;
  /** bosses: from this stage on (1, 2, 3) */
  stage?: number;
  often?: number;
  /** shots, or helpers that come */
  n?: number;
  calls?: string;
  /** steps until it can do it again */
  cool?: number;
  /** what remains on the ground: a state, its size, its time */
  leaves?: { id: string; r: number; steps: number };
}
export interface Part {
  id: string;
  /** where it is: in front of the middle, and how large */
  at: number;
  r: number;
  /** health of the part, as a part of the whole; without: it doesn't break */
  hp?: number;
  /** how much of each harm arrives */
  soft: { [h in Harm]: number };
  drops?: { [item: string]: [number, number] };
}
export interface BeastKind {
  id: string;
  tier: number;
  hp: number;
  /** units in a step: walking, running */
  walk: number;
  run: number;
  turn: number;
  /** where one bumps into it */
  r: number;
  long: number;
  parts: readonly Part[];
  blows: readonly Blow[];
  /** steps between two attacks */
  pause: number;
  /** so much shaking and it falls */
  daze: number;
  drops: { [item: string]: [number, number] };
  mind: { hunts?: boolean; brave: number; social: number; shy: number; sight: number; range: number; night?: boolean; /** how fast it understands: 0 dull to 1 clever, 0.5 */ wit?: number };
  flies?: boolean;
  swims?: boolean;
  /** what it eats out of a hand, and what it can do for its rider */
  likes?: string;
  ride?: { run: number; can?: string; bag?: number };
}
export interface BossKind {
  beast: string;
  zone: number;
  hp: number;
  power: number;
  size: number;
  /** more or other attacks than its kind has */
  blows: readonly Blow[];
  drops: { [item: string]: [number, number] };
}
/** The lord of a region: too strong for whoever meets it first. It goes its round, sees, comes after one, and can be shaken off. */
export interface LordKind {
  beast: string;
  zone: number;
  hp: number;
  power: number;
  size: number;
  /** how far it sees ahead (units); less to the side and behind */
  sees: number;
  /** units in a step while it is after somebody: a little faster than one walks */
  run: number;
  /** steps that it runs, and that it needs to get its breath again */
  chase: number;
  breath: number;
  /** more or other attacks than its kind has */
  blows?: readonly Blow[];
  drops: { [item: string]: [number, number] };
  /** what it loses when it has to give up, some times */
  sheds?: string;
}
export interface Building {
  id: string;
  levels: readonly Bag[];
  /** so much more fits into the bag with each level */
  room?: number;
}
export type Aim =
  | { kind: 'make'; item: string }
  | { kind: 'build'; id: string; level: number }
  | { kind: 'hunt'; beast: string; n: number }
  | { kind: 'elder'; beast: string }
  | { kind: 'break'; beast: string; part: string; n: number }
  | { kind: 'gather'; item: string; n: number }
  | { kind: 'find'; place: string; zone: number }
  | { kind: 'tame'; beast?: string }
  | { kind: 'beat'; boss: number };
export interface Goal {
  id: string;
  zone: number;
  aim: Aim;
  gives?: Bag;
}
export interface Theme {
  plan: LandPlan;
  items: readonly Item[];
  recipes: readonly Recipe[];
  classes: readonly WeaponClass[];
  states: readonly StateKind[];
  beasts: readonly BeastKind[];
  /** by zone */
  herds: readonly (readonly { beast: string; n: readonly [number, number]; count: number; night?: boolean; elder?: boolean }[])[];
  bosses: readonly BossKind[];
  /** one for a region, or none */
  lords?: readonly LordKind[];
  /** what a lord runs after when somebody throws it */
  bait?: string;
  /** who begins meets the first lord once this goal is half done; it doesn't kill him then */
  meets?: { goal: string; zone: number };
  buildings: readonly Building[];
  goals: readonly Goal[];
  /** more herds than in the tables, for a wide land (1) */
  plenty?: number;
  /** nobody walks longer than so many steps without meeting something: animals cross the way */
  calm?: number;
  /** what lies in a chest at a kind of place, by zone; `cache`: in the second and third of a kind */
  chests?: { [place: string]: readonly Bag[] };
  /** kinds of places without a chest that one lights (one can travel there) or climbs (one sees far) */
  fires?: string;
  towers?: string;
  /** abilities that come with a building: at which level */
  abilities?: { [ability: string]: readonly [string, number] };
  start: { wear: Wear; belt: string[]; bag: Bag; stash?: Bag };
  slots: readonly string[];
  /** perk of a set: how many parts, what */
  sets: { [set: string]: readonly [number, readonly [string, number]] };
  player: { hp: number; wind: number; run: number; bag: number };
  /** steps of a day */
  day: number;
}

export interface Command {
  /** where to: -1 to 1 */
  x: number;
  y: number;
  /** the button of the weapon is down: he hits on and on */
  hit?: boolean;
  /** the button of the strong blow: held it gathers strength, let go it strikes */
  heavy?: boolean;
  /** pressed just now */
  roll?: boolean;
  /** the hand: pick, ride, light a fire */
  act?: boolean;
  /** aiming by hand */
  ax?: number;
  ay?: number;
  /** what isn't a movement: make, wear, eat … */
  do?: readonly (readonly (string | number)[])[];
}
export type Act = 'go' | 'wind' | 'hit' | 'rest' | 'roll' | 'hurt' | 'hold' | 'down' | 'gather';
export interface Player {
  id: number;
  x: number;
  y: number;
  /** a step before, for the drawing */
  px: number;
  py: number;
  hx: number;
  hy: number;
  hp: number;
  breath: number;
  act: Act;
  t: number;
  /** which swing it is; -1: the heavy one */
  move: number;
  /** a tap that came too early is kept for a moment */
  soon: number;
  held: number;
  /** the button has been let go: so many steps until he does something by himself again; `stays`: so many steps he still has to walk before he picks things up by himself */
  ease?: number;
  stays?: number;
  /** this blow was his own idea, no button was pressed */
  self?: boolean;
  safe: number;
  freeze: number;
  ax: number;
  ay: number;
  belt: string[];
  hand: number;
  wear: Wear;
  /** levels of what has been made better */
  level: { [item: string]: number };
  bag: Bag;
  stash: Bag;
  own: string[];
  can: { [ability: string]: number };
  states: { [id: string]: number[] };
  food: { id: string; left: number } | null;
  helps: { [id: string]: number };
  mount: number;
  /** a prop that is worked on: its key, hits so far */
  work: number;
  works: number;
  /** how far this blow carries him forward */
  lunge?: number;
  moved: number;
  room: number;
  /** used in this fight */
  ups: number;
  adUps: number;
  dead: number;
  /** the step of the last meal; steps since it was hurt */
  fed: number;
  calm: number;
  /** steps since the last animal, place or fight was near */
  alone: number;
  /** steps that he has sat still in the green: from LOW on nobody sees him from afar */
  low?: number;
  /** how fast he goes, units in a step */
  vx: number;
  vy: number;
}
export interface Beast {
  id: number;
  kind: string;
  herd: string;
  n: number;
  x: number;
  y: number;
  px: number;
  py: number;
  hx: number;
  hy: number;
  hp: number;
  most: number;
  part: number[];
  act: 'go' | 'wind' | 'hit' | 'rest' | 'hurt' | 'down' | 'die';
  t: number;
  blow: number;
  ax: number;
  ay: number;
  cool: number;
  cools: number[];
  dazed: number;
  want: Wish;
  think: number;
  gx: number;
  gy: number;
  way: number[];
  stuck: number;
  hunger: number;
  thirst: number;
  tired: number;
  fear: number;
  anger: number;
  /** steps that somebody stands right beside it */
  nerve?: number;
  /** -1 to 1: every one is a little different */
  nature: number;
  foe: number;
  hx0: number;
  hy0: number;
  states: { [id: string]: number[] };
  freeze: number;
  /** pushed by a blow: it slides this far, less every step */
  kx: number;
  ky: number;
  /** boss: its number + 1 */
  boss: number;
  stage: number;
  size: number;
  power: number;
  trust: number;
  fed: number;
  owner: number;
  speed: number;
  /** its own run: it doesn't stop at once */
  v: number;
  young: number;
  /** 1: the oldest of its kind */
  elder: number;
}
export interface Shot {
  id: number;
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  left: number;
  whole: number;
  r: number;
  power: number;
  /** of a player: his number; of a beast: -1 - its id */
  from: number;
  item: string;
  state: string;
  blast: number;
  lob: number;
  through: number;
  daze: number;
  hits: number[];
  full: number;
}
export interface Drop {
  id: number;
  x: number;
  y: number;
  item: string;
  n: number;
  t: number;
  /** who gets it */
  to: number;
}
/** something on the ground for a while: a trap, a cloud, a sack */
export interface Mark {
  id: number;
  kind: string;
  x: number;
  y: number;
  r: number;
  left: number;
  whole: number;
  from: number;
  power: number;
  bag?: Bag;
}
export interface Fight {
  boss: number;
  beast: number;
  t: number;
  downs: number;
}
/** where a lord is and what it is up to; `at`: the place of its round it goes to, `hurt`: what is left of its health, `calm`: the step until which it leaves everybody alone */
export interface LordState {
  x: number;
  y: number;
  at: number;
  wait: number;
  /** its animal while somebody is near, or 0 */
  beast: number;
  hurt: number;
  known: number;
  beaten: number;
  mood: 'come' | 'walk' | 'chase' | 'breath' | 'seek' | 'eat' | 'brawl';
  t: number;
  /** where it saw somebody last */
  lx: number;
  ly: number;
  met: number;
  calm: number;
  stuck?: number;
  /** the first meeting: it frightens and doesn't kill */
  gentle?: number;
  /** what it has lost already */
  shed?: number;
}
export interface Rules {
  /** story: goals and gates · free: all is open · arena: one fight after the other */
  mode: 'story' | 'free' | 'arena';
  /** false: nobody attacks first */
  hostile: boolean;
  /** 1: as usual */
  hard: number;
  raids: boolean;
}
export interface WorldState {
  version: 1;
  seed: number;
  dice: number;
  step: number;
  /** time of the day in steps */
  time: number;
  next: number;
  rules: Rules;
  players: Player[];
  beasts: Beast[];
  shots: Shot[];
  drops: Drop[];
  marks: Mark[];
  /** what has been taken away: until which step (0: for ever) */
  gone: { [prop: string]: number };
  /** hurt: what a leader still has of its health when one meets it again the same day */
  herds: { [id: string]: { dead: number; back: number; hurt?: number } };
  /** camps that have been lit, by zone */
  camps: number[];
  build: { [id: string]: number };
  gates: number[];
  beaten: number[];
  goal: number;
  tally: { [what: string]: number };
  found: string[];
  /** where somebody has been: a bit for each chunk, 30 in a number */
  seen: number[];
  fight: Fight | null;
  raid: number;
  /** the tally of the goal when it began */
  since: number;
  /** fights one after the other: which bosses, how many are done, steps so far */
  arena: { list: number[]; at: number; t: number; wait: number } | null;
  over: '' | 'won' | 'lost';
  /** by region; worlds that were stored before there were lords get them on their way */
  lords?: { [zone: number]: LordState };
}
/** what has happened in a step, for eyes and ears */
export interface Happening {
  k: string;
  x: number;
  y: number;
  id?: number;
  n?: number;
  a?: string;
  b?: string;
  hx?: number;
  hy?: number;
}
