import { loadSubpackage } from 'lupine.native.core';
import type { Way } from './bundled';

// three.js in a WeChat mini program: the subpackage "three" (lupineNative.weapp.subpackages of package.json), loaded
// the first time it is needed; the main package of a mini program has only 2 MB. Douyin has no subpackages of code.
export type { Way };
export const ways: Way[] = [];
export const loadThree = (_way: Way): Promise<any> => loadSubpackage('three');
