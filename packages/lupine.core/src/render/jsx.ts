// What JSX makes, for every renderer. A vnode is only a description: components run when it is mounted.

export type Child = VNode | string | number | boolean | null | undefined | (() => Child) | Promise<Child> | Child[];

/**
 * The mark of a vnode (as $$typeof of React). JSON can't make a symbol: an object of a server's answer that is put
 * into JSX by mistake ({data.comment}) is never taken for an element ({ type: 'img', props: { onerror: ... } }).
 * Symbol.for: the same in every bundle. A vnode of a component (a function type) needs no mark: JSON has no functions.
 */
export const VNODE: unique symbol = Symbol.for('lupine.vnode') as any;

export interface VNode {
  /** a component, a type of the host ('view', 'div'), or 'Fragment' */
  type: string | ((props: any) => Child);
  props: any;
  /** a primitive of lupine.native: on the web it is made by the host's native host, not as an html tag */
  native?: true;
  /** VNODE: needed when the type is a string (made by jsx(), h() or createVNode()) */
  $$typeof?: symbol;
}

/** a vnode without JSX (jsx() of the runtimes does the same) */
export const createVNode = (type: VNode['type'], props: any = {}, native?: true): VNode =>
  native ? { $$typeof: VNODE, type, props, native } : { $$typeof: VNODE, type, props };

/** made by jsx() / createVNode(), or of a component */
export const isVNode = (value: any): value is VNode =>
  !!value && typeof value === 'object' && (value.$$typeof === VNODE || typeof value.type === 'function');
