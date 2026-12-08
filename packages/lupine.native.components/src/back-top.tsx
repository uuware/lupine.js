// A round button that comes when a scroll view has been scrolled down, and scrolls it back to the top.
//   const top = createBackTop();
//   <View style={{ flex: 1 }}>
//     <ScrollView ref={top.ref} onScroll={top.onScroll} style={{ flex: 1 }}>...</ScrollView>
//     <BackTop control={top} />
//   </View>
// or, the same in one: <BackTopScrollView style={{ flex: 1 }}>...</BackTopScrollView>
// A VirtualList (SectionList ...) takes ref and onScroll, too.
import { Accessor, createSignal } from 'lupine.core';
import { insets, MaybeSignal, ScrollView, ScrollViewProps, Style, View, ViewStyle } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Icon, IconName } from './icons';
import { col, theme } from './theme';
import { Color, val } from './ui';

type Box = Style<ViewStyle>;
/** what can be scrolled: the Handle of a ScrollView, a VirtualListHandle ... */
export interface Scrollable {
  scrollTo(p: { y: number; animated?: boolean }): void;
}

export interface BackTopControl {
  /** for the ref of the scroll view */
  ref: (scroller: Scrollable) => void;
  /** for its onScroll */
  onScroll: (s: { y: number }) => void;
  /** scrolled past visibleAfter */
  visible: Accessor<boolean>;
  /** how far it is scrolled */
  y: Accessor<number>;
  /** scrolls to the top (smoothly unless animated is false) */
  toTop: (animated?: boolean) => void;
}

/** What connects a scroll view and a BackTop. visibleAfter: px, default 400. */
export const createBackTop = (o: { visibleAfter?: MaybeSignal<number> } = {}): BackTopControl => {
  let scroller: Scrollable | undefined;
  const [y, setY] = createSignal(0);
  return {
    ref: (s) => (scroller = s),
    onScroll: (s) => setY(s.y),
    visible: () => y() > val(o.visibleAfter ?? 400),
    y,
    toTop: (animated = true) => scroller?.scrollTo({ y: 0, animated }),
  };
};

export interface BackTopProps {
  control: BackTopControl;
  /** from the right and the bottom of what it is in (the bottom of the screen also has insets().bottom), default 16 */
  right?: number;
  bottom?: number;
  /** of the button, default 44 */
  size?: number;
  icon?: IconName;
  /** of the icon (default primary); background: of the button (default bgElevated) */
  color?: Color;
  background?: Color;
  /** after it has scrolled */
  onPress?: () => void;
  style?: Box;
  testID?: string;
}

/** The button: at the bottom right of the view that the scroll view is in (that view has the size of the scroll view). */
export const BackTop = (p: BackTopProps) => {
  const size = p.size ?? 44;
  const shown = p.control.visible;
  return (
    <View
      testID={p.testID} transition={200} pointerEvents={() => (shown() ? 'auto' : 'none')}
      onPress={() => {
        p.control.toTop();
        p.onPress?.();
      }}
      style={{
        position: 'absolute', right: p.right ?? 16, bottom: p.bottom ?? 16, width: size, height: size, borderRadius: size / 2,
        alignItems: 'center', justifyContent: 'center', backgroundColor: p.background ?? col('bgElevated'),
        borderWidth: 1, borderColor: () => theme().c[theme().mode === 'dark' ? 'border' : 'separator'], boxShadow: '0 2px 10px rgba(0,0,0,0.18)',
        opacity: () => (shown() ? 1 : 0), scale: () => (shown() ? 1 : 0.6), ...p.style,
      }}
    >
      <Icon name={p.icon ?? icons.arrowUpToLine} size={Math.round(size * 0.48)} color={p.color ?? col('primary')} />
    </View>
  );
};

/**
 * A ScrollView with its BackTop: the props of a ScrollView, and backTop: those of the button (or false for none).
 * Its style is that of the view around (give it a bounded height, e.g. flex: 1). insetBottom: the button is above insets().bottom.
 */
export const BackTopScrollView = (p: ScrollViewProps & { visibleAfter?: MaybeSignal<number>; backTop?: Omit<BackTopProps, 'control'> | false; insetBottom?: boolean }) => {
  const { visibleAfter, backTop, insetBottom, style, ref, onScroll, testID, ...rest } = p;
  const control = createBackTop({ visibleAfter });
  const button = backTop === false ? null : backTop || {};
  return (
    <View style={[{ overflow: 'hidden' }, style as Box]}>
      <ScrollView
        {...rest} testID={testID} style={{ flex: 1 }}
        ref={(h) => (control.ref(h), ref?.(h))}
        onScroll={(s) => (control.onScroll(s), onScroll?.(s))}
      />
      {button && (
        <BackTop
          testID={testID && `${testID}-top`} {...button} control={control}
          bottom={insetBottom ? undefined : button.bottom}
          style={insetBottom ? { bottom: () => (button.bottom ?? 16) + insets().bottom, ...button.style } : button.style}
        />
      )}
    </View>
  );
};
