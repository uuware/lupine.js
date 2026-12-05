/// <reference path="./globals.d.ts" />
// What the native shell provides. Must match cpp/lupine/runtime.cpp.
interface LupineNative {
  platform: 'android' | 'ios' | 'macos' | 'windows';
  language: string;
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
  command(node: number, name: string, value?: unknown): void;
  /** x,y,width,height,pageX,pageY */
  measure(node: number): string;
  requestFrame(): void;
  /** texts look up their fonts again and are laid out */
  fontsChanged(): void;
  /** ms, monotonic */
  now(): number;
  call(id: number, name: string, ...args: unknown[]): void;
  callSync(name: string, ...args: unknown[]): any;
  /** an object whose collection frees a node or buffer of the audio engine, or picture -id; bytes: how large that is */
  handle(id: number, bytes?: number): object;
  /** Only in builds with LUPINE_TESTING. testID '' is the root. See cpp/lupine/host.h */
  test?(testID: string, action: string, arg?: unknown): any;
}

declare var __lupine: LupineNative;
declare var __lupineEvent: (node: number, name: string, payload?: any) => void;
declare var __lupineTimer: (id: number) => void;
declare var __lupineFrame: (ms: number) => void;
declare var __lupineAnswer: (id: number, ok: boolean, value: any) => void;
