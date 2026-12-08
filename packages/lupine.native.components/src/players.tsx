// A sound with controls: play and pause, the time, a track to seek, mute. It is played with the Web Audio API of
// lupine.native.core (createAudioContext): the whole file is decoded first, so it suits clips and songs, not hours.
import { createAudioContext, decodeFile, Handle, MaybeSignal, Platform, RequestHeaders, Spinner, Style, Text, Video, View, ViewStyle } from 'lupine.native.core';
import { Accessor, createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { MarkSlider } from './controls';
import { Icon, IconName } from './icons';
import { col, theme } from './theme';
import { Color, Str, val } from './ui';

/** 75 -> 1:15, 3725 -> 1:02:05 */
export const formatClock = (seconds: number) => {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};

export interface MediaControlsProps {
  playing: MaybeSignal<boolean>;
  /** seconds */
  position: MaybeSignal<number>;
  duration: MaybeSignal<number>;
  muted?: MaybeSignal<boolean>;
  loading?: MaybeSignal<boolean>;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (seconds: number) => void;
  /** a mute button */
  onMute?: (muted: boolean) => void;
  /** a button for the whole screen */
  onFullscreen?: () => void;
  /** the color of the buttons and the track */
  color?: Color;
  /** the color of the times, default textSecondary of the theme */
  textColor?: Color;
  style?: Style<ViewStyle>;
  testID?: string;
}

/** The bar of a player: play and pause, the time, a track to seek (it seeks when let go), mute. */
export const MediaControls = (p: MediaControlsProps) => {
  const id = p.testID || 'media';
  const [drag, setDrag] = createSignal<number | null>(null);
  const duration = () => val(p.duration) || 0;
  const shown = () => drag() ?? val(p.position);
  const color = () => val(p.color ?? theme().c.primary);
  const button = (name: Accessor<IconName>, press: () => void, tid: string, size = 22) => (
    <View testID={tid} onPress={press} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={size} color={color} />
    </View>
  );
  return (
    <View testID={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, ...p.style }}>
      {() =>
        val(p.loading ?? false) ? (
          <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}><Spinner size='small' /></View>
        ) : (
          button(() => (val(p.playing) ? icons.pause : icons.play), () => (val(p.playing) ? p.onPause() : p.onPlay()), `${id}-play`)
        )
      }
      <Text testID={`${id}-time`} style={{ minWidth: 38, fontSize: 12, textAlign: 'right', color: p.textColor ?? col('textSecondary') }}>{() => formatClock(shown())}</Text>
      <View style={{ flex: 1, paddingHorizontal: 4 }}>
        <MarkSlider
          testID={`${id}-seek`} min={0} max={1} color={color} disabled={() => !duration()}
          value={() => (duration() ? Math.min(1, shown() / duration()) : 0)}
          onChange={(part) => setDrag(part * duration())}
          onEnd={() => {
            const to = untrack(drag);
            setDrag(null);
            if (to !== null) p.onSeek(to);
          }}
        />
      </View>
      <Text testID={`${id}-duration`} style={{ minWidth: 38, fontSize: 12, color: p.textColor ?? col('textSecondary') }}>{() => formatClock(duration())}</Text>
      {p.onMute && button(() => (val(p.muted ?? false) ? icons.volumeX : icons.volume2), () => p.onMute!(!val(p.muted ?? false)), `${id}-mute`, 20)}
      {p.onFullscreen && button(() => icons.maximize, p.onFullscreen, `${id}-fullscreen`, 18)}
    </View>
  );
};

// one context for all players (on the platforms it is the device), made when the first one is
let shared: any;
const sharedContext = (): any => (shared === undefined ? (shared = createAudioContext() || null) : shared);

export interface AudioPlayback {
  playing: Accessor<boolean>;
  /** seconds */
  position: Accessor<number>;
  duration: Accessor<number>;
  muted: Accessor<boolean>;
  loading: Accessor<boolean>;
  /** why it can't be played */
  error: Accessor<string>;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  setMuted: (muted: boolean) => void;
}

/**
 * Plays a sound: a bundled or local file (src), or its bytes (data: wav, mp3, flac; what the platform decodes besides).
 * The position is updated four times a second while it plays. Stopped when its owner goes.
 */
