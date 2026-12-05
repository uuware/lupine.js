import { Button, Canvas, Context2D, createSignal, For, insets, onCleanup, onMount, storage, Text, View } from 'lupine.native.core';
import { serverAddress, socketAddress } from '../server';

// A whiteboard for several people: what one draws, the others see while it is drawn (a WebSocket of the API of this
// app, apps/native-demo/api/src/service/board-api.ts). The strokes stay on the server for a day; at most 10 people.

type Stroke = { id: string; color: string; width: number; pts: number[] };
type Member = { id: string; name: string; color: string };

const name = () => {
  let value = storage.get('board-name');
  if (!value) storage.set('board-name', (value = `Guest ${100 + Math.floor(Math.random() * 900)}`));
  return value;
};

export const App = (p: { room?: string } = {}) => {
  const room = p.room || 'main';
  const [status, setStatus] = createSignal('connecting');
  const [members, setMembers] = createSignal<Member[]>([]);
  const [me, setMe] = createSignal<Member | undefined>(undefined);
  const [version, setVersion] = createSignal(0);
  const strokes: Stroke[] = [];
  const live = new Map<string, Stroke>(); // being drawn, by anybody
  const redraw = () => setVersion(version() + 1);
  let socket: WebSocket | undefined;
  let stopped = false;
  let size = { width: 1, height: 1 };

  const add = (stroke: Stroke) => {
    live.delete(stroke.id);
    if (!strokes.some((s) => s.id === stroke.id)) strokes.push(stroke);
  };
  const load = async () => {
    try {
      const json = await (await fetch(`${serverAddress()}/api/board/${room}`)).json();
      for (const stroke of json.strokes || []) add(stroke);
      redraw();
    } catch {
      // the next connection loads them again
    }
  };
  const send = (msg: object) => socket?.readyState === 1 && socket.send(JSON.stringify(msg));

  const connect = () => {
    if (stopped) return;
    setStatus('connecting');
    const ws = (socket = new WebSocket(socketAddress(`/api/board/ws/${room}?name=${encodeURIComponent(name())}`)));
    ws.onmessage = (e) => {
      const msg = JSON.parse(String(e.data));
      if (msg.t === 'welcome') {
        setMe({ id: msg.id, name: msg.name, color: msg.color });
        setStatus('online');
        load();
      } else if (msg.t === 'members') setMembers(msg.members);
      else if (msg.t === 'move') {
        const stroke: Stroke = live.get(msg.id) || { id: msg.id, color: msg.color, width: msg.width, pts: [] };
        stroke.pts.push(...msg.pts);
        live.set(msg.id, stroke);
        redraw();
      } else if (msg.t === 'stroke') {
        add(msg.stroke);
        redraw();
      } else if (msg.t === 'clear') {
        strokes.length = 0;
        live.clear();
        redraw();
      }
    };
    ws.onclose = (e) => {
      if (socket !== ws) return;
      socket = undefined;
      setMembers([]);
      if (e.code === 4013) return setStatus('full: 10 people are drawing');
      setStatus('offline');
      // the server restarted or the network is gone: again, then the strokes again
      if (!stopped) setTimeout(connect, 2000);
    };
  };
  onMount(connect);
  onCleanup(() => {
    stopped = true;
    socket?.close();
  });

  // drawing: the new points go out 20 times a second, the whole line when the finger is lifted
  let mine: Stroke | undefined;
  let sent = 0;
  let count = 0;
  const flush = () => {
    if (!mine || mine.pts.length <= sent) return;
    send({ t: 'move', id: mine.id, width: mine.width, pts: mine.pts.slice(sent) });
    sent = mine.pts.length;
  };
  onMount(() => {
    const timer = setInterval(flush, 50);
    onCleanup(() => clearInterval(timer));
  });
  const touch = (e: { type: string; point: { x: number; y: number } }) => {
    const x = e.point.x / size.width;
    const y = e.point.y / size.height;
    if (e.type === 'start') {
      mine = { id: `${me()?.id || 'local'}-${++count}`, color: me()?.color || '#222222', width: 3, pts: [x, y] };
      sent = 0;
      live.set(mine.id, mine);
    } else if (mine && e.type === 'move') mine.pts.push(x, y);
    else if (mine) {
      if (e.type === 'end') mine.pts.push(x, y);
      flush();
      send({ t: 'stroke', stroke: { id: mine.id, width: mine.width, pts: mine.pts } });
      add(mine);
      mine = undefined;
    }
    redraw();
  };

  const draw = (ctx: Context2D, s: { width: number; height: number }) => {
    version();
    size = s;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, s.width, s.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of [...strokes, ...live.values()]) {
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.beginPath();
      ctx.moveTo(stroke.pts[0] * s.width, stroke.pts[1] * s.height);
      for (let i = 2; i < stroke.pts.length; i += 2) ctx.lineTo(stroke.pts[i] * s.width, stroke.pts[i + 1] * s.height);
      if (stroke.pts.length === 2) ctx.lineTo(stroke.pts[0] * s.width + 0.1, stroke.pts[1] * s.height);
      ctx.stroke();
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f0f0f3', paddingTop: () => insets().top + 8, paddingBottom: () => insets().bottom + 64, paddingHorizontal: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 22, fontWeight: 'bold', color: '#222222' }}>Whiteboard</Text>
        <Button testID='board-clear' title='Clear' disabled={() => status() !== 'online'} onPress={() => (send({ t: 'clear' }), (strokes.length = 0), live.clear(), redraw())} />
      </View>
      <Text testID='board-status' style={{ fontSize: 13, color: () => (status() === 'online' ? '#30a46c' : '#c0392b') }}>
        {() => (status() === 'online' ? `${me()?.name} in "${room}"` : status())}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Text testID='board-members' style={{ fontSize: 13, color: '#555555' }}>{() => `${members().length} here:`}</Text>
        <For each={members}>
          {(m) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: m.color }} />
              <Text style={{ fontSize: 13, color: '#333333' }}>{m.id === me()?.id ? `${m.name} (me)` : m.name}</Text>
            </View>
          )}
        </For>
      </View>
      <Canvas testID='board-canvas' onTouch={touch} draw={draw} style={{ flex: 1, borderRadius: 10, borderWidth: 1, borderColor: '#dddddd' }} />
      <Text testID='board-count' style={{ fontSize: 12, color: '#777777' }}>{() => (version(), `${strokes.length} strokes`)}</Text>
    </View>
  );
};
