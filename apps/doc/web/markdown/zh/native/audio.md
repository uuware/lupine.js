---
title: 音频
---

# 音频

接口是 Web Audio API。网页上是浏览器的，其他平台由框架的混音器实现：低延迟、精确到采样的计时，适合游戏、乐器和编辑器。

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

节点：增益、缓冲播放、振荡器、双二阶滤波、声像、波形整形、卷积、压缩、延迟；参数可以按时间安排。

```ts
import { createAudioContext } from 'lupine.native.core';

const audio = createAudioContext({ ambient: true }); // iOS：跟随静音开关，不打断其他应用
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

- `createAudioContext` 在没有声音设备时返回 `null`。整个应用用一个上下文。
- WAV、MP3 和 FLAC 由框架自己解码，其他格式（AAC、M4A 等）用系统的解码器；网页上取决于浏览器。
- 变速不变调：`audio.createBufferSource({ pitchCorrection: true })`，再设 `playbackRate`（原生平台）。
- 离线渲染：`createOfflineAudioContext(声道, 采样数, 采样率)`，`await context.startRendering()` 得到缓冲。
- 游戏的音效、背景音乐见 [游戏](../native-components/game)。

20 秒没有声音时会停掉音频设备（省电），要发声时自动再打开；这期间 `currentTime` 照常走，应用不用管。

## 麦克风

需要 `permissions` 里的 `microphone`：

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

音频会话、波形、音高检测的分析放在 [C++ 模块](cpp-modules) 里最快。

## 朗读

```ts
import { speak, stopSpeaking } from 'lupine.native.core';

await speak('你好', { lang: 'zh-CN', rate: 1 });
stopSpeaking();
```
