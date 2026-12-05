import type { Way } from './load';

// three.js on the web: not in the bundle of the page (700 KB that only this part needs), but loaded when the part is
// opened, in one of two ways, to show how a large library can be handled (apps/native-demo/README.md):
// - assets: the files of the npm package as they are, copied by copyFiles of lupine.json to /assets/three/
// - entry: a bundle of its own made by lupine-build, "web/src/libs/three.ts" in webEntryPoints with "format": "esm"
// Both are ES modules, and import(url) gives the same namespace as `import * as THREE from 'three'`.
export type { Way };
export const ways: Way[] = ['entry', 'assets'];
const urls: { [way in Way]: string } = { assets: '/assets/three/three.module.min.js', entry: '/libs/three.js' };
const loading: { [way in Way]?: Promise<any> } = {};
export const loadThree = (way: Way) => (loading[way] ??= import(/* not bundled: a url */ urls[way]));
