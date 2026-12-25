import { Accessor } from 'lupine.core';
import type { Repeat } from './animation';
import { CanvasSize, Context2D, headerLines, RequestHeaders } from './canvas';
import type { TouchEvent, WheelInfo } from './gestures';
import { Child, VNode, VNODE } from './jsx';
import { Platform } from './platform';
import { refreshable } from './refresh';
import type { Handle } from './render';
import { StyleProp, TextStyle, ViewStyle } from './style';

/** A value, or a function that returns it (the property then follows its signals). */
export type MaybeSignal<T> = T | Accessor<T>;

interface BaseProps<S> {
  style?: StyleProp<S> | (() => StyleProp<S>);
  testID?: string;
  /** milliseconds: animate changes of opacity, translateX / translateY and scale */
  transition?: MaybeSignal<number>;
  /** a change that repeats while the view is there, run by the platform where it can (see Repeat); null: none */
  repeat?: MaybeSignal<Repeat | readonly Repeat[] | null | undefined | false>;
  ref?: (handle: Handle) => void;
  onLayout?: (p: { x: number; y: number; width: number; height: number }) => void;
  /** a view or a text: on the web a link (<a href>: crawlers, a new tab; a click is still onPress); elsewhere nothing */
  href?: string;
}

export interface TouchProps {
  onPress?: () => void;
  onLongPress?: () => void;
  /** every finger: see gesture() */
  onTouch?: (e: TouchEvent) => void;
  /** scroll views around it don't take a touch over; 'x', 'y': unless it moves the other way */
  grabTouches?: MaybeSignal<boolean | 'x' | 'y'>;
  /** a mouse wheel, or two fingers on a trackpad, over it (desktops and the web; never on phones): it gets them, not the scroll views around it */
  onWheel?: (e: WheelInfo) => void;
}

export interface ViewProps extends BaseProps<ViewStyle>, TouchProps {
  /** none: invisible to touches, with everything inside; box-none: only the view itself */
  pointerEvents?: MaybeSignal<'auto' | 'none' | 'box-none'>;
  /** false: don't look pressed */
  feedback?: boolean;
  /** touches stop here instead of reaching what is behind (a page or a sheet over another one) */
  catchTouches?: boolean;
  /** the mouse comes or goes (desktops and the web; never on phones) */
  onHover?: (inside: boolean) => void;
  children?: Child;
}
/** A box. */
export const View = (props: ViewProps): VNode => ({ type: 'view', native: true, $$typeof: VNODE, props: withSideBorders(props) });

const sides = { Top: ['left', 'right', 'top', 'height'], Bottom: ['left', 'right', 'bottom', 'height'], Left: ['top', 'bottom', 'left', 'width'], Right: ['top', 'bottom', 'right', 'width'] } as const;
const flatStyle = (style: any): any => (!style ? {} : Array.isArray(style) ? Object.assign({}, ...style.map(flatStyle)) : style);

/** A border on one side is a line inside the view. */
const withSideBorders = (props: ViewProps): ViewProps => {
  if (!props.style || typeof props.style === 'function') return props;
  let flat: any;
  let lines: Child[] | undefined;
  for (const side of ['Top', 'Bottom', 'Left', 'Right'] as const) {
    flat = flat || flatStyle(props.style);
    const width = flat[`border${side}Width`];
    if (!width) continue;
    const [a, b, edge, size] = sides[side];
    if (!lines) flat = { ...flat };
    (lines = lines || []).push({
      type: 'view',
      native: true, $$typeof: VNODE,
      props: { pointerEvents: 'none', style: { position: 'absolute', [a]: 0, [b]: 0, [edge]: 0, [size]: typeof width === 'number' ? Math.max(width, 0.5) : width, backgroundColor: flat[`border${side}Color`] ?? flat.borderColor ?? '#cccccc' } },
    });
    delete flat[`border${side}Width`];
    delete flat[`border${side}Color`];
  }
  return lines ? { ...props, style: flat, children: [props.children, ...lines] } : props;
};

