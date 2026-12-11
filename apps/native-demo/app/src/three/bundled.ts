import * as THREE from 'three';

// three.js on iOS, Android, macOS, Windows and in a mini game: in the bundle of the app (a native app can't load code
// from the network). The web has load.web.ts, a WeChat mini program load.weapp.ts.
export type Way = 'assets' | 'entry';
export const ways: Way[] = [];
export const loadThree = async (_way: Way) => THREE;
