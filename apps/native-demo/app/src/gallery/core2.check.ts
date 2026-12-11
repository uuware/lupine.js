// The checks of core2.tsx. pixel: what the screen shows at a point of a view ("r,g,b,a"; the test action 'pixel').
import { createOffscreen, Platform } from 'lupine.native.core';
import { areaText, contentSize, core2Video, setAreaText, videoInfo } from './core2';

type Check = (name: string, actual: unknown, expected?: unknown) => void;
type Until = (fn: () => unknown, ms?: number) => Promise<unknown>;
const native = globalThis.__lupine;
const act = (id: string, action: string, arg?: unknown) => native.test!(id, action, arg);
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const rgba = (id: string, x: number, y: number) => String(act(id, 'pixel', `${x},${y}`)).split(',').map(Number);
const like = (p: number[], c: [number, number, number]) => p.length >= 3 && p.every((v) => !Number.isNaN(v)) && Math.abs(p[0] - c[0]) < 60 && Math.abs(p[1] - c[1]) < 60 && Math.abs(p[2] - c[2]) < 60;
const show = (p: number[]) => p.join(',');

export const checkCore2 = async ({ check, until, shot }: { check: Check; until: Until; shot: (name: string) => Promise<void> }) => {
  await until(() => act('x-scaley', 'width') > 0, 10000);
  await sleep(500);
  const red: [number, number, number] = [255, 0, 0];
  const blue: [number, number, number] = [0, 0, 255];
  const green: [number, number, number] = [0, 170, 0];
  // a mini program cannot read what the screen shows (and Skyline has no text with a gradient)
  const screen = Platform.OS !== 'weapp' && Platform.OS !== 'douyin';
  if (screen) pixelsOfTheScreen(check, red, blue, green);
  // the size of the text of a text area
  check('onContentSize: at the start', await until(() => contentSize().height > 0, 3000), true);
  const one = contentSize().height;
  setAreaText('1\n2\n3\n4\n5\n6');
  check('onContentSize: more lines, taller', await until(() => contentSize().height > one * 2.5, 3000) || `${one} -> ${contentSize().height}`);
  const six = contentSize().height;
  setAreaText('one line');
  check('onContentSize: fewer lines, lower again', await until(() => contentSize().height < six / 2, 3000) || `${six} -> ${contentSize().height}`);
  act('x-area', 'focus');
  await sleep(300);
  act('x-area', 'type', '\nmore\nlines');
  check('onContentSize: typed lines', await until(() => contentSize().height > one * 1.8, 3000) || `${one} -> ${contentSize().height} (${JSON.stringify(areaText())})`);
  act('x-area', 'blur');
  await shot('core2');
  // where a video is
  check('Video: onLoad has the duration', await until(() => videoInfo().duration > 0.5, 10000) || videoInfo().duration);
  check('Video: onProgress while it plays', await until(() => videoInfo().progress >= 3 && videoInfo().furthest > 0.2, 8000) || JSON.stringify(videoInfo()));
  core2Video.command('seek', 0.1);
  check('Video: onProgress after a seek', await until(() => videoInfo().position < 0.6, 3000) || videoInfo().position);
  // a gradient that cuts out of a canvas (offscreen: exact; on the screen: through the white behind)
  const off = createOffscreen(20, 1) as any;
  const c = off.getContext('2d');
  c.fillStyle = '#ff0000';
  c.fillRect(0, 0, 20, 1);
  c.globalCompositeOperation = 'destination-out';
  const g = c.createLinearGradient(0, 0, 20, 0);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 20, 1);
  const alpha = (x: number) => c.getImageData(x, 0, 1, 1).data[3];
  check('canvas: destination-out with a gradient (offscreen)', `${alpha(0) < 40} ${alpha(10) > 80 && alpha(10) < 180} ${alpha(19) > 200}`, 'true true true');
  if (screen) {
    check('canvas: destination-out with a gradient (on the screen, left: white)', show(rgba('x-cut', 3, 15)), (v: string) => like(v.split(',').map(Number), [255, 255, 255]));
    check('canvas: destination-out with a gradient (on the screen, right: red)', show(rgba('x-cut', 196, 15)), (v: string) => like(v.split(',').map(Number), [255, 30, 30]));
    // the border of a scroll view
    check('ScrollView: its border', show(rgba('x-scroll', 1, 30)), (v: string) => like(v.split(',').map(Number), [255, 0, 255]));
    check('ScrollView: inside the border', show(rgba('x-scroll', 100, 30)), (v: string) => !like(v.split(',').map(Number), [255, 0, 255]));
  }
  // the place on the screen
  check('screenY', Number(act('x-scroll', 'screenY')) > 0 || act('x-scroll', 'screenY'));
};

/** what the screen shows at points of transformed views and of a text with a gradient */
const pixelsOfTheScreen = (check: Check, red: [number, number, number], blue: [number, number, number], green: [number, number, number]) => {
  // transforms: the layout keeps the box; what is drawn is smaller
  check('scaleY: the middle is drawn', show(rgba('x-scaley', 50, 20)), (v: string) => like(v.split(',').map(Number), red));
  check('scaleY: not the top', show(rgba('x-scaley', 50, 4)), (v: string) => !like(v.split(',').map(Number), red));
  check('rotateX: the middle is drawn', show(rgba('x-rotx', 50, 20)), (v: string) => like(v.split(',').map(Number), blue));
  check('rotateX: not the top', show(rgba('x-rotx', 50, 3)), (v: string) => !like(v.split(',').map(Number), blue));
  check('rotateY: the middle is drawn', show(rgba('x-roty', 50, 20)), (v: string) => like(v.split(',').map(Number), green));
  check('rotateY: not the left', show(rgba('x-roty', 4, 20)), (v: string) => !like(v.split(',').map(Number), green));
  check('scaleX -1: the orange part on the right', show(rgba('x-scalex', 90, 20)), (v: string) => like(v.split(',').map(Number), [255, 136, 0]));
  check('scaleX -1: gray on the left', show(rgba('x-scalex', 10, 20)), (v: string) => like(v.split(',').map(Number), [221, 221, 221]));
  // text with a gradient: reddish letters on the left, bluish on the right
  const width = Number(act('x-grad', 'width'));
  const height = Number(act('x-grad', 'height'));
  const scan = (from: number, to: number, want: (p: number[]) => boolean) => {
    for (let y = Math.round(height * 0.35); y <= Math.round(height * 0.65); y += 3)
      for (let x = Math.round(width * from); x < width * to; x += 2) {
        const p = rgba('x-grad', x, y);
        if (want(p)) return true;
      }
    return false;
  };
  check('textGradient: red letters on the left', scan(0.02, 0.25, (p) => p[0] > 150 && p[2] < 110 && p[1] < 110));
  check('textGradient: blue letters on the right', scan(0.75, 0.98, (p) => p[2] > 150 && p[0] < 110 && p[1] < 110));
};
