import { createMemo, createSignal } from 'lupine.core';
import { VNODE } from './jsx';
import type { ScrollViewProps } from './components';

// Pull to refresh where the platform has none of its own. The host tells how far the content is pulled beyond its
// start; 0: it was let go.
const enough = 60;

export const refreshable = ({ refreshing, onRefresh, children, ...props }: ScrollViewProps): any => {
  const [pull, setPull] = createSignal(0);
  const busy = () => (typeof refreshing === 'function' ? refreshing() : !!refreshing);
  const visible = createMemo(() => busy() || pull() > 0);
  const onOverscroll = (distance: number) => {
    const far = pull() >= enough;
    setPull(busy() ? 0 : Math.min(distance, enough * 1.5));
    if (!distance && far && !busy()) onRefresh!();
  };
  const spinner = () => ({
    type: 'view',
    native: true, $$typeof: VNODE,
    props: {
      pointerEvents: 'none',
      style: { position: 'absolute', top: 10, left: 0, right: 0, alignItems: 'center', opacity: () => (busy() ? 1 : Math.min(1, pull() / enough)), translateY: () => (busy() ? 0 : Math.min(0, (pull() - enough) / 2)) },
      children: {
        type: 'view',
        native: true, $$typeof: VNODE,
        props: {
          style: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff', boxShadow: '0 1px 5px rgba(0,0,0,0.3)' },
          children: { type: 'spinner', native: true, $$typeof: VNODE, props: { style: { color: '#555555' } } },
        },
      },
    },
  });
  return { ...props, onOverscroll, children: [children, () => visible() && spinner()] };
};
