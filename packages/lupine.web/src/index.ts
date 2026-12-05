/// <reference types="./global" />

import { JSXInternal } from './jsx';
export * from './jsx';
export * from './core';
export * from './lib';
export * from './models';
export * from './styles';
// signals and the helpers that every platform shares: one import is enough
export * from 'lupine.core';

declare global {
  namespace JSX {
    interface IntrinsicElements extends JSXInternal.IntrinsicElements {}
  }
}
