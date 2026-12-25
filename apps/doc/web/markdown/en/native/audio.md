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
import { pauseSpeaking, resumeSpeaking, speak, stopSpeaking, voices } from 'lupine.native.core';

await speak('Hello', { lang: 'en-US', rate: 1 }); // done when it has been spoken or stopped
pauseSpeaking(); // and resumeSpeaking()
stopSpeaking();

const list = (await voices()).filter((v) => v.lang.startsWith('en') && !v.network); // { id, name, lang, quality: 'low' | 'normal' | 'high' | 'best', network }
const text = 'The quick brown fox';
void speak(text, { voice: list[0]?.id, rate: 1.5, onRange: (start, end) => console.log(text.slice(start, end)) }); // the word that comes now
void speak('The next sentence.'); // waits for its turn
```

- `rate` is how many times as fast as normal: 0.5 to about 3 (HarmonyOS: 2, Apple: 4).
- A long text: a sentence at a time, the next one given before this one ends, so there is no gap and the app knows where it is.
- `onRange` comes from the voices of iOS, macOS, Android 8 and newer, Windows and most browsers; not from HarmonyOS, and not from every voice of the others. `onStart` comes from all.
- `network: true`: the text goes to a server to be spoken.
- People get better voices in the settings of their system; the app sees them the next time it asks.
- Where the engine can only stop (Android, HarmonyOS), `resumeSpeaking` begins with the word it was at, or with that text again.

## On the lock screen, in the background

What an app plays or speaks goes on when the screen is locked, with the controls of the system (lock screen, notification, the keys of a headset), if it has `backgroundAudio` in `permissions`:

```ts
import { mediaControls, pauseSpeaking, resumeSpeaking } from 'lupine.native.core';

const show = (playing: boolean) => mediaControls.set({ title: 'Chapter 1', subtitle: 'Aesop', playing, actions: ['previous', 'next'] });
mediaControls.on((action) => {
  if (action === 'play') resumeSpeaking();
  else if (action === 'pause') pauseSpeaking(); // the button, a call, another app, the headphones pulled out
  else return;
  void show(action === 'play');
});

await show(true); // before it begins to play
await mediaControls.set(null); // nothing any more
```

- iOS: `UIBackgroundModes` gets `audio`; the sound doesn't follow the silent switch any more.
- Android: a foreground service of the type `mediaPlayback`. Google Play asks for a declaration (App content) of apps with it; apps without the permission don't have the service.
- HarmonyOS: a long task (`audioPlayback`). macOS: the control center and the media keys. The web: what the browser shows. Windows: the call is rejected.
