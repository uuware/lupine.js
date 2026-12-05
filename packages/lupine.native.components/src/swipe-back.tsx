import { gesture, insets, View, windowInfo } from 'lupine.native.core';
import { createSignal } from 'lupine.core';

/**
 * A drag from the left edge moves a page to the right; if it is let go beyond the middle or with a swing, back is called.
 *   const swipe = createSwipeBack({ back });
 *   <View transition={() => (swipe.x() === null ? 240 : 0)} style={{ translateX: () => swipe.x() ?? (closing() ? '100%' : '0%') }}>
 *     ... <swipe.Edge />
 */
export const createSwipeBack = (p: {
  back: () => void;
  /** the edge begins here, default: below a header, so that its back button can be pressed */
  top?: number;
  /** of the page, default: that of the window */
  width?: number;
}) => {
  /** null: no finger on it */
  const [x, setX] = createSignal<number | null>(null);
  const Edge = (e: { testID?: string }) => (
    <View
      testID={e.testID} grabTouches style={{ position: 'absolute', left: 0, bottom: 0, width: 20, top: p.top ?? (() => insets().top + 56) }}
      onTouch={gesture({
        onPan: (g) => setX(Math.max(0, g.dx)),
        onEnd: (g, cancelled) => {
          if (x() === null) return;
          setX(null);
          if (!cancelled && (g.vx > 500 || (g.dx > (p.width ?? windowInfo().width) / 2 && g.vx > -100))) p.back();
        },
      })}
    />
  );
  return { x, Edge };
};
