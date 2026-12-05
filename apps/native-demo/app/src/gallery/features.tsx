import { Button, Canvas, Child, createEffect, createSignal, Handle, Image, loadFont, measureText, native, onURL, ScrollView, setAppearance, Show, Switch, Text, TextInput, Video, View } from 'lupine.native.core';
import { serverAddress, socketAddress } from '../server';
import { createSwipeBack } from 'lupine.native.components';
import blocks from '../../assets/blocks.ttf';

const Section = (p: { title: string; children?: Child }) => (
  <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#ffffff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
    <Text style={{ fontSize: 16, fontWeight: '700', color: '#222222' }}>{p.title}</Text>
    {p.children}
  </View>
);
const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 } as const;
const note = { fontSize: 13, color: '#666666' };

/** what the checks talk to: /api/check of the API of this app (apps/native-demo/api/src/service/check-api.ts) */
export const checkUrl = (path: string) => `${serverAddress()}/api/check${path}`;
export const checkSocket = () => socketAddress('/api/check/ws');

export const font = 'Lupine Blocks';
export const [painted, setPainted] = createSignal('');
export let paintings = 0;
export const loadBlocks = () => loadFont(font, blocks);
export const [probe, setProbe] = createSignal(0);
export let probed: Handle;
/** measured while it is being created, before anything is on the screen */
export let early = '';
const Probe = () => {
  createEffect(() => {
    const m = probed.measure();
    early = `${Math.round(m.width)} ${Math.round(m.height)} ${Math.round(m.x)} ${Math.round(m.pageX)} ${Math.round(m.pageY)}`;
  });
  return (
    <View style={{ marginLeft: 17, alignSelf: 'flex-start' }}>
      <View ref={(h) => (probed = h)} style={{ width: probe, height: 45, marginLeft: 5, backgroundColor: '#c8e6ff' }} />
    </View>
  );
};
const Measure = () => (
  <Section title='Measure'>
    <Show when={() => probe() > 0}><Probe /></Show>
  </Section>
);

const Fonts = () => (
  <Section title='Fonts'>
    <Text testID='f-text' style={{ fontFamily: font, fontSize: 20, alignSelf: 'flex-start', backgroundColor: '#eef4ff' }}>abc 123</Text>
    <Text style={{ fontSize: 15 }}>
      a part <Text style={{ color: '#1677ff' }}>in color</Text>
    </Text>
    <View style={row}>
      <TextInput value='in a field' style={{ fontFamily: font, fontSize: 14, width: 220 }} />
      <Button testID='f-button' title='press' style={{ fontFamily: font, fontSize: 14 }} onPress={() => loadBlocks()} />
    </View>
    <Canvas
      testID='f-canvas' style={{ height: 40, backgroundColor: '#fafafa' }}
      draw={(ctx) => {
        ctx.font = `20px "${font}"`;
        ctx.fillStyle = '#e5383b';
        ctx.fillText('canvas 1', 4, 28);
        paintings++;
        setPainted(`${Math.round(measureText('abcd', `20px "${font}"`).width)}`);
      }}
    />
    <Button testID='f-load' title='load the font' onPress={() => loadBlocks()} />
  </Section>
);

export const [pressed, setPressed] = createSignal('');
export const [textBox, setTextBox] = createSignal('');
const Parts = () => {
  const [n, setN] = createSignal(0);
  return (
    <Section title='Parts of a text'>
      <View testID='p-around' onPress={() => setPressed('around')}>
        <Text testID='p-text' style={{ fontSize: 16, lineHeight: 24 }} onLayout={(l) => setTextBox(`${Math.round(l.width)}x${Math.round(l.height)}`)}>
          I have read the <Text style={{ color: '#1677ff', textDecorationLine: 'underline' }} onPress={() => setPressed('terms')}>terms</Text> and the{' '}
          <Text style={{ color: '#d0021b' }} onPress={() => (setN(n() + 1), setPressed(`privacy ${n()}`))}>privacy policy ({n})</Text>.
        </Text>
      </View>
      <Text testID='p-pressed' style={note}>{pressed}</Text>
      <Text selectable testID='p-selectable' style={{ fontSize: 15, color: '#333333' }}>This text can be selected, 你好 🙂, and copied.</Text>
    </Section>
  );
};

