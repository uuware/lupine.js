// The style subset every platform supports. Anything else is a type error.
// Numbers are density independent pixels. Layout is flexbox (Yoga on native, CSS on the web), column by default.

export type Size = number | `${number}%` | 'auto';
export type Color = string; // #rgb #rrggbb #rrggbbaa rgb() rgba() and a few names

export interface LayoutStyle {
  width?: Size;
  height?: Size;
  minWidth?: Size;
  maxWidth?: Size;
  minHeight?: Size;
  maxHeight?: Size;
  flex?: number;
  flexGrow?: number;
  flexShrink?: number;
  flexBasis?: Size;
  flexDirection?: 'column' | 'row' | 'column-reverse' | 'row-reverse';
  flexWrap?: 'nowrap' | 'wrap';
  justifyContent?: 'flex-start' | 'center' | 'flex-end' | 'space-between' | 'space-around' | 'space-evenly';
  alignItems?: 'stretch' | 'flex-start' | 'center' | 'flex-end';
  alignSelf?: 'auto' | 'stretch' | 'flex-start' | 'center' | 'flex-end';
  gap?: number;
  margin?: Size;
  marginTop?: Size;
  marginRight?: Size;
  marginBottom?: Size;
  marginLeft?: Size;
  marginHorizontal?: Size;
  marginVertical?: Size;
  padding?: Size;
  paddingTop?: Size;
  paddingRight?: Size;
  paddingBottom?: Size;
  paddingLeft?: Size;
  paddingHorizontal?: Size;
  paddingVertical?: Size;
  position?: 'relative' | 'absolute';
  top?: Size;
  right?: Size;
  bottom?: Size;
  left?: Size;
  aspectRatio?: number;
  display?: 'flex' | 'none';
}

export interface ViewStyle extends LayoutStyle {
  backgroundColor?: Color;
  /** linear-gradient(135deg, #fff 0%, #000 100%) */
  backgroundImage?: string;
  /** 0 2px 6px rgba(0,0,0,0.3) */
  boxShadow?: string;
  /** With `transition` on the view, changes of opacity and translation are animated. */
  opacity?: number;
  translateX?: number | `${number}%`;
  translateY?: number | `${number}%`;
  scale?: number;
  /** a scale along one axis, times scale (a flip: scaleX -1) */
  scaleX?: number;
  scaleY?: number;
  /** degrees */
  rotate?: number;
  /** degrees around the horizontal and the vertical axis, with a perspective (a card that turns over). Windows has no
   * perspective: there the view is only as narrow as the turn makes it (cos of the angle). */
  rotateX?: number;
  rotateY?: number;
  /** in front of the views beside it that have less, default 0 */
  zIndex?: number;
  overflow?: 'visible' | 'hidden';
  borderTopLeftRadius?: number;
  borderTopRightRadius?: number;
  borderBottomLeftRadius?: number;
  borderBottomRightRadius?: number;
  borderTopWidth?: number;
  borderRightWidth?: number;
  borderBottomWidth?: number;
  borderLeftWidth?: number;
  borderTopColor?: Color;
  borderRightColor?: Color;
  borderBottomColor?: Color;
  borderLeftColor?: Color;
  borderWidth?: number;
  borderColor?: Color;
  borderRadius?: number;
}

export interface TextStyle extends ViewStyle {
  color?: Color;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold' | '300' | '400' | '500' | '600' | '700' | '800' | '900';
  fontStyle?: 'normal' | 'italic';
  fontFamily?: string;
  lineHeight?: number;
  letterSpacing?: number;
  textDecorationLine?: 'none' | 'underline' | 'line-through';
  textAlign?: 'left' | 'center' | 'right';
  /** the letters painted with a gradient instead of color: 'linear-gradient(90deg, #ff5f6d, #ffc371)' (as backgroundImage) */
  textGradient?: string;
}

/** Every value can also be a function of signals. */
export type Style<S = TextStyle> = { [K in keyof S]?: S[K] | (() => S[K]) };
export type StyleProp<S = TextStyle> = Style<S> | null | undefined | false | StyleProp<S>[];
