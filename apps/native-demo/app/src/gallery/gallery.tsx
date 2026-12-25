import {
  Button,
  Canvas,
  Child,
  createEffect,
  createMemo,
  createSignal,
  For,
  gesture,
  Handle,
  Icon,
  Image,
  insets,
  List,
  onCleanup,
  onMount,
  onFrame,
  Platform,
  ScrollView,
  setAppearance,
  Slider,
  Spinner,
  Svg,
  svgToPath,
  Switch,
  Text,
  TextInput,
  Video,
  View,
  WebView,
} from 'lupine.native.core';
import clip from '../../assets/test.mp4';
import { Device } from './device';
import { Features } from './features';
import { Graphics } from './graphics';
import { Touch } from './touch';
import { Core2 } from './core2';

// Every component and every style, on one page per group.

const Section = (p: { title: string; children?: Child }) => (
  <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#ffffff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
    <Text style={{ fontSize: 16, fontWeight: '700', color: '#222222' }}>{p.title}</Text>
    {p.children}
  </View>
);
const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 } as const;
const note = { fontSize: 13, color: '#666666' };

// 2 x 2: red green / blue yellow
export const pixels = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFUlEQVR4nGP4z8DAcACIGf7/f8AAABx6BJ6Y0hFiAAAAAElFTkSuQmCC';
export const [loaded, setLoaded] = createSignal('');

const Texts = () => (
  <Section title='Text'>
    <Text testID='t-plain' style={{ fontSize: 20, fontWeight: '600' }}>Aa 你好 日本語 🙂 600</Text>
    <Text testID='t-spans' style={{ fontSize: 15 }}>
      one <Text style={{ color: '#d0021b', fontWeight: '700' }}>red bold</Text> <Text style={{ fontSize: 22, color: '#1677ff' }}>big</Text>{' '}
      <Text style={{ textDecorationLine: 'underline', backgroundColor: '#fff3a0' }}>marked</Text> end
    </Text>
    <Text style={{ fontSize: 14, fontStyle: 'italic', letterSpacing: 2 }}>italic, letter spacing 2</Text>
    <Text style={{ fontSize: 14, textDecorationLine: 'line-through' }}>line-through</Text>
    <Text testID='t-height' style={{ fontSize: 14, lineHeight: 28, backgroundColor: '#eef4ff' }}>{'line height 28\nsecond line'}</Text>
    <Text testID='t-lines' numberOfLines={1} style={{ fontSize: 14 }}>one line only, and what does not fit in this line is cut off with three dots at its end</Text>
    <Text style={{ fontFamily: 'monospace', fontSize: 13 }}>monospace 0O1l</Text>
    <Text style={{ fontFamily: 'serif', fontSize: 15 }}>serif Times</Text>
    <Text style={{ textAlign: 'center' }}>center</Text>
    <Text style={{ textAlign: 'right' }}>right</Text>
    <View testID='t-column' style={{ alignItems: 'center' }}>
      <Text testID='t-centered' style={{ fontSize: 14, textAlign: 'center' }}>a long text in a column that centers it wraps at the width of the column, as in one that stretches it</Text>
    </View>
  </Section>
);

