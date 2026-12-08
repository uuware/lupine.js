import { createSignal, files, Platform } from 'lupine.native.core';
import { AudioPlayer, T, VideoPlayer } from '../../index';
import { clipMp4 } from './clip';
import type { Example } from '../types';

/** A tune made here (a WAV file in memory): no file and no network. */
export const tuneWav = (notes: [number, number][], rate = 22050): ArrayBuffer => {
  const total = Math.round(notes.reduce((sum, [, s]) => sum + s, 0) * rate);
  const bytes = new ArrayBuffer(44 + total * 2);
  const v = new DataView(bytes);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + total * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, total * 2, true);
  let at = 0;
  for (const [hz, seconds] of notes) {
    const n = Math.round(seconds * rate);
    for (let i = 0; i < n && at < total; i++, at++) {
      // a soft start and a fading end
      const env = Math.min(1, i / 200) * Math.exp((-3 * i) / n);
      v.setInt16(44 + at * 2, hz ? Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * env * 9000) : 0, true);
    }
  }
  return bytes;
};

const C = 261.63, D = 293.66, E = 329.63, F = 349.23, G = 392.0, A = 440.0;
const tune = (): [number, number][] => [C, C, G, G, A, A, G, 0, F, F, E, E, D, D, C, 0].map((hz, i) => [hz, i % 8 === 7 ? 0.5 : 0.45]);

const Player = () => <AudioPlayer testID='player' data={tuneWav(tune())} title='Twinkle, twinkle' subtitle='Made in memory' />;

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const fromBase64 = (text: string) => {
  const clean = text.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  for (let i = 0, o = 0; i < clean.length; i += 4) {
    const n = [0, 1, 2, 3].map((k) => letters.indexOf(clean[i + k] ?? 'A'));
    const v = (n[0] << 18) | (n[1] << 12) | (n[2] << 6) | n[3];
    for (const shift of [16, 8, 0]) if (o < out.length) out[o++] = (v >> shift) & 255;
  }
  return out;
};
/** the clip as a file of the cache (a page: an address of its bytes) */
const clipAddress = async () => {
  const bytes = fromBase64(clipMp4);
  const page = (globalThis as any).URL?.createObjectURL && (globalThis as any).Blob;
  if (Platform.OS === 'web' && page) return (globalThis as any).URL.createObjectURL(new (globalThis as any).Blob([bytes], { type: 'video/mp4' }));
  const path = `${files.cache}/demo-clip.mp4`;
  await files.write(path, bytes);
  return path;
};

const VideoDemo = () => {
  const [src, setSrc] = createSignal('');
  void clipAddress().then(setSrc, (e) => setSrc(`error ${e}`));
  return (
    <>
      {() => (src() && !src().startsWith('error') ? <VideoPlayer testID='vp' src={src()} loop autoHide={false} style={{ maxWidth: 360 }} /> : <T kind='caption'>{src() || 'writing the clip…'}</T>)}
      <T kind='caption'>A clip of 160 × 120 written into the cache: no network.</T>
    </>
  );
};

export const players: Example[] = [
  { id: 'audio-player', title: 'AudioPlayer, MediaControls', render: Player },
  { id: 'video-player', title: 'VideoPlayer', render: VideoDemo },
];
