// What is drawn, again in every frame: how many frames per second, and how long one takes to paint (Windows and Wine).
import { Canvas, createSignal, flush, GL, Handle, onFrame, ScrollView, Text, View } from 'lupine.native.core';
import { act, log, wait } from './report';

const [scene, setScene] = createSignal('');
const [t, setT] = createSignal(0);

const card = (i: number) => (
  <View style={{ flexDirection: 'row', margin: 8, padding: 14, borderRadius: 14, backgroundColor: '#fff', boxShadow: '0 3px 10px #00000033', gap: 12 }}>
    <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: ['#1677ff', '#52c41a', '#fa8c16', '#eb2f96'][i % 4] }} />
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={{ fontSize: 18, fontWeight: 'bold' }}>{`Title of row ${i}`}</Text>
      <Text style={{ fontSize: 14, color: '#666' }}>The quick brown fox jumps over the lazy dog, 敏捷的棕色狐狸跳过了懒狗, again and again and again until the line is full of words.</Text>
    </View>
  </View>
);
const rows = (n: number) => Array.from({ length: n }, (_, i) => card(i));

const shapes = (ctx: any, { width, height }: { width: number; height: number }, time: number) => {
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 400; i++) {
    const a = i * 0.7 + time;
    const [x, y] = [width / 2 + Math.cos(a) * (40 + i * 1.4), height / 2 + Math.sin(a * 1.3) * (30 + i)];
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = `hsl(${(i * 13) % 360}, 80%, 60%)`;
    ctx.beginPath();
    ctx.arc(x, y, 6 + (i % 9), 0, 6.3);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 30, y + 12);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  for (let i = 0; i < 20; i++) ctx.fillText(`score ${i} ${time.toFixed(2)}`, 20 + (i % 4) * 160, 40 + Math.floor(i / 4) * 30);
};

let gl: any = null;
let scroller: Handle | null = null;
let top = 0;
const scenes: { [name: string]: () => any } = {
  // a long page of cards with shadows and text
  list: () => <ScrollView ref={(h: Handle) => void (scroller = h)} style={{ flex: 1 }}>{rows(120)}</ScrollView>,
  // ten of them become transparent and come back, together
  fade: () => <View style={{ flex: 1, opacity: () => 0.5 + 0.5 * Math.abs(Math.sin(t())) }}>{rows(10)}</View>,
  // ten of them move, each in its own way
  move: () => <View style={{ flex: 1 }}>{Array.from({ length: 10 }, (_, i) => <View style={{ translateX: () => Math.sin(t() + i) * 200 }}>{card(i)}</View>)}</View>,
  // 400 circles, 400 lines and 20 texts on a canvas
  canvas: () => <Canvas style={{ flex: 1 }} draw={(c, s) => shapes(c, s, t())} />,
  // something small moves over a canvas that stays
  still: () => (
    <View style={{ flex: 1 }}>
      <Canvas style={{ flex: 1 }} draw={(c, s) => shapes(c, s, 1)} />
      <View style={{ position: 'absolute', left: 100, top: 100, width: 80, height: 80, borderRadius: 40, backgroundColor: 'red', translateX: () => 400 + Math.sin(t()) * 400 }} />
    </View>
  ),
  gl: () => <GL style={{ flex: 1 }} onContext={(c: any) => void (gl = c)} />,
};
export const Scene = () => <View style={{ flex: 1, backgroundColor: '#f2f3f5' }}>{() => scenes[scene()]?.()}</View>;

export const draw = async (names: string[]) => {
  for (const name of names) {
    gl = null;
    setScene(name);
    flush();
    await wait(1200);
    act('', 'paints');
    let frames = 0;
    const from = Date.now();
    const stop = onFrame(() => {
      frames++;
      setT(t() + 0.03);
      if (name === 'list') scroller?.scrollTo({ y: (top = Math.max(0, top + 40 * (Math.floor(frames / 60) % 2 ? -1 : 1))), animated: false });
      if (name === 'gl' && gl) {
        gl.clearColor(Math.abs(Math.sin(t())), 0.3, 0.5, 1);
        gl.clear(0x4000);
      }
    });
    await wait(6000);
    stop();
    const seconds = (Date.now() - from) / 1000;
    const [count, sum, longest] = String(act('', 'paints') || '').split(',').map(Number);
    log({ suite: 'draw', name, fps: frames / seconds, ...(count ? { paint: sum / count, longest } : {}) });
  }
  setScene('');
};
