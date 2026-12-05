import { appState, createAudioContext, decodeFile } from 'lupine.native.core';
import { Accessor, createEffect, createRoot } from 'lupine.core';

// The sounds of the Lupine games, made while they play; and files.

// Web Audio: its types are part of the DOM's, which apps don't have
type Context = any;
type Node = any;

/** One tone: frequency from -> to, volume, start, length in seconds, length of the attack, and a low pass that closes. */
interface Voice {
  wave: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise';
  from: number;
  to?: number;
  volume: number;
  at?: number;
  length: number;
  attack?: number;
  end?: number;
  filter?: number[];
  /** of the glide, default: length */
  glide?: number;
}
const each = (list: number[], voice: (f: number, i: number) => Voice) => list.map(voice);

const voices: { [name: string]: Voice[] } = {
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
  bonus: [659.25, 830.61, 987.77, 1318.51, 1661.22].flatMap((f, i): Voice[] => [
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

const playVoice = (ctx: Context, out: Node, v: Voice, rate: number) => {
  const start = ctx.currentTime + (v.at ?? 0);
  const end = start + v.length;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, start);
  env.gain.linearRampToValueAtTime(v.volume, start + (v.attack ?? 0.01));
  env.gain.exponentialRampToValueAtTime(v.end ?? 0.001, end);
  env.connect(out);
  let target: Node = env;
  if (v.filter) {
    const filter = ctx.createBiquadFilter();
    filter.type = v.wave === 'noise' ? 'bandpass' : 'lowpass';
    const [first, second, at, third] = v.filter;
    filter.frequency.setValueAtTime(first, start);
    filter.frequency.exponentialRampToValueAtTime(second, at ? start + at : end);
    if (third) filter.frequency.exponentialRampToValueAtTime(third, end);
    filter.connect(env);
    target = filter;
  }
  if (v.wave === 'noise') {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * v.length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.connect(target);
    noise.start(start);
    noise.stop(end);
    return;
  }
  const osc = ctx.createOscillator();
  osc.type = v.wave;
  osc.frequency.setValueAtTime(v.from * rate, start);
  if (v.to) osc.frequency.exponentialRampToValueAtTime(v.to * rate, start + (v.glide ?? v.length));
  osc.connect(target);
  osc.start(start);
  osc.stop(end);
};

/**
 * play('click'), or one of `files` (name -> address, up to 4 at the same time). The sound device is opened with the first
 * sound, and closed while the app is behind. Without one nothing happens.
 */
export const createSounds = (o: { enabled?: Accessor<boolean>; files?: { [name: string]: string }; volume?: number } = {}) => {
  let ctx: Context | null | undefined;
  let out: Node;
  const buffers: { [name: string]: any } = {};
  const playing: { [name: string]: Node[] } = {};
  const context = (): Context | null => {
    if (ctx !== undefined) return ctx;
    const made = (ctx = createAudioContext({ ambient: true }) || null);
    if (!made) return null;
    out = made.createGain();
    out.gain.value = o.volume ?? 0.7;
    const limiter = made.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 6;
    out.connect(limiter);
    limiter.connect(made.destination);
    createRoot(() =>
      createEffect(() => {
        if (appState() === 'active') made.resume().catch(() => {});
        else made.suspend().catch(() => {});
      })
    );
    return made;
  };
  const load = async (name: string) => {
    const c = context();
    if (c && !buffers[name]) buffers[name] = await decodeFile(c, o.files![name]);
  };
  return {
    /** for music: the same device */
    context,
    /** before the first time, so that it is there at once */
    preload: (names = Object.keys(o.files || {})) => Promise.all(names.map((n) => load(n).catch(() => {}))),
    play: (name: SoundName | (string & {}), p: { rate?: number; volume?: number; pan?: number } = {}) => {
      if (o.enabled && !o.enabled()) return;
      const c = context();
      if (!c) return;
      if (c.state === 'suspended') c.resume().catch(() => {});
      let target: Node = out;
      const put = (node: Node) => {
        node.connect(target);
        target = node;
      };
      if (p.volume !== undefined) {
        const gain = c.createGain();
        gain.gain.value = p.volume;
        put(gain);
      }
      if (p.pan) {
        const pan = c.createStereoPanner();
        pan.pan.value = p.pan;
        put(pan);
      }
      if (!o.files?.[name]) return (voices[name] || []).forEach((v) => playVoice(c, target, v, p.rate ?? 1));
      if (!buffers[name]) return void load(name).catch(() => {});
      const list = (playing[name] = playing[name] || []);
      if (list.length >= 4) list.shift()!.stop();
      const source = c.createBufferSource();
      source.buffer = buffers[name];
      source.playbackRate.value = p.rate ?? 1;
      source.connect(target);
      source.onended = () => {
        if (list.includes(source)) list.splice(list.indexOf(source), 1);
      };
      list.push(source);
      source.start();
    },
  };
};
export type Sounds = ReturnType<typeof createSounds>;
