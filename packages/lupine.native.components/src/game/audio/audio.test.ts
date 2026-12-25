import assert from 'node:assert';
import { describe, it } from 'node:test';
import { createMusicPlayer, createRenders, createSounds, noteFrequency, parseNotes } from './index';

describe('notes', () => {
  it('names', () => {
    assert.strictEqual(noteFrequency('A4'), 440);
    assert.ok(Math.abs(noteFrequency('C4') - 261.6256) < 0.001);
    assert.strictEqual(noteFrequency('C#5'), noteFrequency('Db5'));
    assert.throws(() => noteFrequency('H4'));
  });
  it('scores', () => {
    const { notes, length } = parseNotes('A4 -:0.5 [C4 E4 A4]:2!0.5 | (A4:0.25 (A3:0.25)x2 -:0.25)x2');
    assert.strictEqual(length, 1 + 0.5 + 2 + 2);
    assert.deepStrictEqual(notes.map((n) => n.at), [0, 1.5, 3.5, 3.75, 4, 4.5, 4.75, 5]);
    assert.strictEqual(notes[1].pitches.length, 3);
    assert.strictEqual(notes[1].volume, 0.5);
    assert.deepStrictEqual(notes[3].pitches, [220]);
    assert.throws(() => parseNotes('A4 ?'), /"\?"/);
    assert.throws(() => parseNotes('A'), /notes/);
  });
});

/** a Web Audio context that only counts */
const fake = () => {
  const made: { [kind: string]: number } = {};
  const started: number[][] = [];
  const param = () => new Proxy({ value: 0 } as any, { get: (t, k) => (k === 'value' ? t.value : () => {}) });
  const node = (kind: string) => () => {
    made[kind] = (made[kind] ?? 0) + 1;
    const n: any = { gain: param(), frequency: param(), playbackRate: param(), pan: param(), threshold: param(), ratio: param(), connect: () => {}, disconnect: () => {}, start: (...a: number[]) => started.push(a), stop: () => {} };
    return n;
  };
  const ctx = {
    sampleRate: 8000 + Math.random(), currentTime: 0, state: 'running', destination: {}, made, started,
    createGain: node('gain'), createOscillator: node('oscillator'), createBiquadFilter: node('filter'), createBufferSource: node('source'), createStereoPanner: node('pan'),
    createDynamicsCompressor: node('limiter'),
    createBuffer: (_: number, length: number) => ((made.buffer = (made.buffer ?? 0) + 1), { getChannelData: () => new Float32Array(length) }),
    startRendering: async () => ({ rendered: true }),
  };
  return ctx;
};
const moment = (ms = 5) => new Promise((r) => setTimeout(r, ms));
/** a busy computer takes its time */
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i++) await moment();
};

describe('sounds', () => {
  it('noise is made once', () => {
    const c = fake();
    const sounds = createSounds({ device: () => c, tones: { drum: [{ wave: 'noise', from: 1, volume: 1, length: 0.1 }, { wave: 'noise', from: 1, volume: 1, at: 0.1, length: 0.1 }] } });
    for (let i = 0; i < 5; i++) sounds.play('drum');
    assert.strictEqual(c.made.buffer, 1);
    assert.strictEqual(c.made.source, 10);
  });
  it('are rendered once, one at a time, when they are asked for again', async () => {
    let now = 0, most = 0, rendered = 0;
    const offline = () => {
      const c = fake();
      return { ...c, startRendering: async () => { most = Math.max(most, ++now); await moment(1); now--; return { n: ++rendered }; } };
    };
    const renders = createRenders({ offline, wait: 0 });
    const build = () => {};
    for (let i = 0; i < 3; i++) for (const k of ['a', 'b', 'c']) assert.strictEqual(renders.get(k, 8000, 1, build), undefined);
    assert.strictEqual(renders.get('rare', 8000, 1, build, 2), undefined);
    await until(() => rendered === 3 && !now && renders.seconds() === 3);
    assert.deepStrictEqual(['a', 'b', 'c'].map((k) => renders.get(k, 8000, 1, build).n), [1, 2, 3]);
    assert.strictEqual(most, 1);
    assert.strictEqual(renders.seconds(), 3);
  });
  it('do not take more than allowed, and go on without a renderer', async () => {
    const renders = createRenders({ offline: () => fake(), wait: 0, most: 2 });
    for (const k of ['a', 'b', 'c']) renders.get(k, 8000, 1, () => {});
    await until(() => !!renders.get('b', 8000, 1, () => {}));
    assert.deepStrictEqual(['a', 'b', 'c'].map((k) => !!renders.get(k, 8000, 1, () => {})), [true, true, false]);
    const none = createRenders({ offline: () => { throw new Error('none'); }, wait: 0 });
    none.get('a', 8000, 1, () => {});
    await moment(20);
    assert.strictEqual(none.get('a', 8000, 1, () => {}), undefined);
    assert.strictEqual(none.seconds(), 0);
  });
  it('a song asks for each note with all that its instrument has', async () => {
    const c = fake();
    const music = createMusicPlayer({ context: () => c });
    await music.play({ bpm: 600, tracks: [{ instrument: { wave: [1, 0.5, 0.2], detune: 8, vibrato: [5, 4] }, notes: 'A4 [C4 E4]' }], times: 1 });
    // two chords' gains, the player's two; per pitch: an envelope, two of the harmonics' gains, a depth for each vibrato
    assert.strictEqual(c.made.oscillator, 3 * 3 * 2 * 2);
    music.stop();
  });
});