export interface ScrollViewProps extends BaseProps<ViewStyle> {
  horizontal?: boolean;
  /** stop at multiples of the width (horizontal only) */
  paging?: boolean;
  page?: MaybeSignal<number>;
  onPage?: (page: number) => void;
  /** stop at multiples of this */
  snapInterval?: MaybeSignal<number>;
  /** it has come to rest there: offset / snapInterval */
  onSnap?: (index: number) => void;
  onScroll?: (p: { x: number; y: number; contentWidth: number; contentHeight: number; width: number; height: number }) => void;
  scrollEnabled?: MaybeSignal<boolean>;
  showsIndicator?: boolean;
  /** pull to refresh */
  refreshing?: MaybeSignal<boolean>;
  onRefresh?: () => void;
  children?: Child;
}
/** A scrolling box. It needs a bounded size, e.g. flex: 1. */
export const ScrollView = (props: ScrollViewProps): VNode => ({ type: 'scroll', native: true, $$typeof: VNODE, props: props.onRefresh && !/android|ios/.test(Platform.OS) ? refreshable(props) : props });

export type TextChild = string | number | boolean | null | undefined | VNode | (() => TextChild) | TextChild[];
export interface TextProps extends BaseProps<TextStyle>, TouchProps {
  numberOfLines?: MaybeSignal<number>;
  selectable?: boolean;
  /** a heading of this level: on the web an <h1>…<h6> (search engines, screen readers); elsewhere nothing */
  heading?: 1 | 2 | 3 | 4 | 5 | 6;
  children?: TextChild;
}
/** Text. A <Text> inside gives a part another color, size, weight, style, family or decoration, or its own onPress. */
export const Text = ({ children, ...props }: TextProps): VNode => {
  if (!hasSpans(children)) return { type: 'text', native: true, $$typeof: VNODE, props: { ...props, text: hasSignal(children) ? () => toText(children) : toText(children) } };
  const presses: (() => void)[] = [];
  const spans = () => {
    presses.length = 0;
    return toSpans(children, {}, presses);
  };
  const all: any = { ...props, spans: hasSignal(children) ? spans : spans() };
  if (hasPress(children)) all.onSpanPress = (id: number) => presses[id]?.();
  return { type: 'text', native: true, $$typeof: VNODE, props: all };
};

// "text US color US size US weight US decoration US background US id US style US family RS ..."; id: the event spanPress has it
const toSpans = (child: TextChild, style: any, presses: (() => void)[], id: number | string = ''): string => {
  if (child === null || child === undefined || typeof child === 'boolean') return '';
  if (typeof child === 'function') return toSpans(child(), style, presses, id);
  if (Array.isArray(child)) return child.map((c) => toSpans(c, style, presses, id)).join('');
  if (typeof child === 'object') {
    const inner = flatStyle(typeof child.props.style === 'function' ? child.props.style() : child.props.style);
    const merged = { ...style };
    for (const k in inner) merged[k] = typeof inner[k] === 'function' ? inner[k]() : inner[k];
    return toSpans(child.props.children, merged, presses, child.props.onPress ? presses.push(child.props.onPress) - 1 : id);
  }
  const s = style;
  return [child, s.color ?? '', s.fontSize ?? '', s.fontWeight ?? '', s.textDecorationLine ?? '', s.backgroundColor ?? '', id, s.fontStyle ?? '', s.fontFamily ?? ''].join('\u001f') + '\u001e';
};
const hasSpans = (child: TextChild): boolean => (Array.isArray(child) ? child.some(hasSpans) : typeof child === 'object' && child !== null);
const hasPress = (child: TextChild): boolean =>
  Array.isArray(child) ? child.some(hasPress) : typeof child === 'object' && child !== null && (!!child.props.onPress || hasPress(child.props.children));

export interface ButtonProps extends BaseProps<TextStyle> {
  title: MaybeSignal<string>;
  disabled?: MaybeSignal<boolean>;
  onPress?: () => void;
}
/** The platform's own push button. */
export const Button = (props: ButtonProps): VNode => ({ type: 'button', native: true, $$typeof: VNODE, props });

