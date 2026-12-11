/// <reference path="./globals.d.ts" />
// What the native shell provides. Must match cpp/lupine/runtime.cpp.
interface LupineNative {
  platform: 'android' | 'ios' | 'macos' | 'windows' | 'harmony' | 'weapp' | 'douyin' | 'minigame';
  language: string;
  /** a runtime in JavaScript (mini programs): it has its own console and timers */
  js?: boolean;
  root: number;
  createNode(type: string): number;
  setProp(node: number, name: string, value: unknown): void;
  setStyle(node: number, name: string, value: unknown): void;
  listen(node: number, event: string): void;
  /** before: 0 = at the end */
  insert(parent: number, child: number, before: number): void;
  remove(node: number): void;
  setTimer(id: number, ms: number): void;
  log(level: number, message: string): void;
  /** width,height,top,right,bottom,left,dark */
  windowInfo(): string;
  getItem(key: string): string | undefined;
  setItem(key: string, value: string | null): void;
  documents: string;
  cache: string;
  draw(node: number, commands: ArrayBuffer, texts: string): void;
  /** a runtime in JavaScript (mini programs): paint a canvas with the 2D context of its platform instead of draw */
  paint?(node: number, width: number, height: number, paint: (ctx: any) => void): void;
  /** a mini program: whether the app has an onBack (its page takes the back button only then: it can't exit by itself) */
  backWanted?(on: boolean): void;
  command(node: number, name: string, value?: unknown): void;
  /** x,y,width,height,pageX,pageY */
  measure(node: number): string;
  requestFrame(): void;
  /** texts look up their fonts again and are laid out */
  fontsChanged(): void;
  // a mini game: a font file for the canvas (wx.loadFont)
  loadFont?(family: string, src: string): Promise<void>;
  /** ms, monotonic */
  now(): number;
  call(id: number, name: string, ...args: unknown[]): void;
  callSync(name: string, ...args: unknown[]): any;
  /** an object whose collection frees a node or buffer of the audio engine, or picture -id; bytes: how large that is */
  handle(id: number, bytes?: number): object;
  /** Only in builds with LUPINE_TESTING. testID '' is the root. See cpp/lupine/host.h */
  test?(testID: string, action: string, arg?: unknown): any;
  /** where numbers that the app gives to native things may start (a reloaded app has new ones) */
  idBase?: number;
  /** Only in builds of lupine-native dev (LUPINE_DEV): the app again with this code, after the current call */
  reload?(code: ArrayBuffer | string, url: string): void;
  /** Only with LUPINE_DEV: a page with the error over the app; '' takes it away */
  showError?(text: string): void;
}

declare var __lupine: LupineNative;
declare var __lupineEvent: (node: number, name: string, payload?: any) => void;
declare var __lupineTimer: (id: number) => void;
declare var __lupineFrame: (ms: number) => void;
declare var __lupineAnswer: (id: number, ok: boolean, value: any) => void;
