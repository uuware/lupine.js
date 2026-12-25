import type { Hide } from './feed';
import type * as THREE from 'three';

// What a world looks like in three dimensions, as data. The rules count in units, the picture in metres.

/** a body that somebody else makes: an animal, a player. One unit is a metre, it looks along +z and stands on y = 0. */
/** what makes a picture of a body */
export interface Body {
  object: THREE.Object3D;
  play(action: string, o?: { speed?: number; seconds?: number }): void;
  update(dt: number, turn: number, speed: number): void;
  at(part: any): THREE.Vector3;
  breakPart(part: string): void;
  flash(colour: THREE.ColorRepresentation, seconds: number): void;
  dispose(): void;
  /** the feet that touched the ground during the last update, and where */
  landed?: { n: number; at: readonly THREE.Vector3[] };
  /** metres a second at which it walks, trots and runs as it is made for */
  pace?: { walk: number; trot?: number; run: number };
  /** it does only this from now on, nothing by chance: how long a turn takes, how far it goes, and in how many pictures it is recorded */
  loop?(action: string, speed: number): { seconds: number; metres: number; frames: number } | undefined;
  /** seconds an action takes if nothing else is asked for; 0 if it doesn't know it */
  lasts?(action: string): number;
  /** 0 to 1: how much it spares a leg */
  limp?(much: number): void;
}
export interface PlayerBody extends Body {
  wear(armour: string, weapon: string): void;
}
/** One kind of ground. */
export interface GroundLook3 {
  /** its color on the map */
  map?: number;
  /** its picture among the layers */
  layer: number;
  /** times its colors */
  tint: number;
  /** 0 shines, 1 is dull */
  rough?: number;
  /** metres that the picture covers */
  size?: number;
  /** what grows on it: part of the places, and which of the covers (several: mixed) */
  cover?: number;
  covers?: readonly number[];
}
/** small plants that stand everywhere, as one card: left, top, right, bottom on the sheet of leaves, metres */
export interface Cover {
  rect: readonly [number, number, number, number];
  wide: number;
  high: number;
  tint: number;
}
/** what stands for a prop, or only for the eye */
export interface ThingLook {
  /** one of these, by its number */
  shapes: readonly string[];
  size?: number;
  /** a little larger or smaller */
  vary?: number;
  tint?: number;
  /** a second color between which they differ */
  tint2?: number;
  /** it shines at night in this color */
  glow?: number;
  /** what flies when one works on it */
  chips?: number;
  leaves?: number;
  /** darkens the ground around it, metres */
  shade?: number;
}
export interface Decor extends ThingLook {
  /** part of the tiles */
  chance: number;
  /** on: walkable land, high land, the edge between them */
  on: 'low' | 'high' | 'edge';
  grounds?: readonly string[];
}
export interface ZoneLook3 {
  /** the color of its high land on the map */
  map?: number;
  sun: number;
  /** strength of the sun, of the sky */
  power: number;
  sky: number;
  bounce: number;
  /** where the sun stands: x, y, z */
  from?: readonly [number, number, number];
  fog: number;
  rim: number;
  /** how bright the picture is made, 1.3 */
  gain?: number;
  /** light from everywhere, also in the shade, 2.6 */
  air?: number;
  /** night is a colour, not blackness: everything stays readable */
  night: { sun: number; power: number; sky: number; bounce: number; fog: number; rim: number; gain?: number; air?: number };
  water: { shallow: number; deep: number; glow?: number; shine: number };
  cliff: { layer: number; tint: number };
  /** how high the high land is, metres */
  lift: number;
  motes?: { cell: string; color: number; size: number; n: number; glow: number; speed: readonly [number, number, number]; night?: number };
  decor: readonly Decor[];
}
export interface WeaponLook {
  /** colors of its trail: the edge and the middle */
  color: number;
  core: number;
  way: string;
}
export interface Look3 {
  /** units of the rules that are one metre */
  metre: number;
  layers: number;
  grounds: { [id: string]: GroundLook3 };
  covers: readonly Cover[];
  props: { [id: string]: ThingLook };
  zones: readonly ZoneLook3[];
  cells: { [name: string]: number };
  shapes: { [id: string]: readonly [number, number, number, number] };
  shapeData: string;
  body: (kind: string, boss: number, elder: boolean) => Body;
  player: () => PlayerBody;
  /** shapes that throw no shadow: low ones */
  flat?: readonly string[];
  /** the uniform by which bodies light up when they are hit (vec4: color, how much) */
  hit?: string;
  /** what a player wears: the armour set and the weapon */
  dress: (item: string, look: string) => readonly [string, string];
  /** by the class of a weapon, and by an item for those of their own */
  weapons: { [id: string]: WeaponLook };
  /** which of its two attacks a kind uses for a blow */
  attack: (shape: string, dir: string) => 'attack' | 'attack2';
  states: { [id: string]: number };
  threat: number;
  own: number;
  /** a drop: the color of its light, 0: only a glimmer */
  drop: (item: string) => { color: number; beam: number };
  shots: { [id: string]: { cell?: string; color: number; size: number; tail?: string } };
  marks: { [kind: string]: { color?: number; cloud?: boolean } };
  /** builds what stands in camps and at places; x, y in metres from the middle */
  site: (id: string, o: { zone: number; found: boolean; build: { [id: string]: number }; lit: boolean }) => readonly SitePart[];
  /** the pictures on the bodies: they go to the graphics card in pieces */
  hides?: readonly Hide[];
  /** unpacks a kind of body in small steps, before the first one is made */
  prepare?: (kind: string) => Generator<void>;
  /** gives back the memory of all kinds but these; none of the others is alive */
  free?: (keep: string[]) => void;
  /** kinds that stand for all sorts of materials: their shaders are made while the page opens */
  sorts?: readonly string[];
  /** what sites are made of: it is built while the page opens, and not on the way */
  warm?: readonly (() => THREE.Object3D)[];
  gate: readonly SitePart[];
}
export interface SitePart {
  /** a shape of the sheet, or a mesh that the look makes */
  shape?: string;
  mesh?: () => THREE.Object3D;
  x: number;
  z: number;
  y?: number;
  turn?: number;
  size?: number;
  tint?: number;
  /** burns here: color of the light, height */
  fire?: { color: number; high: number; size: number };
}
/** pictures that have been read; see readPictures */
export interface Pictures {
  color: Uint8Array;
  detail: Uint8Array;
  size: number;
  leavesColor: any;
  leavesDetail: any;
  effects: any;
}
