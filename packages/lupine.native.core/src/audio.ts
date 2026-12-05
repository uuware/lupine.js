// The Web Audio API on the native audio engine (cpp/lupine/audio.cpp). On the web, createAudioContext returns the
// browser's. What is here: gain, buffer source, oscillator, biquad, stereo panner, wave shaper, convolver, compressor, delay.
import { services, withWeb } from './app-services';
import * as web from './web-parts';

const audio = (name: string, ...args: any[]) => services().callSync(`audio.${name}`, ...args);
const call = (name: string, ...args: any[]) => services().call(`audio.${name}`, ...args);
// size: what it takes besides, for the collector
const handle = (id: number, size?: number) => (globalThis as any).__lupine.handle(id, size);

class Param {
  private current: number;
  constructor(private node: Node, private index: number, value: number, readonly minValue = -3.4e38, readonly maxValue = 3.4e38) {
    this.current = this.defaultValue = value;
  }
  readonly defaultValue: number;
  get value() {
    return this.current;
  }
  set value(v: number) {
    this.current = v;
    audio('param', this.node.id, this.index, 'value', v, 0, 0);
  }
  private schedule(op: string, value: number, time: number, constant = 0) {
    if (op !== 'cancel' && op !== 'hold') this.current = value;
    audio('param', this.node.id, this.index, op, value, time, constant);
    return this;
  }
  setValueAtTime(value: number, time: number) {
    return this.schedule('set', value, time);
  }
  linearRampToValueAtTime(value: number, time: number) {
    return this.schedule('linear', value, time);
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    return this.schedule('exp', value, time);
  }
  setTargetAtTime(value: number, time: number, constant: number) {
    return this.schedule('target', value, time, constant);
  }
  cancelScheduledValues(time: number) {
    return this.schedule('cancel', 0, time);
  }
  cancelAndHoldAtTime(time: number) {
    return this.schedule('hold', 0, time);
  }
  /** for connect() */
  get target(): [number, number] {
    return [this.node.id, this.index];
  }
}

const playing = new Map<number, Node>();

class Node {
  readonly id: number;
  // frees the native node when this object is collected
  protected handle: any;
  onended: ((e?: any) => void) | null = null;
  /** type null: the destination */
  constructor(readonly context: BaseContext, type: string | null) {
    this.id = type ? audio('node', type, context.id) : context.id || 1;
    if (type) this.handle = handle(this.id, 4096);
  }
  connect<T extends Node | Param>(to: T): T {
    if (to instanceof Param) audio('connect', this.id, ...to.target);
    else audio('connect', this.id, to.id, -1);
    return to;
  }
  disconnect(to?: Node | Param) {
    if (to instanceof Param) audio('disconnect', this.id, ...to.target);
    else audio('disconnect', this.id, to ? to.id : 0, -1);
  }
}

class Gain extends Node {
  readonly gain = new Param(this, 0, 1);
  constructor(c: BaseContext) {
    super(c, 'gain');
  }
}

class Source extends Node {
  protected started = false;
  start(when = 0, offset = 0, duration?: number) {
    if (this.started) throw new Error('start can be called only once');
    this.started = true;
    if (!this.context.id) playing.set(this.id, this);
    audio('start', this.id, when, offset, duration ?? null);
  }
  stop(when = 0) {
    if (this.started) audio('stop', this.id, when);
  }
}

export class NativeAudioBuffer {
  private channels: (Float32Array | undefined)[] = [];
  private changed = false;
  protected handle: any;
  constructor(readonly id: number, readonly numberOfChannels: number, readonly length: number, readonly sampleRate: number, private fresh: boolean) {
    this.handle = handle(id);
  }
  get duration() {
    return this.length / this.sampleRate;
  }
  getChannelData(c: number): Float32Array {
    let data = this.channels[c];
    if (!data) data = this.channels[c] = this.fresh ? new Float32Array(this.length) : new Float32Array(audio('read', this.id, c));
    this.changed = true;
    return data;
  }
  copyToChannel(from: Float32Array, c: number, offset = 0) {
    this.getChannelData(c).set(from, offset);
  }
  copyFromChannel(to: Float32Array, c: number, offset = 0) {
    to.set(this.getChannelData(c).subarray(offset, offset + to.length));
  }
  /** samples that were changed here go to the engine */
  flush() {
    if (!this.changed) return;
    this.changed = false;
    this.channels.forEach((data, c) => data && audio('write', this.id, c, data.buffer));
  }
}