export interface TextInputProps extends BaseProps<TextStyle> {
  value?: MaybeSignal<string>;
  placeholder?: MaybeSignal<string>;
  placeholderColor?: MaybeSignal<string>;
  multiline?: boolean;
  maxLength?: number;
  autoFocus?: boolean;
  editable?: MaybeSignal<boolean>;
  returnKey?: 'done' | 'search' | 'send' | 'next' | 'go';
  onFocus?: () => void;
  onBlur?: () => void;
  secureTextEntry?: MaybeSignal<boolean>;
  /** number: digits; decimal: also a sign and a point */
  keyboardType?: 'default' | 'number' | 'decimal' | 'email';
  /** no frame and no background of its own */
  bare?: boolean;
  onChangeText?: (text: string) => void;
  onSubmit?: (text: string) => void;
  /** the size that its text needs (with its padding): a text area that grows with its lines sets its height from it.
   * At the start, and whenever it changes (typing, a new value, another width). */
  onContentSize?: (size: { width: number; height: number }) => void;
}
/** A text field; with multiline a text area. */
export const TextInput = ({ multiline, ...props }: TextInputProps): VNode => ({ type: multiline ? 'textarea' : 'input', native: true, $$typeof: VNODE, props });

export interface SwitchProps extends BaseProps<ViewStyle> {
  value?: MaybeSignal<boolean>;
  disabled?: MaybeSignal<boolean>;
  onValueChange?: (value: boolean) => void;
}
export const Switch = (props: SwitchProps): VNode => ({ type: 'switch', native: true, $$typeof: VNODE, props });

export interface SliderProps extends BaseProps<ViewStyle> {
  value?: MaybeSignal<number>;
  min?: number;
  max?: number;
  step?: number;
  onValueChange?: (value: number) => void;
}
export const Slider = (props: SliderProps): VNode => ({ type: 'slider', native: true, $$typeof: VNODE, props });

export interface IconProps extends BaseProps<ViewStyle & { color?: string }> {
  /** 24 x 24, see svgToPath */
  path: MaybeSignal<string>;
  fill?: MaybeSignal<boolean>;
  strokeWidth?: number;
}
export const Icon = (props: IconProps): VNode => ({ type: 'icon', native: true, $$typeof: VNODE, props });

export interface ImageProps extends BaseProps<ViewStyle>, TouchProps {
  /** http(s), data:, asset:/ (an imported file) or a path */
  src?: MaybeSignal<string | undefined>;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  /** paint it in one color */
  tintColor?: MaybeSignal<string>;
  headers?: MaybeSignal<RequestHeaders | undefined>;
  onLoad?: (p: { width: number; height: number }) => void;
  onError?: (message: string) => void;
}
const withHeaders = <P extends { headers?: MaybeSignal<RequestHeaders | undefined> }>({ headers, ...props }: P): any =>
  headers ? { ...props, headers: typeof headers === 'function' ? () => headerLines(headers()) : headerLines(headers) } : props;

/** Needs a size, or a width and an aspectRatio. */
export const Image = (props: ImageProps): VNode => ({ type: 'image', native: true, $$typeof: VNODE, props: withHeaders(props) });

export interface CanvasProps extends BaseProps<ViewStyle>, TouchProps {
  /** like a CanvasRenderingContext2D; called again when the size or a signal it reads changes */
  draw: (ctx: Context2D, size: CanvasSize) => void;
}
export const Canvas = (props: CanvasProps): VNode => ({ type: 'canvas', native: true, $$typeof: VNODE, props });

export interface SpinnerProps extends BaseProps<ViewStyle & { color?: string }> {
  size?: 'small' | 'large';
}
export const Spinner = (props: SpinnerProps): VNode => ({ type: 'spinner', native: true, $$typeof: VNODE, props });

