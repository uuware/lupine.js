import { Accessor, createMemo } from '../signal';
import type { Child, VNode } from './jsx';

/** <Show when={loggedIn} fallback={<Login />}>...</Show>. Children are created again each time `when` becomes true. */
export const Show = (props: { when: Accessor<any>; fallback?: any; children?: any }): any => {
  const on = createMemo(() => !!props.when());
  return () => (on() ? props.children : props.fallback);
};

export interface ForProps<T> {
  each: Accessor<readonly T[]> | readonly T[];
  /** Called once per item. The same item (by identity) keeps its nodes and state when the list changes. */
  children: (item: T, index: Accessor<number>) => any;
  fallback?: any;
}

/** <For each={items}>{(item, index) => <p>{item.name}</p>}</For> */
export const For = <T>(_props: ForProps<T>): VNode => {
  throw new Error('For is handled by the renderer');
};

export const isFor = (type: unknown) => type === For;
export type { Child };
