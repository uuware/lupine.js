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
import { pauseSpeaking, resumeSpeaking, speak, stopSpeaking, voices } from 'lupine.native.core';

await speak('你好', { lang: 'zh-CN', rate: 1 }); // 读完或被停止时完成
pauseSpeaking(); // 继续：resumeSpeaking()
stopSpeaking();

const list = (await voices()).filter((v) => v.lang.startsWith('zh') && !v.network); // { id, name, lang, quality: 'low' | 'normal' | 'high' | 'best', network }
const text = '床前明月光';
void speak(text, { voice: list[0]?.id, rate: 1.5, onRange: (start, end) => console.log(text.slice(start, end)) }); // 正在读的词
void speak('下一句。'); // 排队等前一句
```

- `rate` 是正常语速的倍数：0.5 到约 3（HarmonyOS 最高 2，苹果 4）。
- 长文本一句一句地读，在这一句结束前就把下一句交给它，中间没有停顿，app 也知道读到了哪里。
- `onRange`：iOS、macOS、Android 8 及以上、Windows 和多数浏览器的声音会给；HarmonyOS 没有，其他平台也不是每个声音都有。`onStart` 都有。
- `network: true`：文字要发到服务器上合成。
- 用户可以在系统设置里下载更好的声音，app 下次询问时就能看到。
- 引擎只能停止的平台（Android、HarmonyOS），`resumeSpeaking` 从停下的那个词开始；没有词的位置时，把那一段重读一遍。

## 锁屏与后台

`permissions` 里有 `backgroundAudio` 的 app，锁屏后播放或朗读不会停，并显示系统的控制（锁屏、通知、耳机按键）：

```ts
import { mediaControls, pauseSpeaking, resumeSpeaking } from 'lupine.native.core';

const show = (playing: boolean) => mediaControls.set({ title: '第一章', subtitle: '伊索', playing, actions: ['previous', 'next'] });
mediaControls.on((action) => {
  if (action === 'play') resumeSpeaking();
  else if (action === 'pause') pauseSpeaking(); // 按钮、来电、别的 app 播放、拔掉耳机
  else return;
  void show(action === 'play');
});

await show(true); // 在开始播放之前
await mediaControls.set(null); // 不再播放
```

- iOS：`UIBackgroundModes` 加上 `audio`；声音不再受静音键影响。
- Android：类型为 `mediaPlayback` 的前台服务。Google Play 要求这类 app 在“应用内容”里声明；没有这个权限的 app 不带这个服务。
- HarmonyOS：长时任务（`audioPlayback`）。macOS：控制中心和媒体键。网页：浏览器自己显示的内容。Windows：调用会被拒绝。
