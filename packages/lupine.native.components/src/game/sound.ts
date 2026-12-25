import type { Accessor } from 'lupine.core';
import { createSounds as createToneSounds, Tone, ToneSounds } from './audio';

// The sounds that the Lupine games have in common, over those that a game describes.

const each = (list: number[], voice: (f: number, i: number) => Tone) => list.map(voice);

const tones: ToneSounds = {
  click: [{ wave: 'sine', from: 700, to: 200, glide: 0.04, volume: 0.4, length: 0.08, end: 0.01 }],
  tick: [{ wave: 'square', from: 880, volume: 0.15, length: 0.08, attack: 0.005 }],
  connect: each([880, 1318.51], (from, i) => ({ wave: 'sine', from, volume: 0.12, at: i * 0.03, length: 0.25 })),
  win: [
    ...each([261.63, 329.63, 392, 523.25], (from) => ({ wave: 'sawtooth', from, volume: 0.12, length: 0.3, attack: 0.03, filter: [600, 4000, 0.05, 100] })),
    ...each([523.25, 1046.5], (from, i) => ({ wave: 'sine', from, volume: 0.15, at: i * 0.04, length: 0.2 })),
  ],
  stop: each([150, 212.13], (from) => ({ wave: 'sawtooth', from, volume: 0.2, length: 0.15, attack: 0.02, end: 0.01, filter: [2000, 300] })),
  attack: [{ wave: 'noise', from: 1, volume: 0.6, length: 0.25, attack: 0.1, end: 0.01, filter: [300, 2500, 0.1, 400] }],
  fail: each([300, 250, 200, 150], (from, i) => ({ wave: 'sawtooth', from, to: from * 0.6, volume: 0.2, at: i * 0.2, length: 1, attack: 0.05, end: 0.01, filter: [1500, 100] })),
  bonus: [659.25, 830.61, 987.77, 1318.51, 1661.22].flatMap((f, i): Tone[] => [
    { wave: 'sine', from: f, volume: 0.16, at: i * 0.045, length: 0.32 },
    { wave: 'triangle', from: f * 2, volume: 0.16, at: i * 0.045, length: 0.32 },
  ]),
  gameover: [
    ...each([196, 261.63, 311.13, 392], (from) => ({ wave: 'sawtooth', from, to: from * 0.78, volume: 0.12, length: 0.35, attack: 0.02, filter: [3200, 100] })),
    ...each([587.33, 523.25, 466.16, 392], (from, i) => ({ wave: 'sine', from, to: from * 0.92, volume: 0.13, at: i * 0.055, length: 0.22 })),
    { wave: 'sine', from: 120, to: 36, volume: 0.16, at: 0.12, length: 0.25, attack: 0.02 },
  ],
};
export type SoundName = 'click' | 'tick' | 'connect' | 'win' | 'stop' | 'attack' | 'fail' | 'bonus' | 'gameover';

/** play('click'), a sound of `tones`, or one of `files` (name -> address): see createSounds of ./audio. */
export const createSounds = (o: { enabled?: Accessor<boolean>; files?: { [name: string]: string }; tones?: ToneSounds; volume?: number } = {}) => {
  const sounds = createToneSounds({ ...o, tones: { ...tones, ...o.tones } });
  return { ...sounds, play: (name: SoundName | (string & {}), p?: Parameters<typeof sounds.play>[1]) => sounds.play(name, p) };
};
export type Sounds = ReturnType<typeof createSounds>;