export const [keys, setKeys] = createSignal<string[]>([]);
native.on('key', (k) => setKeys((list) => [...list, k]));
export const [over, setOver] = createSignal('');
export const [inner, setInner] = createSignal(0);
const Input = () => (
  <Section title='Keys, mouse'>
    <Text testID='k-keys' style={note}>{() => `keys: ${keys().slice(-6).join('  ')}`}</Text>
    <View style={row}>
      <View testID='k-hover' onHover={(inside) => setOver(over() + (inside ? '+' : '-'))} style={{ padding: 10, borderRadius: 8, backgroundColor: () => (over().endsWith('+') ? '#ffd6a5' : '#e8f1ff') }}><Text>{() => `mouse ${over()}`}</Text></View>
      <View testID='k-grab' grabTouches onTouch={() => {}} style={{ padding: 10, borderRadius: 8, backgroundColor: '#eef0ff' }}>
        <View testID='k-inner' onPress={() => setInner(inner() + 1)} style={{ padding: 6, borderRadius: 6, backgroundColor: '#c9d4ff' }}><Text>{() => `pressed ${inner()}`}</Text></View>
      </View>
    </View>
  </Section>
);

export const labels = [11, 13, 15].flatMap((size) => ['OK now', 'Two words', 'New item 12', 'Wave form'].map((text, i) => ({ id: `l-${size}-${i}`, size, text, pad: [4, 12, 20, 5.5][i], weight: i % 2 ? ('700' as const) : ('400' as const) })));
export const widths = [65, 100, 125, 145, 190, 230];
const Looks = () => (
  <Section title='Looks of a text'>
    <Text testID='n-plain' style={{ fontSize: 20, alignSelf: 'flex-start' }}>xabc</Text>
    <Text testID='n-family' style={{ fontSize: 20, alignSelf: 'flex-start' }}>x<Text style={{ fontFamily: font }}>abc</Text></Text>
    <Text style={{ fontSize: 16, lineHeight: 30, backgroundColor: '#eef4ff' }}>
      plain <Text style={{ fontStyle: 'italic' }}>italic</Text> <Text style={{ fontFamily: 'monospace' }}>mono</Text> <Text style={{ fontFamily: 'serif', fontStyle: 'italic', fontWeight: '700' }}>all</Text> <Text style={{ backgroundColor: '#ffe066' }}>marked gjp</Text> end
    </Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {labels.map((l) => <Text testID={l.id} style={{ fontSize: l.size, fontWeight: l.weight, paddingHorizontal: l.pad, paddingVertical: 2, backgroundColor: '#dff5e1' }}>{l.text}</Text>)}
    </View>
    {widths.map((w) => <View style={{ width: w, flexDirection: 'row' }}><View style={{ width: 20 }} /><View style={{ flexShrink: 1, backgroundColor: '#f2f2f7' }}><Text testID={`w-${w}`} style={{ fontSize: 13, lineHeight: 18 }}>You have <Text style={{ fontWeight: '900' }}>12 new messages</Text> and <Text style={{ fontWeight: '900' }}>3 calls</Text></Text></View></View>)}
  </Section>
);

export const [pictures, setPictures] = createSignal('');
const add = (s: string) => setPictures((pictures() + ' ' + s).trim());
export const [session, setSession] = createSignal<string>('lupine');
const Pictures = () => (
  <Section title='Pictures with headers'>
    <View style={row}>
      <Image testID='h-ok' src={checkUrl('/picture.png')} headers={() => ({ 'x-session': session() })} onLoad={(s) => add(`loaded ${s.width}x${s.height}`)} onError={() => add('refused')} style={{ width: 60, height: 46, backgroundColor: '#eeeeee' }} />
      <Image testID='h-none' src={checkUrl('/picture.png')} onError={() => add('none')} style={{ width: 60, height: 46, backgroundColor: '#ffdddd' }} />
      <Video src={checkUrl('/clip.mp4')} headers={{ 'x-session': 'lupine' }} muted loop onLoad={(s) => add(`video ${s.width}x${s.height}`)} onError={(e) => add(`video error ${e}`)} style={{ width: 90, height: 60, backgroundColor: '#000000' }} />
    </View>
    <Text style={note}>{pictures}</Text>
  </Section>
);

