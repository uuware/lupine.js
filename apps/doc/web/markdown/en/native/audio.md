---
title: Audio
---

# Audio

The interface is the Web Audio API: the browser's own on the web, a mixer of the framework elsewhere, with low latency and timing down to the sample. It suits games, instruments and editors.

```tsx
import { createAudioContext, createSignal, decodeFile, Text } from 'lupine.native.core';

// import song from './song.mp3';
const audio = createAudioContext();

const Player = () => {
  const [playing, setPlaying] = createSignal(false);
  let source: any;
  const toggle = async () => {
    if (playing()) return source.stop();
    source = audio.createBufferSource();
    source.buffer = await decodeFile(audio, song);
    source.connect(audio.destination);
    source.onended = () => setPlaying(false);
    source.start();
    setPlaying(true);
  };
  return <Text onPress={toggle}>{() => (playing() ? '■' : '▶')}</Text>;
};
```

Nodes: gain, buffer source, oscillator, biquad filter, stereo panner, wave shaper, convolver, compressor, delay; parameters can be scheduled.

```ts
import { createAudioContext } from 'lupine.native.core';

const audio = createAudioContext({ ambient: true }); // iOS: silent when the phone is, other apps go on playing
const beep = (frequency: number) => {
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.4, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.3);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.3);
};
```

- `createAudioContext` is `null` if there is no sound device. Use one context for the whole app.
- It decodes WAV, MP3 and FLAC itself, and other formats (AAC, M4A ...) with the decoder of the system; on the web what the browser knows.
- Another speed with the same pitch: `audio.createBufferSource({ pitchCorrection: true })` and `playbackRate` (native platforms).
- Offline: `createOfflineAudioContext(channels, samples, rate)`; `await context.startRendering()` gives the buffer.
- For sounds and music of games see [Games](../native-components/game).

After 20 seconds without sound the audio device is stopped, which saves power, and started again when something sounds; `currentTime` goes on meanwhile. Nothing has to be done for it.

## Microphone

It needs `microphone` in `permissions`:

```tsx
import { createSignal, onCleanup, requestPermission, startRecording, Text } from 'lupine.native.core';

const Meter = () => {
  const [level, setLevel] = createSignal(0);
  let stop = () => {};
  onCleanup(() => stop());
  const start = async () => {
    if ((await requestPermission('microphone')) !== 'granted') return;
    stop = await startRecording(44100, 2048, (samples) => setLevel(Math.max(...samples.map(Math.abs))));
  };
  return <Text onPress={start}>{() => `${Math.round(level() * 100)}%`}</Text>;
};
```

Analysis such as the detection of pitches is fastest in a [C++ module](cpp-modules).

## Speech

```ts
import { speak, stopSpeaking } from 'lupine.native.core';

await speak('Hello', { lang: 'en-US', rate: 1 });
stopSpeaking();
```