class BufferSource extends Source {
  readonly playbackRate = new Param(this, 0, 1);
  readonly detune = new Param(this, 1, 0);
  private b: NativeAudioBuffer | null = null;
  constructor(c: BaseContext, options?: { pitchCorrection?: boolean }) {
    super(c, 'source');
    if (options?.pitchCorrection) audio('set', this.id, 'pitchCorrection', true);
  }
  get buffer() {
    return this.b;
  }
  set buffer(b: NativeAudioBuffer | null) {
    this.b = b;
    b?.flush();
    audio('set', this.id, 'buffer', b ? b.id : null);
  }
  private l = { loop: false, loopStart: 0, loopEnd: 0 };
  get loop() {
    return this.l.loop;
  }
  set loop(v: boolean) {
    audio('set', this.id, 'loop', (this.l.loop = v));
  }
  get loopStart() {
    return this.l.loopStart;
  }
  set loopStart(v: number) {
    audio('set', this.id, 'loopStart', (this.l.loopStart = v));
  }
  get loopEnd() {
    return this.l.loopEnd;
  }
  set loopEnd(v: number) {
    audio('set', this.id, 'loopEnd', (this.l.loopEnd = v));
  }
}

class Oscillator extends Source {
  readonly frequency = new Param(this, 0, 440);
  readonly detune = new Param(this, 1, 0);
  private t = 'sine';
  constructor(c: BaseContext) {
    super(c, 'oscillator');
  }
  get type() {
    return this.t;
  }
  set type(t: string) {
    audio('set', this.id, 'type', (this.t = t));
  }
}

class Biquad extends Node {
  readonly frequency = new Param(this, 0, 350);
  readonly Q = new Param(this, 1, 1);
  readonly detune = new Param(this, 2, 0);
  readonly gain = new Param(this, 3, 0);
  private t = 'lowpass';
  constructor(c: BaseContext) {
    super(c, 'biquad');
  }
  get type() {
    return this.t;
  }
  set type(t: string) {
    audio('set', this.id, 'type', (this.t = t));
  }
}

class Panner extends Node {
  readonly pan = new Param(this, 0, 0, -1, 1);
  constructor(c: BaseContext) {
    super(c, 'panner');
  }
}

class Shaper extends Node {
  oversample = 'none';
  private c: Float32Array | null = null;
  constructor(c: BaseContext) {
    super(c, 'shaper');
  }
  get curve() {
    return this.c;
  }
  set curve(v: Float32Array | null) {
    this.c = v;
    audio('set', this.id, 'curve', v ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : null);
  }
}

class Convolver extends Node {
  normalize = true;
  private b: NativeAudioBuffer | null = null;
  constructor(c: BaseContext) {
    super(c, 'convolver');
  }
  get buffer() {
    return this.b;
  }
  set buffer(b: NativeAudioBuffer | null) {
    this.b = b;
    b?.flush();
    // on the thread of the engine: a long reverb takes a while to prepare
    if (b) call('set', this.id, 'buffer', b.id, true).catch(() => {});
    else audio('set', this.id, 'buffer', null);
  }
}

class Compressor extends Node {
  readonly threshold = new Param(this, 0, -24);
  readonly knee = new Param(this, 1, 30);
  readonly ratio = new Param(this, 2, 12);
  readonly attack = new Param(this, 3, 0.003);
  readonly release = new Param(this, 4, 0.25);
  readonly reduction = 0;
  constructor(c: BaseContext) {
    super(c, 'compressor');
  }
}

class Delay extends Node {
  readonly delayTime = new Param(this, 0, 0);
  constructor(c: BaseContext) {
    super(c, 'delay');
  }
}

