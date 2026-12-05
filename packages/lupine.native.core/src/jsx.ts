// The JSX runtime (jsxImportSource: lupine.native.core). A vnode is only a description: components run when it is mounted.

import { VNODE } from 'lupine.core/render';
import type { Child, VNode } from 'lupine.core/render';
export type { Child, VNode };
export { VNODE };

// $$typeof: VNODE marks it as made here (data of a server's answer in JSX is not an element)
export const jsx = (type: VNode['type'], props: any): VNode => ({ $$typeof: VNODE, type, props });
export { jsx as jsxs, jsx as jsxDEV };
export const Fragment = (props: { children?: Child }): Child => props.children;

export namespace JSX {
  export type Element = VNode;
  export type ElementType = (props: any) => Child;
  export interface ElementChildrenAttribute {
    children: {};
  }
  export interface IntrinsicAttributes {
    key?: unknown;
  }
  // There are no tags such as <div>: use the components (View, Text, ...).
  export interface IntrinsicElements {}
}