export const createAudioPlayback = (source: { src?: string; data?: ArrayBuffer; volume?: number; loop?: boolean; onEnd?: () => void }): AudioPlayback => {
  const [playing, setPlaying] = createSignal(false);
  const [position, setPosition] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  const [muted, setMutedSignal] = createSignal(false);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal('');
  const ctx = sharedContext();
  let gain: any;
  let buffer: any;
  let node: any = null;
  // the time of the context when the position was 0
  let zero = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const now = () => (node ? Math.min(duration(), ctx.currentTime - zero) : untrack(position));
  const tick = () => {
    if (!node) return;
    const at = ctx.currentTime - zero;
    if (at < duration()) return setPosition(at);
    // the end
    if (source.loop) return start(0);
    stop();
    setPosition(0);
    source.onEnd?.();
  };
  const stop = () => {
    if (node) {
      try {
        node.stop();
      } catch {}
      node.disconnect();
    }
    node = null;
    clearInterval(timer);
    timer = undefined;
    setPlaying(false);
  };
  const start = (at: number) => {
    if (node) {
      try {
        node.stop();
      } catch {}
      node.disconnect();
    }
    node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(gain);
    node.start(0, at);
    zero = ctx.currentTime - at;
    setPosition(at);
    setPlaying(true);
    timer ??= setInterval(tick, 250);
  };
  if (!ctx) {
    setLoading(false);
    setError('no sound device');
  } else {
    gain = ctx.createGain();
    gain.gain.value = source.volume ?? 1;
    gain.connect(ctx.destination);
    (source.data ? ctx.decodeAudioData(source.data) : decodeFile(ctx, source.src!))
      .then((b: any) => {
        buffer = b;
        setDuration(b.duration);
      })
      .catch((e: unknown) => setError(String(e)))
      .finally(() => setLoading(false));
  }
  onCleanup(stop);
  return {
    playing, position, duration, muted, loading, error,
    play: () => {
      if (!buffer || node) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      start(untrack(position) >= duration() - 0.05 ? 0 : untrack(position));
    },
    pause: () => {
      if (!node) return;
      const at = now();
      stop();
      setPosition(at);
    },
    seek: (seconds: number) => {
      const at = Math.min(Math.max(0, seconds), duration());
      if (node) start(at);
      else setPosition(at);
    },
    setMuted: (on: boolean) => {
      setMutedSignal(on);
      if (gain) gain.gain.value = on ? 0 : (source.volume ?? 1);
    },
  };
};

export interface AudioPlayerProps {
  /** a bundled or local file (asset path), or the bytes */
  src?: string;
  data?: ArrayBuffer;
  title?: Str;
  /** under the title (an artist) */
  subtitle?: Str;
  loop?: boolean;
  /** starts as soon as it is loaded */
  autoPlay?: boolean;
  onEnd?: () => void;
  color?: Color;
  style?: Style<ViewStyle>;
  testID?: string;
}