export const [said, setSaid] = createSignal('');
const Sockets = () => {
  let socket: WebSocket | undefined;
  const log = (s: string) => setSaid(s);
  return (
    <Section title='WebSocket'>
      <View style={row}>
        <Button title='connect' onPress={() => {
          socket = new WebSocket(checkSocket(), 'echo');
          socket.binaryType = 'arraybuffer';
          socket.onopen = () => log(`open ${socket!.protocol}`);
          socket.onmessage = (e) => log(typeof e.data === 'string' ? `text ${e.data}` : `${e.data.byteLength} bytes`);
          socket.onerror = () => log('error');
          socket.onclose = (e) => log(`closed ${e.code} ${e.reason}`);
        }} />
        <Button title='text' onPress={() => socket?.send('hello 你')} />
        <Button title='bytes' onPress={() => socket?.send(new Uint8Array(1000))} />
        <Button title='close' onPress={() => socket?.close(1000, 'enough')} />
      </View>
      <Text style={note}>{said}</Text>
    </Section>
  );
};

export const [refreshed, setRefreshed] = createSignal(0);
export const [refreshing, setRefreshing] = createSignal(false);
const Refresh = () => (
  <Section title='Pull to refresh'>
    <ScrollView
      testID='r-scroll' style={{ height: 130, backgroundColor: '#f6f6f8', borderRadius: 8 }} refreshing={refreshing}
      onRefresh={() => {
        setRefreshed(refreshed() + 1);
        setRefreshing(true);
        setTimeout(() => setRefreshing(false), 1500);
      }}
    >
      {Array.from({ length: 8 }, (_, i) => <Text style={{ padding: 10, fontSize: 14, color: '#333333' }}>{`row ${i + 1}`}</Text>)}
    </ScrollView>
    <Text testID='r-count' style={note}>{() => `refreshed ${refreshed()}`}</Text>
  </Section>
);

export const [backs, setBacks] = createSignal(0);
const Swipe = () => {
  const swipe = createSwipeBack({ top: 0, width: 260, back: () => setBacks(backs() + 1) });
  return (
    <Section title='Swipe back'>
      <View style={{ width: 260, height: 70, overflow: 'hidden', borderRadius: 8, backgroundColor: '#ffd6a5' }}>
        <View
          testID='s-page' transition={() => (swipe.x() === null ? 240 : 0)}
          style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#caffbf', alignItems: 'center', justifyContent: 'center', translateX: () => swipe.x() ?? 0 }}
        >
          <Text>{() => `drag from the left edge, ${backs()} times back`}</Text>
          <swipe.Edge testID='s-edge' />
        </View>
      </View>
    </Section>
  );
};

export const [url, setUrl] = createSignal('');
onURL(setUrl);
const Appearance = () => {
  const [dark, setDark] = createSignal(false);
  return (
    <Section title='Appearance, links'>
      <View style={{ padding: 10, borderRadius: 8, gap: 8, backgroundColor: () => (dark() ? '#1c1c1e' : '#f2f2f7') }}>
        <View style={row}>
          <Switch testID='a-dark' value={dark} onValueChange={(on) => (setDark(on), setAppearance(on ? 'dark' : 'light'))} />
          <Switch />
          <Button title='Button' />
        </View>
        <TextInput testID='a-input' value='follows the appearance' />
        <TextInput placeholder='placeholder' />
        <Text>text without a color</Text>
      </View>
      <Text testID='a-url' style={note}>{() => `link: ${url()}`}</Text>
    </Section>
  );
};

export const Features = [Appearance, Refresh, Parts, Measure, Fonts, Input, Looks, Pictures, Swipe, Sockets];