const Boxes = () => {
  const [on, setOn] = createSignal(false);
  return (
    <Section title='View'>
      <View style={row}>
        <View style={{ width: 70, height: 50, borderRadius: 8, backgroundImage: 'linear-gradient(135deg, #ff7a18 0%, #af002d 100%)' }} />
        <View style={{ width: 70, height: 50, borderTopLeftRadius: 20, borderBottomRightRadius: 20, borderWidth: 2, borderColor: '#1677ff', backgroundColor: '#e8f1ff' }} />
        <View style={{ width: 70, height: 50, borderRadius: 25, backgroundColor: '#ffffff', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' }} />
        <View style={{ width: 70, height: 50, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: '#2e9d4b', backgroundColor: '#f0fff4' }} />
        <View style={{ width: 70, height: 50, opacity: 0.5, backgroundColor: '#000000' }}><View style={{ width: 30, height: 30, backgroundColor: '#ff0000' }} /></View>
        <View style={{ width: 70, height: 50, opacity: 0.5, borderRadius: 12, backgroundColor: '#2e9d4b', boxShadow: '0 4px 12px rgba(0,0,0,0.6)' }}><View style={{ position: 'absolute', right: -9, top: -9, width: 20, height: 20, borderRadius: 10, backgroundColor: '#ff0000' }} /></View>
        <View style={{ width: 70, height: 50, overflow: 'hidden', borderRadius: 16, backgroundColor: '#dddddd' }}>
          <View style={{ position: 'absolute', left: 30, top: 10, width: 80, height: 80, backgroundColor: '#7c5cff' }} />
        </View>
        <View style={{ width: 70, height: 50, overflow: 'hidden', backgroundColor: '#dddddd', padding: 12 }}>
          <View style={{ width: 40, height: 60, backgroundColor: '#7c5cff' }}><View style={{ position: 'absolute', right: -9, top: -9, width: 20, height: 20, borderRadius: 10, backgroundColor: '#ff0000' }} /></View>
        </View>
      </View>
      <View style={{ ...row, height: 80 }}>
        <View testID='b-moving' transition={400} style={{ width: 50, height: 50, borderRadius: 8, backgroundColor: '#1677ff', rotate: () => (on() ? 45 : 0), scale: () => (on() ? 1.3 : 1), translateX: () => (on() ? 60 : 0), opacity: () => (on() ? 0.6 : 1) }} />
        <View style={{ flex: 1 }} />
        <Button testID='b-move' title='animate' onPress={() => setOn(!on())} />
      </View>
    </Section>
  );
};

const Controls = () => {
  const [text, setText] = createSignal('');
  const [on, setOn] = createSignal(true);
  const [n, setN] = createSignal(30);
  return (
    <Section title='Controls'>
      <View style={row}>
        <Button title='Button' onPress={() => setOn(!on())} />
        <Button title='disabled' disabled />
        <Switch testID='c-switch' value={on} onValueChange={setOn} />
        <Spinner />
        <Spinner size='large' style={{ color: '#d0021b' }} />
        <Icon path={svgToPath('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/>')} fill style={{ width: 28, height: 28, color: '#e5383b' }} />
      </View>
      <Slider testID='c-slider' min={0} max={100} value={n} onValueChange={setN} />
      <Text testID='c-values' style={note}>{() => `${on() ? 'on' : 'off'} ${Math.round(n())} ${text().length}`}</Text>
      <TextInput placeholder='one line' placeholderColor='#bb8800' maxLength={20} />
      <TextInput placeholder='password' secureTextEntry />
      <TextInput testID='c-area' multiline value={text} onChangeText={setText} placeholder='several lines' style={{ height: 70 }} />
    </Section>
  );
};

const Images = () => (
  <Section title='Image, Svg'>
    <View style={row}>
      {(['cover', 'contain', 'stretch', 'center'] as const).map((m, i) => (
        <Image
          testID={`i-${m}`} src={pixels} resizeMode={m} style={{ width: 70, height: 46, borderRadius: i ? 4 : 23, backgroundColor: '#eeeeee' }}
          onLoad={i ? undefined : (s) => setLoaded(`${s.width}x${s.height}`)}
        />
      ))}
      <Image src={pixels} tintColor='#7c5cff' style={{ width: 46, height: 46 }} />
      <Image testID='i-bad' src='https://example.invalid/none.png' onError={() => setLoaded(loaded() + ' error')} style={{ width: 46, height: 46, backgroundColor: '#ffdddd' }} />
      <Svg
        style={{ width: 60, height: 60 }} color='#2e9d4b'
        markup={`<svg viewBox="0 0 60 60"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#ffd200"/><stop offset="1" stop-color="#f7971e"/></linearGradient></defs>
          <circle cx="30" cy="30" r="26" fill="url(#g)" stroke="currentColor" stroke-width="4"/><g transform="translate(30 30) rotate(20)"><rect x="-10" y="-10" width="20" height="20" rx="4" fill="#ffffff" opacity="0.7"/></g>
          <text x="30" y="36" text-anchor="middle" font-size="16" font-family="sans-serif" font-weight="700">S</text></svg>`}
      />
    </View>
  </Section>
);

const Drawing = () => {
  const [turn, setTurn] = createSignal(0);
  onFrame((now) => setTurn(now / 1000));
  return (
    <Section title='Canvas'>
      <Canvas
        testID='canvas' style={{ height: 120, backgroundColor: '#fafafa' }}
        draw={(ctx, { width }) => {
          const g = ctx.createLinearGradient(0, 0, 100, 0);
          g.addColorStop(0, '#00c6ff');
          g.addColorStop(1, '#0072ff');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.roundRect(8, 8, 100, 50, 12);
          ctx.fill();
          const r = ctx.createRadialGradient(50, 92, 2, 50, 92, 26);
          r.addColorStop(0, '#ffffff');
          r.addColorStop(1, '#ff0066');
          ctx.fillStyle = r;
          ctx.beginPath();
          ctx.arc(50, 92, 24, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#333333';
          ctx.lineWidth = 3;
          ctx.setLineDash([8, 5]);
          ctx.strokeRect(120, 10, 60, 46);
          ctx.setLineDash([]);
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.5)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 4;
          ctx.fillStyle = '#ffd400';
          ctx.fillRect(125, 72, 50, 36);
          ctx.restore();
          // a hole, and what is behind the canvas shows
          ctx.fillStyle = '#7c5cff';
          ctx.fillRect(195, 10, 60, 46);
          ctx.globalCompositeOperation = 'destination-out';
          ctx.beginPath();
          ctx.arc(225, 33, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          ctx.save();
          ctx.beginPath();
          ctx.arc(225, 90, 22, 0, Math.PI * 2);
          ctx.clip();
          ctx.fillStyle = '#2e9d4b';
          ctx.fillRect(200, 60, 25, 60);
          ctx.fillStyle = '#d0021b';
          ctx.fillRect(225, 60, 25, 60);
          ctx.restore();
          ctx.fillStyle = '#222222';
          ctx.font = 'bold 18px sans-serif';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillText('right 中文', width - 8, 8);
          ctx.strokeStyle = '#1677ff';
          ctx.lineWidth = 1;
          ctx.strokeText('outline', width - 8, 34);
          ctx.save();
          ctx.translate(width - 40, 85);
          ctx.rotate(turn());
          ctx.fillStyle = '#e5383b';
          ctx.fillRect(-18, -18, 36, 36);
          ctx.restore();
        }}
      />
    </Section>
  );
};

export const [touches, setTouches] = createSignal('');
const Touches = () => {
  const [at, setAt] = createSignal({ x: 0, y: 0 });
  let from = at();
  return (
    <Section title='Touches'>
      <View
        testID='touch' grabTouches style={{ height: 90, borderRadius: 8, backgroundColor: '#eef0ff', overflow: 'hidden' }}
        onTouch={gesture({
          onStart: () => (from = at()),
          onPan: (g) => setAt({ x: from.x + g.dx, y: from.y + g.dy }),
          onEnd: (g) => (g.dx || g.dy) && setTouches(`pan ${Math.round(at().x)},${Math.round(at().y)}`),
          onTap: (p) => setTouches(`tap ${Math.round(p.x)},${Math.round(p.y)}`),
        })}
      >
        <View style={{ position: 'absolute', left: 20, top: 20, width: 46, height: 46, borderRadius: 23, backgroundColor: '#1677ff', translateX: () => at().x, translateY: () => at().y }} />
      </View>
      <View testID='press' onPress={() => setTouches('press')} onLongPress={() => setTouches('long press')} style={{ padding: 10, borderRadius: 8, backgroundColor: '#e8f1ff' }}>
        <Text>press or hold</Text>
      </View>
      <Text testID='touches' style={note}>{touches}</Text>
    </Section>
  );
};

export const [scrolled, setScrolled] = createSignal('');
export let scroller: Handle;
const Lists = () => {
  const items = createMemo(() => Array.from({ length: 1000 }, (_, i) => i));
  const [page, setPage] = createSignal(0);
  return (
    <Section title='Lists'>
      <List items={items} itemHeight={30} style={{ height: 120, backgroundColor: '#f6f6f8' }} ref={(h) => (scroller = h)} onScroll={(s) => setScrolled(`${Math.round(s.y)}`)}>
        {(n: number) => <View style={{ height: 30, justifyContent: 'center', paddingHorizontal: 10 }}><Text testID={`row-${n}`} style={{ fontSize: 14 }}>{`row ${n} of 1000`}</Text></View>}
      </List>
      <ScrollView testID='pager' horizontal paging page={page} onPage={setPage} style={{ height: 60 }}>
        <For each={['#ffd6d6', '#d6ffd9', '#d6e4ff']}>{(c, i) => <View style={{ width: '100%', height: 60, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}><Text>{() => `page ${i() + 1}`}</Text></View>}</For>
      </ScrollView>
      <View style={row}>
        <Button testID='next' title='next page' onPress={() => setPage((page() + 1) % 3)} />
        <Text testID='page' style={note}>{() => `page ${page()}`}</Text>
      </View>
    </Section>
  );
};

export const [messages, setMessages] = createSignal('');
export const [sender, setSender] = createSignal('');
export const [video, setVideo] = createSignal('');
export let web: Handle;
const Media = () => (
  <Section title='WebView, Video'>
    <WebView
      testID='web' ref={(h) => (web = h)} style={{ height: 70 }} onMessage={(m, from) => (setMessages((messages() + ' ' + m).trim()), setSender(`${from.origin} ${from.mainFrame}`))}
      html='<body style="font:16px sans-serif;background:#fffbe6">page in a web view<script>window.lupine.postMessage("hello")</script></body>'
    />
    <Video src={clip} muted loop resizeMode='contain' onLoad={(s) => setVideo(`${s.width}x${s.height}`)} onError={(e) => setVideo(`error ${e}`)} style={{ height: 90, backgroundColor: '#000000' }} />
    <Text style={note}>{() => `web: ${messages()}  video: ${video()}`}</Text>
  </Section>
);

const groups: [string, (() => Child)[]][] = [
  ['text', [Texts, Boxes]],
  ['controls', [Controls, Images]],
  ['canvas', [Drawing, Touches]],
  ['media', [Lists, Media]],
  ['device', [Device]],
  ['gl', [Graphics]],
  ['more', Features],
  ['touch', [Touch]],
  ['new', [Core2]],
];
export const [group, setGroup] = createSignal(0);

export const App = () => {
  setAppearance('light');
  const [ticks, setTicks] = createSignal(0);
  // in onMount: not while the page is rendered on a server
  onMount(() => {
    const timer = setInterval(() => setTicks((t) => t + 1), 1000);
    onCleanup(() => clearInterval(timer));
  });
  createEffect(() => void ticks());
  return (
    <View style={{ flex: 1, backgroundColor: '#f2f2f7', paddingTop: () => insets().top, paddingBottom: () => insets().bottom }}>
      <View style={{ flexDirection: 'row', padding: 8, gap: 6 }}>
        {groups.map(([name], i) => (
          <View testID={`group-${name}`} onPress={() => setGroup(i)} style={{ flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: () => (group() === i ? '#1677ff' : '#e1e4ea') }}>
            <Text style={{ fontSize: 14, color: () => (group() === i ? '#ffffff' : '#333333') }}>{name}</Text>
          </View>
        ))}
      </View>
      <ScrollView style={{ flex: 1 }}>
        <View style={{ padding: 10, gap: 10 }}>
          {() => groups[group()][1].map((G) => <G />)}
          <Text style={note}>{() => `${Platform.OS}, ${ticks()} s`}</Text>
        </View>
      </ScrollView>
    </View>
  );
};