export interface WebMessageSource {
  /** https://example.com; 'null': a page without one (html); '': not known (an Android WebView of before 2020) */
  origin: string;
  /** the page itself, not a frame in it; undefined: not known */
  mainFrame?: boolean;
}
/** The origin of an address, as browsers write it. */
const originOf = (url: string): string => {
  const at = /^(https?):\/\/(?:[^/?#]*@)?([^/?#@]+)/i.exec(url);
  if (!at) return url && 'null';
  return `${at[1]}://${at[2]}`.toLowerCase().replace(/^(http:.*):80$|^(https:.*):443$/, '$1$2');
};
/** What the shells send: \x01, 1 (the page itself) or 0, the address or the origin of the page, \n, the text. */
export const webMessage = (sent: string): [text: string, from: WebMessageSource] => {
  const at = sent[0] === '\u0001' ? sent.indexOf('\n') : -1;
  return at < 0 ? [sent, { origin: '' }] : [sent.slice(at + 1), { origin: originOf(sent.slice(2, at)), mainFrame: sent[1] === '1' }];
};

export interface WebViewProps extends BaseProps<ViewStyle> {
  src?: MaybeSignal<string>;
  html?: MaybeSignal<string>;
  /**
   * window.lupine.postMessage(text) in the page. To the page: ref.command('eval', script). Every page that the view gets
   * to can send, also one that a link leads to: set origins when it shows pages of the web.
   */
  onMessage?: (text: string, from: WebMessageSource) => void;
  /** only messages of these pages: ['https://pay.example.com']. Others, and those whose page isn't known, are dropped. */
  origins?: string[];
  onLoad?: (url: string) => void;
}
export const WebView = ({ origins, onMessage, ...props }: WebViewProps): VNode => {
  const allowed = origins?.map(originOf);
  const got = (sent: string) => {
    const [text, from] = webMessage(sent);
    if (!allowed || (from.origin && allowed.includes(from.origin))) return onMessage!(text, from);
    console.warn(`WebView: a message of ${from.origin || 'an unknown page'}, which is not one of origins`);
  };
  return { type: 'webview', native: true, $$typeof: VNODE, props: onMessage ? { ...props, onMessage: got } : props };
};

export interface VideoProps extends BaseProps<ViewStyle> {
  src?: MaybeSignal<string>;
  paused?: MaybeSignal<boolean>;
  muted?: MaybeSignal<boolean>;
  loop?: boolean;
  controls?: boolean;
  headers?: MaybeSignal<RequestHeaders | undefined>;
  resizeMode?: 'cover' | 'contain';
  /** its size, and its length in seconds (0: not known, a live stream) */
  onLoad?: (p: { width: number; height: number; duration: number }) => void;
  /** where it is, in seconds: a few times a second while it plays, and after a seek */
  onProgress?: (p: { position: number; duration: number }) => void;
  /** true while it waits for data, false when it goes on */
  onBuffering?: (buffering: boolean) => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}
/** ref.command('seek', seconds); ref.command('fullscreen', true / false): the whole screen (where the platform has it). */
export const Video = (props: VideoProps): VNode => ({ type: 'video', native: true, $$typeof: VNODE, props: withHeaders(props) });

/** A view that a plugin brings along: export const Map = nativeView<MapProps>('my.map') */
export const nativeView =
  <P extends object>(type: string) =>
  (props: P): VNode => ({ type, native: true, $$typeof: VNODE, props: props as any });

const hasSignal = (child: TextChild): boolean =>
  typeof child === 'function' ||
  (Array.isArray(child) ? child.some(hasSignal) : typeof child === 'object' && child !== null && (hasSignal(child.props.children) || typeof child.props.style === 'function' || Object.values(flatStyle(child.props.style)).some((v) => typeof v === 'function')));

const toText = (child: TextChild): string => {
  if (child === null || child === undefined || typeof child === 'boolean') return '';
  if (typeof child === 'function') return toText(child());
  if (Array.isArray(child)) return child.map(toText).join('');
  if (typeof child === 'object') return toText(child.props.children);
  return String(child);
};