/** A sound with a title and its controls (MediaControls). */
export const AudioPlayer = (p: AudioPlayerProps) => {
  const id = p.testID || 'audio';
  const a = createAudioPlayback({ src: p.src, data: p.data, loop: p.loop, onEnd: p.onEnd });
  if (p.autoPlay) createEffect(() => !a.loading() && !a.error() && untrack(a.play));
  return (
    <View testID={`${id}-player`} style={{ gap: 6, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: col('separator'), backgroundColor: col('bgElevated'), ...p.style }}>
      {(p.title !== undefined || p.subtitle !== undefined) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
          <View style={{ width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg') }}>
            <Icon name={icons.music} size={18} color={p.color ?? col('primary')} />
          </View>
          <View style={{ flex: 1 }}>
            {p.title !== undefined && <Text numberOfLines={1} testID={`${id}-title`} style={{ fontSize: 15, fontWeight: '600', color: col('text') }}>{p.title}</Text>}
            {p.subtitle !== undefined && <Text numberOfLines={1} style={{ fontSize: 13, color: col('textSecondary') }}>{p.subtitle}</Text>}
          </View>
        </View>
      )}
      {() =>
        a.error() ? (
          <Text testID={`${id}-error`} style={{ fontSize: 13, color: col('error'), paddingHorizontal: 4 }}>{a.error()}</Text>
        ) : (
          <MediaControls
            testID={id} playing={a.playing} position={a.position} duration={a.duration} muted={a.muted} loading={a.loading} color={p.color}
            onPlay={a.play} onPause={a.pause} onSeek={a.seek} onMute={a.setMuted}
          />
        )
      }
    </View>
  );
};

export interface VideoPlayerProps {
  src: MaybeSignal<string>;
  headers?: MaybeSignal<RequestHeaders | undefined>;
  /** the width / the height of the picture, default 16 / 9 */
  aspectRatio?: number;
  resizeMode?: 'cover' | 'contain';
  autoPlay?: boolean;
  loop?: boolean;
  muted?: boolean;
  /** a button for the whole screen, default true */
  fullscreen?: boolean;
  /** the bar goes away 3 s after the last press while it plays (a press on the picture brings it back), default true */
  autoHide?: boolean;
  onEnd?: () => void;
  onError?: (message: string) => void;
  color?: Color;
  style?: Style<ViewStyle>;
  testID?: string;
}

/**
 * A video with its controls (MediaControls) over the picture (below it on Windows, where a video is a window in front of
 * what the app draws): play and pause, the time, a track to seek, mute, the whole
 * screen; a spinner while it waits for data. testIDs: <id>-video, <id>-play, <id>-time, <id>-seek, <id>-duration,
 * <id>-mute, <id>-fullscreen, <id>-error.
 */
export const VideoPlayer = (p: VideoPlayerProps) => {
  const id = p.testID || 'video';
  const [playing, setPlaying] = createSignal(!!p.autoPlay);
  const [position, setPosition] = createSignal(0);
  const [duration, setDuration] = createSignal(0);
  const [muted, setMuted] = createSignal(!!p.muted);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal('');
  const [bar, setBar] = createSignal(true);
  let video: Handle | undefined;
  let hide: ReturnType<typeof setTimeout> | undefined;
  // a video of Windows is a window of its own, in front of what the app draws: the bar is below the picture there
  const below = Platform.OS === 'windows';
  const autoHide = !below && (p.autoHide ?? true);
  // the bar again for a while
  const wake = () => {
    setBar(true);
    clearTimeout(hide);
    if (autoHide && untrack(playing)) hide = setTimeout(() => setBar(false), 3000);
  };
  onCleanup(() => clearTimeout(hide));
  const play = () => {
    // at the end: from the start
    if (duration() && position() >= duration() - 0.2) video?.command('seek', 0);
    setPlaying(true);
    wake();
  };
  const pause = () => {
    setPlaying(false);
    wake();
  };
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  const aspectRatio = p.aspectRatio ?? 16 / 9;
  const errorText = () => (error() ? <Text testID={`${id}-error`} style={{ position: below ? 'relative' : 'absolute', left: 12, right: 12, top: below ? 4 : 12, fontSize: 13, color: '#ffffff' }}>{error()}</Text> : null);
  return (
    <View testID={`${id}-player`} style={{ ...(below ? {} : { aspectRatio }), borderRadius: 12, overflow: 'hidden', backgroundColor: '#000000', ...p.style }}>
      <View style={below ? { aspectRatio } : fill}>
        <Video
          testID={`${id}-video`} ref={(h) => (video = h)} src={p.src} headers={p.headers} loop={p.loop} paused={() => !playing()} muted={muted}
          resizeMode={p.resizeMode ?? 'contain'} style={fill}
          onLoad={(l) => {
            setLoading(false);
            if (l.duration) setDuration(l.duration);
          }}
          onProgress={(at) => {
            setPosition(at.position);
            if (at.duration) setDuration(at.duration);
          }}
          onBuffering={setLoading}
          onEnd={() => {
            if (!p.loop) {
              setPlaying(false);
              setBar(true);
            }
            p.onEnd?.();
          }}
          onError={(message) => {
            setLoading(false);
            setError(message);
            p.onError?.(message);
          }}
        />
        {below ? null : <View testID={`${id}-wake`} onPress={wake} feedback={false} style={fill} />}
        {below ? null : errorText}
      </View>
      {below ? errorText : null}
      <View
        pointerEvents={() => (bar() ? 'auto' : 'none')} transition={200}
        style={{ ...(below ? {} : { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' }), paddingHorizontal: 6, paddingVertical: 4, opacity: () => (bar() ? 1 : 0) }}
      >
        <MediaControls
          testID={id} playing={playing} position={position} duration={duration} muted={muted} loading={loading} color={p.color ?? '#ffffff'} textColor='#ffffffcc'
          onPlay={play} onPause={pause}
          onSeek={(to) => {
            video?.command('seek', to);
            setPosition(to);
            wake();
          }}
          onMute={(m) => (setMuted(m), wake())}
          onFullscreen={p.fullscreen ?? true ? () => video?.command('fullscreen', true) : undefined}
        />
      </View>
    </View>
  );
};
