import { appState, createAudioContext, createOfflineAudioContext, decodeFile } from 'lupine.native.core';
import { Accessor, createEffect, createRoot, createSignal } from 'lupine.core';

// Sounds and music without files: a game describes its own. The package brings no sounds and no songs.

// Web Audio: its types are part of the DOM's, which apps don't have
type Context = any;
type Node = any;

/** One tone of a sound: frequency from -> to, volume, start, length in seconds, length of the attack, and a low pass that closes. */
export interface Tone {
  wave: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise';
  /** Hz; noise: any number */
  from: number;
  to?: number;
  volume: number;
  /** seconds after the start of the sound */
  at?: number;
  length: number;
  attack?: number;
  /** how loud it is at its end, default 0.001 */
  end?: number;
  /** Hz of the low pass (band pass for noise): from, to; or from, to, seconds until then, and to the end */
  filter?: number[];
  /** of the glide, default: length */
  glide?: number;
}
export type ToneSounds = { [name: string]: Tone[] };

// a buffer belongs to no context, only to a rate
const noises = new Map<number, any>();
/** Noise from start to end, from a place of its own in two seconds of it that are made once: random numbers for every drum and splash would hold up the game. */
const playNoise = (ctx: Context, out: Node, start: number, end: number) => {
  let buffer = noises.get(ctx.sampleRate);
  if (!buffer) {
    buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 2), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(ctx.sampleRate, buffer);
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  noise.connect(out);
  noise.start(start, Math.random() * 1.9);
  noise.stop(end);
};

/**
 * What was heard before is played from a buffer: a sound of many tones takes dozens of nodes, which costs a slow phone
 * 10 ms each time, and as much again when they are collected. `build` puts the sound into a context (from its time on);
 * it is rendered on a thread of its own, one at a time, a moment after it was asked for. Undefined: not there (yet).
 * With `most` seconds nothing more is added, except in place of what nobody has asked for in a minute.
 */
export const createRenders = (o: { most?: number; offline?: (seconds: number, rate: number) => any; wait?: number } = {}) => {
  const offline = o.offline ?? ((seconds: number, rate: number) => createOfflineAudioContext(1, Math.ceil(seconds * rate), rate));
  interface Entry { asked: number; seconds: number; used: number; buffer?: any; waiting?: boolean }
  const all = new Map<string, Entry>();
  const queue: (() => Promise<void>)[] = [];
  let busy = false, off = false, taken = 0;
  const next = () => {
    const job = queue.shift();
    if (!job) return void (busy = false);
    busy = true;
    // not in the frame in which it was played
    setTimeout(() => void job().then(next), o.wait ?? 120);
  };
  const room = (seconds: number) => {
    const most = o.most ?? 60;
    if (taken + seconds <= most) return true;
    const old = Date.now() - 60000;
    for (const [key, e] of all) {
      if (!e.buffer || e.used > old) continue;
      all.delete(key);
      taken -= e.seconds;
      if (taken + seconds <= most) return true;
    }
    return false;
  };
  return {
    /** after: how often it is asked for before it is worth it */
    get: (key: string, rate: number, seconds: number, build: (ctx: Context, out: Node) => void, after = 1): any => {
      let e = all.get(key);
      if (!e) {
        // a pitch by chance is never the same again
        if (all.size > 600) for (const [k, x] of all) if (!x.buffer && !x.waiting) all.delete(k);
        all.set(key, (e = { asked: 0, seconds, used: 0 }));
      }
      e.asked++;
      e.used = Date.now();
      if (e.buffer || off || e.waiting || e.asked < after || !room(seconds)) return e.buffer;
      const mine = e;
      mine.waiting = true;
      taken += seconds;
      queue.push(async () => {
        try {
          const ctx = offline(seconds, rate);
          build(ctx, ctx.destination);
          mine.buffer = await ctx.startRendering();
        } catch {
          // no such context here (mini programs): as before
          off = true;
          taken -= seconds;
        }
        mine.waiting = false;
      });
      if (!busy) next();
      return undefined;
    },
    seconds: () => taken,
  };
};
type Renders = ReturnType<typeof createRenders>;
const playBuffer = (c: Context, buffer: any, out: Node, at?: number) => {
  const source = c.createBufferSource();
  source.buffer = buffer;
  source.connect(out);
  source.start(at);
};

const playTone = (ctx: Context, out: Node, v: Tone, rate: number) => {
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
  if (v.wave === 'noise') return playNoise(ctx, target, start, end);
  const osc = ctx.createOscillator();
  osc.type = v.wave;
  osc.frequency.setValueAtTime(v.from * rate, start);
  if (v.to) osc.frequency.exponentialRampToValueAtTime(v.to * rate, start + (v.glide ?? v.length));
  osc.connect(target);
  osc.start(start);
  osc.stop(end);
};

