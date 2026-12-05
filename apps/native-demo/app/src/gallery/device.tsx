import {
  biometrics,
  brightness,
  Button,
  Camera,
  CameraHandle,
  Child,
  createSignal,
  deviceInfo,
  DeviceMotion,
  geolocation,
  Image,
  networkState,
  notifications,
  onCleanup,
  onMotion,
  onNotification,
  openSettings,
  Position,
  requestReview,
  secureStorage,
  Show,
  speak,
  stopSpeaking,
  Text,
  vibrate,
  Video,
  View,
  volume,
} from 'lupine.native.core';

const Section = (p: { title: string; children?: Child }) => (
  <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#ffffff', boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }}>
    <Text style={{ fontSize: 16, fontWeight: '700', color: '#222222' }}>{p.title}</Text>
    {p.children}
  </View>
);
const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 } as const;
const note = { fontSize: 13, color: '#666666' };

const [said, setSaid] = createSignal('');
const report = (what: string, p: Promise<unknown>) => void p.then((v) => setSaid(`${what}: ${v === undefined ? 'done' : v}`), (e) => setSaid(`${what}: ${e.message}`));
onNotification((n) => setSaid(`notification ${n.id} ${JSON.stringify(n.data)}`));

const Info = () => {
  const i = deviceInfo();
  return (
    <Section title='Device'>
      <Text testID='d-info' style={note}>{Object.entries(i).map(([k, v]) => `${k} ${v}`).join('\n')}</Text>
      <Text testID='d-network' style={note}>{() => `network ${networkState().kind}, ${networkState().online ? 'online' : 'offline'}`}</Text>
      <View style={row}>
        <Button title='vibrate' onPress={() => vibrate([100, 60, 100, 60, 400])} />
        <Button title='brightness' onPress={() => report('brightness', brightness.get().then((b) => brightness.set(b > 0.5 ? 0.2 : 1).then(() => b)))} />
        <Button title='volume' onPress={() => report('volume', volume())} />
        <Button title='settings' onPress={() => report('settings', openSettings())} />
        <Button title='review' onPress={() => report('review', requestReview())} />
      </View>
      <View style={row}>
        <Button title='secure' onPress={() => report('secure', secureStorage.set('k', String(Date.now())).then(() => secureStorage.get('k')))} />
        <Button title='biometrics' onPress={() => report('biometrics', biometrics.available().then((a) => (a === 'none' ? a : biometrics.authenticate('To try it out').then((ok) => `${a} ${ok}`))))} />
        <Button testID='d-speak' title='speak' onPress={() => report('speak', speak('One, two, three. Testing the voice.', { lang: 'en-US' }))} />
        <Button title='stop' onPress={stopSpeaking} />
      </View>
      <View style={row}>
        <Button title='in 10 s' onPress={() => report('schedule', notifications.requestPermission().then((p) => notifications.schedule({ id: 'ten', title: 'Ten seconds', body: 'have passed', after: 10000, data: { from: 'gallery' } }).then(() => p)))} />
        <Button title='daily' onPress={() => report('schedule', notifications.schedule({ id: 'daily', title: 'Good morning', at: new Date().setHours(8, 0, 0, 0), repeat: 'day' }))} />
        <Button title='pending' onPress={() => report('pending', notifications.pending().then((l) => l.map((n) => `${n.id} ${new Date(n.at).toISOString()}`).join(', ')))} />
        <Button title='cancel' onPress={() => report('cancel', notifications.cancelAll())} />
        <Button title='badge' onPress={() => report('badge', notifications.setBadge(3))} />
      </View>
      <Text testID='d-said' style={{ fontSize: 14, color: '#1677ff' }}>{said}</Text>
    </Section>
  );
};

const at = (p: Position) => `${p.latitude.toFixed(5)} ${p.longitude.toFixed(5)} ±${Math.round(p.accuracy)} m`;
const vector = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z].map((n) => n.toFixed(1)).join(' ');
const Where = () => {
  const [places, setPlaces] = createSignal('');
  const [motion, setMotion] = createSignal<DeviceMotion | string>('');
  let stop = () => {};
  onCleanup(() => stop());
  return (
    <Section title='Location, motion'>
      <View style={row}>
        <Button title='where' onPress={() => report('location', geolocation.get().then(at))} />
        <Button title='watch' onPress={() => (stop(), (stop = geolocation.watch((p) => setPlaces(at(p)), { onError: setPlaces })))} />
        <Button title='motion' onPress={() => (stop(), (stop = onMotion(setMotion, { onError: setMotion })))} />
        <Button title='stop' onPress={() => stop()} />
      </View>
      <Text style={note}>{places}</Text>
      <Text style={{ ...note, fontFamily: 'monospace' }}>
        {() => {
          const m = motion();
          if (typeof m === 'string') return m;
          const o = m.orientation;
          return `moving   ${vector(m.acceleration)}\n+gravity ${vector(m.accelerationIncludingGravity)}\nturning  ${vector(m.rotationRate)}\nturned   ${vector({ x: o.alpha, y: o.beta, z: o.gamma })}`;
        }}
      </Text>
    </Section>
  );
};

export let camera: CameraHandle | undefined;
export const [cameraOpen, setCameraOpen] = createSignal(false);
export const [cameraState, setCameraState] = createSignal('');
export const [facing, setFacing] = createSignal<'back' | 'front'>('back');
export const [torch, setTorch] = createSignal(false);
export const [code, setCode] = createSignal('');
export const [photo, setPhoto] = createSignal('');
export const [movie, setMovie] = createSignal('');
export const [seen, setSeen] = createSignal('');
const Cameras = () => (
  <Section title='Camera'>
    <View style={row}>
      <Button testID='d-camera' title='open / close' onPress={() => (setCameraState(''), setCameraOpen(!cameraOpen()))} />
      <Button title='turn' onPress={() => setFacing(facing() === 'back' ? 'front' : 'back')} />
      <Button title='torch' onPress={() => setTorch(!torch())} />
      <Button title='photo' onPress={() => report('photo', camera!.takePhoto().then((p) => (setPhoto(p), p)))} />
      <Button title='record' onPress={() => report('record', camera!.startVideo())} />
      <Button title='stop' onPress={() => report('video', camera!.stopVideo().then((p) => (setMovie(p), p)))} />
    </View>
    <Text testID='d-state' style={note}>{() => `${cameraState()} ${code()}`}</Text>
    <Show when={cameraOpen}>
      <Camera
        testID='camera' facing={facing} torch={torch} onReady={() => setCameraState('ready')} onError={(e) => (e.startsWith('barcodes') ? setCode(e) : setCameraState(`error: ${e}`))} onBarcode={(b) => setCode(`${b.format} ${b.text}`)}
        ref={(c) => (camera = c)} style={{ height: 240, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000000' }}
      />
    </Show>
    <View style={row}>
      <Show when={photo}><Image testID='d-photo' src={photo} onLoad={(s) => setSeen(`${seen()} photo ${s.width}x${s.height}`.trim())} resizeMode='contain' style={{ width: 110, height: 150, backgroundColor: '#eeeeee' }} /></Show>
      <Show when={movie}><Video src={movie} loop muted resizeMode='contain' onLoad={(s) => setSeen(`${seen()} video ${s.width}x${s.height}`.trim())} onError={(e) => setSeen(`${seen()} video ${e}`.trim())} style={{ width: 110, height: 150, backgroundColor: '#eeeeee' }} /></Show>
    </View>
    <Text style={note}>{seen}</Text>
  </Section>
);

export const Device = () => [<Cameras />, <Info />, <Where />];
