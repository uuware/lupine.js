import { Accessor, createMemo, createSignal } from 'lupine.core';
import { MaybeSignal, ScrollView, ScrollViewProps, View } from './components';
import { For } from './control-flow';
import { Child, VNode } from './jsx';

export interface ListProps<T> extends Omit<ScrollViewProps, 'children' | 'horizontal' | 'paging'> {
  items: MaybeSignal<readonly T[]>;
  /** height of a row */
  itemHeight: number;
  /** rows kept above and below what is visible, default 6 */
  overscan?: number;
  header?: Child;
  footer?: Child;
  empty?: Child;
  children: (item: T, index: Accessor<number>) => Child;
}

/** A long list of rows of one height: only the visible ones exist. */
export const List = <T>(p: ListProps<T>): VNode => {
  const { items, itemHeight, overscan = 6, header, footer, empty, children, onScroll, ...rest } = p;
  const render = (Array.isArray(children) ? children[0] : children) as ListProps<T>['children'];
  const all = () => (typeof items === 'function' ? items() : items);
  const [view, setView] = createSignal({ y: 0, height: 1000 });
  const [top, setTop] = createSignal(0); // height of the header
  const first = createMemo(() => Math.max(0, Math.floor((view().y - top()) / itemHeight) - overscan));
  const count = createMemo(() => Math.ceil(view().height / itemHeight) + overscan * 2);
  const shown = createMemo(() => all().slice(first(), first() + count()));
  return ScrollView({
    ...rest,
    onScroll: (s) => {
      setView({ y: s.y, height: s.height });
      onScroll?.(s);
    },
    onLayout: (l) => {
      if (l.height !== view().height) setView({ y: view().y, height: l.height });
      p.onLayout?.(l);
    },
    children: [
      View({ onLayout: (l) => setTop(l.height), children: header }),
      View({
        style: { height: () => all().length * itemHeight },
        children: {
          type: For as any,
          props: {
            each: shown,
            children: (item: T, i: Accessor<number>) =>
              View({ style: { position: 'absolute', left: 0, right: 0, height: itemHeight, top: () => (first() + i()) * itemHeight }, children: render(item, () => first() + i()) }),
          },
        },
      }),
      () => (all().length ? null : empty),
      footer,
    ],
  });
};