/**
 * The sounds of a game: tones (made when they are first played) and files (name -> address, up to 4 of one at the same time).
 *   const sounds = createSounds({ tones: { pop: [{ wave: 'sine', from: 500, to: 900, volume: 0.3, length: 0.09 }] } });
 *   sounds.play('pop', { rate: 1.2 });
 * The sound device is opened with the first sound, and closed while the app is behind. Without one nothing happens.
 * device: that of other sounds (their context), instead of one more
 */
export const createSounds = (o: { enabled?: Accessor<boolean>; tones?: ToneSounds; files?: { [name: string]: string }; volume?: number; device?: () => Context | null } = {}) => {
  let ctx: Context | null | undefined;
  let out: Node;
  const buffers: { [name: string]: any } = {};
  const playing: { [name: string]: Node[] } = {};
  const renders = createRenders();
  const context = (): Context | null => {
    if (ctx !== undefined) return ctx;
    const made = (ctx = o.device ? o.device() : createAudioContext({ ambient: true }) || null);
    if (!made) return null;
    out = made.createGain();
    out.gain.value = o.volume ?? 0.7;
    const limiter = made.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 6;
    out.connect(limiter);
    limiter.connect(made.destination);
    // whoever has made it opens and closes it
    if (o.device) return made;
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
    /** rate: higher (2 is an octave) */
    play: (name: string, p: { rate?: number; volume?: number; pan?: number } = {}) => {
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
      if (!o.files?.[name]) {
        const tones = o.tones?.[name];
        if (!tones?.length) return;
        const rate = p.rate ?? 1;
        const build = (ctx: Context, to: Node) => tones.forEach((v) => playTone(ctx, to, v, rate));
        const made = renders.get(`${name}|${rate}`, c.sampleRate, Math.max(...tones.map((v) => (v.at ?? 0) + v.length)) + 0.02, build, rate === 1 ? 1 : 2);
        return made ? playBuffer(c, made, target) : build(c, target);
      }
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

// ---- music: the game writes the scores, this plays them

/** How a note sounds. */
export interface Instrument {
  /** partials: how loud the 1st, 2nd, 3rd … harmonic is (a wave of its own) */
  wave?: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise' | number[];
  /** seconds; sustain: 0 to 1 */
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  /** Hz: a low pass; twice: it moves from the first to the second during the decay */
  filter?: number | [number, number];
  /** a second voice, so many cents beside the first: wider */
  detune?: number;
  /** cents and times per second */
  vibrato?: [number, number];
  /** recorded notes instead of a wave: name of the note -> address of a file; those between them are played faster or slower */
  samples?: { [note: string]: string };
}
export interface Track {
  instrument: Instrument;
  /**
   * 'C4 E4:0.5 [C4 E4 G4]:2 -:1 F#3': a note and its beats (default 1), a chord, a rest. '|' may stand between bars;
   * '(… )x4' repeats. 'C4:1!0.5': half as loud. Drums: any note with an instrument of noise.
   */
  notes: string;
  volume?: number;
  /** -1 left, 1 right */
  pan?: number;
}
export interface Score {
  bpm: number;
  tracks: Track[];
  /** beats; default: the longest track. Shorter tracks begin again */
  length?: number;
  /** how often it is played; default for ever */
  times?: number;
  /** 0 to 0.5: the second half of each beat comes later */
  swing?: number;
}
export interface Note {
  /** in beats */
  at: number;
  length: number;
  /** Hz; more for a chord */
  pitches: number[];
  volume: number;
}

const steps: { [name: string]: number } = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'A4' -> 440, 'C#5', 'Bb3' */
export const noteFrequency = (name: string): number => {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return 440 * 2 ** ((steps[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12 - 9) / 12);
};
/** The notes of a track, and its length in beats. */
export const parseNotes = (text: string): { notes: Note[]; length: number } => {
  let open = text;
  // the innermost repeats first
  for (let more = true; more; ) {
    more = false;
    open = open.replace(/\(([^()]*)\)x(\d+)/g, (_, part, n) => {
      more = true;
      return ` ${`${part} `.repeat(Math.min(512, Number(n)))}`;
    });
  }
  const notes: Note[] = [];
  let at = 0;
  for (const m of open.matchAll(/(\[[^\]]*\]|[A-G][#b]?-?\d|-)(?::([\d.]+))?(?:!([\d.]+))?|(\S)/g)) {
    if (m[4] === '|') continue;
    if (m[4]) throw new Error(`notes: "${m[4]}" at ${m.index}`);
    const length = m[2] ? Number(m[2]) : 1;
    if (m[1] !== '-') notes.push({ at, length, volume: m[3] ? Number(m[3]) : 1, pitches: m[1].replace(/[[\]]/g, ' ').trim().split(/\s+/).map(noteFrequency) });
    at += length;
  }
  return { notes, length: at };
};

/**
 * Plays scores: one at a time, one fades into the next. The notes are put into the sound device shortly before they are
 * heard, so a busy game doesn't disturb them.
 *   const music = createMusicPlayer({ context: sounds.context });
 *   music.play(menuSong); music.play(bossSong, { fade: 2 }); music.stop();
 */
export const createMusicPlayer = (o: { context: () => any; volume?: number }) => {
  interface Playing {
    score: Score;
    gain: Node;
    tracks: { track: Track; out: Node; notes: Note[]; length: number; next: number; round: number; samples?: { pitch: number; buffer: any }[] }[];
    start: number;
    timer: any;
    length: number;
    done?: () => void;
  }
  const [playing, setPlaying] = createSignal<Score | null>(null);
  let volume = o.volume ?? 0.5;
  let master: Node = null;
  let now: Playing | null = null;
  const files = new Map<string, Promise<any>>();

  const renders = createRenders();
  const kinds = new Map<string, number>();
  const known = new WeakMap<Instrument, number>();
  /** instruments that are written the same are the same: some games make their scores anew */
  const kind = (i: Instrument) => {
    let k = known.get(i);
    if (k === undefined) {
      const text = JSON.stringify(i);
      if (!kinds.has(text)) kinds.set(text, kinds.size);
      known.set(i, (k = kinds.get(text)!));
    }
    return k;
  };
  /** one pitch, as loud as 1 */
  const voice = (c: Context, out: Node, i: Instrument, pitch: number, at: number, end: number, samples?: { pitch: number; buffer: any }[]) => {
    const [attack, decay, sustain, release] = [i.attack ?? 0.01, i.decay ?? 0.15, i.sustain ?? 0.6, i.release ?? 0.15];
    const env = c.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(1, at + attack);
    if (!samples) env.gain.setTargetAtTime(sustain, at + attack, Math.max(0.01, decay / 3));
    env.gain.setTargetAtTime(0, end, Math.max(0.01, release / 4));
    let target: Node = env;
    if (i.filter) {
      const filter = c.createBiquadFilter();
      filter.type = i.wave === 'noise' ? 'bandpass' : 'lowpass';
      const [from, to] = Array.isArray(i.filter) ? i.filter : [i.filter, i.filter];
      filter.frequency.setValueAtTime(from, at);
      if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
      filter.connect(env);
      target = filter;
    }
    env.connect(out);
    const stop = end + release + 0.05;
    if (samples) {
      const best = samples.reduce((a, b) => (Math.abs(Math.log2(b.pitch / pitch)) < Math.abs(Math.log2(a.pitch / pitch)) ? b : a));
      const source = c.createBufferSource();
      source.buffer = best.buffer;
      source.playbackRate.value = pitch / best.pitch;
      source.connect(target);
      source.start(at);
      source.stop(stop);
      return;
    }
    if (i.wave === 'noise') return playNoise(c, target, at, stop);
    // a wave of its own is made of its harmonics
    const waves: { type: string; times: number; loud: number }[] = Array.isArray(i.wave) ? i.wave.map((loud, k) => ({ type: 'sine', times: k + 1, loud })).filter((w) => w.loud > 0) : [{ type: i.wave ?? 'triangle', times: 1, loud: 1 }];
    for (const w of waves) {
      let into: Node = target;
      if (w.loud !== 1) {
        into = c.createGain();
        into.gain.value = w.loud;
        into.connect(target);
      }
      for (const cents of i.detune ? [-i.detune / 2, i.detune / 2] : [0]) {
        const osc = c.createOscillator();
        osc.type = w.type;
        osc.frequency.setValueAtTime(pitch * w.times * 2 ** (cents / 1200), at);
        if (i.vibrato) {
          const lfo = c.createOscillator();
          const depth = c.createGain();
          lfo.frequency.value = i.vibrato[1];
          depth.gain.value = pitch * w.times * (2 ** (i.vibrato[0] / 1200) - 1);
          lfo.connect(depth);
          depth.connect(osc.frequency);
          lfo.start(at);
          lfo.stop(stop);
        }
        osc.connect(into);
        osc.start(at);
        osc.stop(stop);
      }
    }
  };
  const sound = (c: Context, t: Playing['tracks'][number], n: Note, at: number, beat: number) => {
    const i = t.track.instrument;
    if (t.samples && !t.samples.length) return;
    const length = Math.max(i.attack ?? 0.01, n.length * beat * 0.96);
    const gain = c.createGain();
    gain.gain.value = (n.volume * (t.track.volume ?? 0.5)) / Math.sqrt(n.pitches.length);
    gain.connect(t.out);
    for (const pitch of n.pitches) {
      // songs come back to the same notes all the time: from the second time on they are played from a buffer
      const made = !t.samples && renders.get(`${kind(i)}|${pitch.toFixed(2)}|${length.toFixed(3)}`, c.sampleRate, length + (i.release ?? 0.15) + 0.06, (ctx, out) => voice(ctx, out, i, pitch, 0, length), 2);
      if (made) playBuffer(c, made, gain, at);
      else voice(c, gain, i, pitch, at, at + length, t.samples);
    }
  };
  /** the notes of the next moments: more than a page that is being made can hold up. What has been planned ends with the gain of the piece. */
  const fill = (c: Context, p: Playing) => {
    const beat = 60 / p.score.bpm;
    const until = c.currentTime + 1.2;
    const end = p.score.times ? p.start + p.score.times * p.length * beat : Infinity;
    for (const t of p.tracks) {
      if (!t.notes.length) continue;
      for (;;) {
        const n = t.notes[t.next];
        const place = t.round * t.length + n.at;
        const swung = p.score.swing && Math.abs((place % 1) - 0.5) < 0.01 ? place + p.score.swing / 2 : place;
        const at = p.start + swung * beat;
        if (at >= until || at >= end - 0.001) break;
        // the app was behind for a while: what is over is left out
        if (at > c.currentTime - 0.05) sound(c, t, n, Math.max(at, c.currentTime), beat);
        if (++t.next === t.notes.length) {
          t.next = 0;
          t.round++;
        }
      }
    }
    if (c.currentTime > end) leave(p, 0.2, true);
  };
  const leave = (p: Playing, fade: number, ended = false) => {
    clearInterval(p.timer);
    const c = o.context();
    p.gain.gain.cancelScheduledValues(c.currentTime);
    p.gain.gain.setValueAtTime(p.gain.gain.value, c.currentTime);
    p.gain.gain.linearRampToValueAtTime(0, c.currentTime + Math.max(0.03, fade));
    setTimeout(() => p.gain.disconnect(), (fade + 0.5) * 1000);
    if (now === p) {
      now = null;
      setPlaying(null);
      if (ended) p.done?.();
    }
  };
  const player = {
    /** the score that is heard */
    playing,
    /** fade: seconds. onEnd: after its `times` */
    play: async (score: Score, p: { fade?: number; onEnd?: () => void } = {}) => {
      const c = o.context();
      if (!c) return;
      if (now?.score === score) return;
      if (!master) {
        master = c.createGain();
        master.gain.value = volume;
        master.connect(c.destination);
      }
      const fade = p.fade ?? 0.6;
      if (now) leave(now, fade);
      const gain = c.createGain();
      gain.connect(master);
      const tracks = score.tracks.map((track) => {
        const pan = track.pan ? c.createStereoPanner() : null;
        if (pan) {
          pan.pan.value = track.pan;
          pan.connect(gain);
        }
        return { track, out: pan ?? gain, next: 0, round: 0, ...parseNotes(track.notes) } as Playing['tracks'][number];
      });
      const mine: Playing = { score, gain, tracks, start: 0, timer: 0, length: score.length ?? Math.max(...tracks.map((t) => t.length)), done: p.onEnd };
      now = mine;
      setPlaying(() => score);
      for (const t of tracks) {
        const samples = t.track.instrument.samples;
        if (!samples) continue;
        t.samples = [];
        for (const [note, src] of Object.entries(samples)) {
          if (!files.has(src)) files.set(src, decodeFile(c, src));
          const buffer = await files.get(src)!.catch(() => null);
          if (buffer) t.samples.push({ pitch: noteFrequency(note), buffer });
        }
      }
      // another one was asked for meanwhile
      if (now !== mine) return;
      mine.start = c.currentTime + 0.08;
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(1, mine.start + Math.max(0.03, fade));
      fill(c, mine);
      mine.timer = setInterval(() => fill(c, mine), 250);
    },
    stop: (p: { fade?: number } = {}) => now && leave(now, p.fade ?? 0.6),
    volume: () => volume,
    setVolume: (v: number) => {
      volume = Math.max(0, Math.min(1, v));
      const c = master && o.context();
      if (c) master.gain.setTargetAtTime(volume, c.currentTime, 0.05);
    },
    /** one after the other, for ever; each as often as its `times` (default 1) */
    playAll: (scores: Score[], p: { shuffle?: boolean; fade?: number } = {}) => {
      let order: Score[] = [];
      const next = () => {
        if (!order.length) order = p.shuffle ? scores.slice().sort(() => Math.random() - 0.5) : scores.slice();
        const score = order.shift()!;
        // a copy: the same one may come again
        void player.play({ ...score, times: score.times ?? 1 }, { fade: p.fade, onEnd: next });
      };
      if (scores.length) next();
    },
  };
  return player;
};
export type MusicPlayer = ReturnType<typeof createMusicPlayer>;