export interface AudioOptions {
  /** iOS: silent when the phone is, and other apps go on playing (games) */
  ambient?: boolean;
}

class BaseContext {
  readonly destination: Node;
  /** id: the number of the destination offline, 0 otherwise */
  constructor(readonly id: number, readonly sampleRate: number) {
    this.destination = new Node(this, null);
  }
  get currentTime(): number {
    return audio('time', this.id);
  }
  createGain = () => new Gain(this);
  createBufferSource = (options?: { pitchCorrection?: boolean }) => new BufferSource(this, options);
  createOscillator = () => new Oscillator(this);
  createBiquadFilter = () => new Biquad(this);
  createStereoPanner = () => new Panner(this);
  createWaveShaper = () => new Shaper(this);
  createConvolver = () => new Convolver(this);
  createDynamicsCompressor = () => new Compressor(this);
  createDelay = () => new Delay(this);
  createBuffer = (channels: number, length: number, rate: number) => new NativeAudioBuffer(audio('buffer', channels, length, rate), channels, length, rate, true);
  /** bytes of a wav, mp3 or flac file, or the path of one */
  decodeAudioData = async (data: ArrayBuffer | string, done?: (b: NativeAudioBuffer) => void): Promise<NativeAudioBuffer> => {
    const text: string = await call('decode', data, this.sampleRate);
    const [id, channels, frames, rate] = text.split(',').map(Number);
    const buffer = new NativeAudioBuffer(id, channels, frames, rate, false);
    done?.(buffer);
    return buffer;
  };
}

class Context extends BaseContext {
  state: 'running' | 'suspended' | 'closed' = 'running';
  onstatechange: (() => void) | null = null;
  constructor(options?: AudioOptions) {
    super(0, audio('open', !!options?.ambient));
    services().on('audioEnded', (id: number) => {
      const node = playing.get(id);
      playing.delete(id);
      node?.onended?.();
    });
  }
  get baseLatency(): number {
    return audio('latency');
  }
  get outputLatency() {
    return 0;
  }
  private async set(state: 'running' | 'suspended') {
    audio('running', state === 'running');
    this.state = state;
    this.onstatechange?.();
  }
  resume = () => this.set('running');
  suspend = () => this.set('suspended');
  close = () => this.set('suspended');
}

class OfflineContext extends BaseContext {
  constructor(private channels: number, readonly length: number, rate: number) {
    super(audio('offline', rate), rate);
  }
  /** once */
  startRendering = async () => new NativeAudioBuffer(await call('render', this.id, this.length, this.channels), this.channels, this.length, this.sampleRate, false);
}

export const createNativeOfflineContext = (channels: number, length: number, rate: number) => new OfflineContext(channels, length, rate);

export const createNativeAudioContext = (options?: AudioOptions) => new Context(options);

/** A Web Audio context; null if there is no sound device. */
export const createAudioContext = /* @__PURE__ */ withWeb(web.addAudio, (options?: AudioOptions): any => {
  try {
    return services().createAudioContext(options);
  } catch (e) {
    console.warn('audio:', String(e));
    return null;
  }
});

/** A Web Audio OfflineAudioContext: startRendering() gives the buffer. */
export const createOfflineAudioContext = /* @__PURE__ */ withWeb(web.addAudio, (channels: number, length: number, rate: number): any => services().createOfflineAudioContext(channels, length, rate));

/** Decode a bundled or local file. */
export const decodeFile = /* @__PURE__ */ withWeb(web.addAudio, (context: any, path: string): Promise<any> => services().call('audio.decodeFile', context, path));

/** The microphone: fn gets blocks of mono samples. Ask for the permission first (requestPermission). */
export const startRecording = /* @__PURE__ */ withWeb(web.addAudio, async (sampleRate: number, blockSize: number, fn: (samples: Float32Array) => void): Promise<() => void> => {
  const off = services().on('mic', (data: ArrayBuffer) => fn(new Float32Array(data)));
  try {
    await call('record', sampleRate, blockSize);
  } catch (e) {
    off();
    throw e;
  }
  return () => {
    off();
    call('stopRecording').catch(() => {});
  };
});
