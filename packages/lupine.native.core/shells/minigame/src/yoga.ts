// Yoga (cpp/third_party/yoga, compiled to yoga.wasm by yoga/build.sh) for the
// mini game shell. The style names and values are the same as in
// cpp/lupine/runtime.cpp (setLayoutStyle), so layout matches the other shells.

export type Size = { width: number; height: number };
// width / height are NaN when that side is free (measure mode undefined).
export type Measure = (width: number, widthMode: number, height: number, heightMode: number) => Size;
export type Frame = { x: number; y: number; width: number; height: number };
export type Insets = { top: number; right: number; bottom: number; left: number };

// The wasm instance, made by whoever can load it: WXWebAssembly.instantiate(path)
// in the mini game, WebAssembly.instantiate(bytes) in node.
export type Instantiate = (imports: Record<string, Record<string, Function>>) => Promise<{ exports: any }>;

const Undefined = NaN;
// enums (YGEnums.h)
const Edge = { Left: 0, Top: 1, Right: 2, Bottom: 3, Horizontal: 6, Vertical: 7, All: 8 } as const;
const Direction = { column: 0, 'column-reverse': 1, row: 2, 'row-reverse': 3 } as Record<string, number>;
const Justify = {
  'flex-start': 1, center: 2, 'flex-end': 3, 'space-between': 4, 'space-around': 5, 'space-evenly': 6,
} as Record<string, number>;
const Align = { auto: 0, 'flex-start': 1, center: 2, 'flex-end': 3, stretch: 4 } as Record<string, number>;
const GutterAll = 2, OverflowScroll = 2, PositionRelative = 1, PositionAbsolute = 2;
const DisplayFlex = 0, DisplayNone = 1, WrapNo = 0, WrapYes = 1, LTR = 1;

const edges: Record<string, number> = {
  '': Edge.All, Top: Edge.Top, Right: Edge.Right, Bottom: Edge.Bottom, Left: Edge.Left,
  Horizontal: Edge.Horizontal, Vertical: Edge.Vertical,
};
const positions: Record<string, number> = { top: Edge.Top, right: Edge.Right, bottom: Edge.Bottom, left: Edge.Left };

type Length = { unit: 'points' | 'percent' | 'auto' | 'none'; value: number };
const length = (v: unknown): Length => {
  if (v == null) return { unit: 'none', value: Undefined };
  if (typeof v === 'number') return { unit: 'points', value: v };
  const s = String(v).trim();
  if (s === 'auto') return { unit: 'auto', value: Undefined };
  if (s.endsWith('%')) return { unit: 'percent', value: parseFloat(s) };
  const n = parseFloat(s);
  return isNaN(n) ? { unit: 'none', value: Undefined } : { unit: 'points', value: n };
};
const number = (v: unknown) => (v == null || v === '' ? Undefined : Number(v));

export type Yoga = ReturnType<typeof wrap>;

export const loadYoga = async (instantiate: Instantiate) => {
  let height = 0;
  const measures = new Map<number, Measure>();
  const stub = () => 0;
  const instance = await instantiate({
    env: {
      measure: (node: number, w: number, wm: number, h: number, hm: number) => {
        const fn = measures.get(node);
        const size = fn ? fn(wm === 0 ? Undefined : w, wm, hm === 0 ? Undefined : h, hm) : { width: 0, height: 0 };
        height = size.height;
        return size.width;
      },
      measured: () => height,
      emscripten_notify_memory_growth: stub,
    },
    wasi_snapshot_preview1: { proc_exit: stub, fd_write: stub, fd_close: stub, fd_seek: stub, environ_get: stub, environ_sizes_get: stub },
  });
  const y = instance.exports;
  if (y._initialize) y._initialize();
  return wrap(y, measures);
};

const wrap = (y: any, measures: Map<number, Measure>) => {
  const config = y.YGConfigNew();

  const lengths: Record<string, [Function, Function, Function | null]> = {
    width: [y.YGNodeStyleSetWidth, y.YGNodeStyleSetWidthPercent, y.YGNodeStyleSetWidthAuto],
    height: [y.YGNodeStyleSetHeight, y.YGNodeStyleSetHeightPercent, y.YGNodeStyleSetHeightAuto],
    minWidth: [y.YGNodeStyleSetMinWidth, y.YGNodeStyleSetMinWidthPercent, null],
    maxWidth: [y.YGNodeStyleSetMaxWidth, y.YGNodeStyleSetMaxWidthPercent, null],
    minHeight: [y.YGNodeStyleSetMinHeight, y.YGNodeStyleSetMinHeightPercent, null],
    maxHeight: [y.YGNodeStyleSetMaxHeight, y.YGNodeStyleSetMaxHeightPercent, null],
    flexBasis: [y.YGNodeStyleSetFlexBasis, y.YGNodeStyleSetFlexBasisPercent, y.YGNodeStyleSetFlexBasisAuto],
  };

  // Sets one layout style; false when the name isn't a layout style.
  const style = (n: number, name: string, v: unknown): boolean => {
    const set = lengths[name];
    if (set) {
      const l = length(v);
      if (l.unit === 'percent') set[1](n, l.value);
      else if (l.unit === 'auto' && set[2]) set[2](n);
      else set[0](n, l.unit === 'points' ? l.value : Undefined);
      return true;
    }
    if (name in positions) {
      const l = length(v);
      if (l.unit === 'percent') y.YGNodeStyleSetPositionPercent(n, positions[name], l.value);
      else y.YGNodeStyleSetPosition(n, positions[name], l.unit === 'points' ? l.value : Undefined);
      return true;
    }
    if (name.startsWith('margin') && name.slice(6) in edges) {
      const l = length(v), e = edges[name.slice(6)];
      if (l.unit === 'percent') y.YGNodeStyleSetMarginPercent(n, e, l.value);
      else if (l.unit === 'auto') y.YGNodeStyleSetMarginAuto(n, e);
      else y.YGNodeStyleSetMargin(n, e, l.unit === 'points' ? l.value : Undefined);
      return true;
    }
    if (name.startsWith('padding') && name.slice(7) in edges) {
      const l = length(v), e = edges[name.slice(7)];
      if (l.unit === 'percent') y.YGNodeStyleSetPaddingPercent(n, e, l.value);
      else y.YGNodeStyleSetPadding(n, e, l.unit === 'points' ? l.value : Undefined);
      return true;
    }
    const s = v == null ? '' : String(v);
    switch (name) {
      case 'flex': y.YGNodeStyleSetFlex(n, number(v)); break;
      case 'flexGrow': y.YGNodeStyleSetFlexGrow(n, number(v)); break;
      case 'flexShrink': y.YGNodeStyleSetFlexShrink(n, number(v)); break;
      case 'aspectRatio': y.YGNodeStyleSetAspectRatio(n, number(v)); break;
      case 'gap': y.YGNodeStyleSetGap(n, GutterAll, v == null ? 0 : number(v)); break;
      case 'flexDirection': y.YGNodeStyleSetFlexDirection(n, Direction[s] ?? 0); break;
      case 'justifyContent': y.YGNodeStyleSetJustifyContent(n, Justify[s] ?? 1); break;
      case 'alignItems': y.YGNodeStyleSetAlignItems(n, Align[s] ?? 4); break;
      case 'alignSelf': y.YGNodeStyleSetAlignSelf(n, Align[s] ?? 0); break;
      case 'flexWrap': y.YGNodeStyleSetFlexWrap(n, s === 'wrap' ? WrapYes : WrapNo); break;
      case 'position': y.YGNodeStyleSetPositionType(n, s === 'absolute' ? PositionAbsolute : PositionRelative); break;
      case 'display': y.YGNodeStyleSetDisplay(n, s === 'none' ? DisplayNone : DisplayFlex); break;
      default: return false;
    }
    return true;
  };

  const edge4 = (get: Function, n: number): Insets => ({
    top: get(n, Edge.Top), right: get(n, Edge.Right), bottom: get(n, Edge.Bottom), left: get(n, Edge.Left),
  });

  return {
    node: (scroll = false): number => {
      const n = y.YGNodeNewWithConfig(config);
      if (scroll) y.YGNodeStyleSetOverflow(n, OverflowScroll);
      return n;
    },
    free: (n: number) => {
      measures.delete(n);
      y.YGNodeFree(n);
    },
    style,
    border: (n: number, width: number) => y.YGNodeStyleSetBorder(n, Edge.All, width),
    row: (n: number) => y.YGNodeStyleGetFlexDirection(n) === Direction.row,
    hidden: (n: number) => y.YGNodeStyleGetDisplay(n) === DisplayNone,
    alignSelf: (n: number, value: string) => y.YGNodeStyleSetAlignSelf(n, Align[value] ?? 0),
    insert: (parent: number, child: number, index: number) => y.YGNodeInsertChild(parent, child, index),
    remove: (parent: number, child: number) => y.YGNodeRemoveChild(parent, child),
    measure: (n: number, fn: Measure | null) => {
      if (fn) measures.set(n, fn);
      else measures.delete(n);
      y.lnSetMeasured(n, fn ? 1 : 0);
    },
    dirty: (n: number) => y.YGNodeMarkDirty(n),
    scale: (s: number) => y.YGConfigSetPointScaleFactor(config, s),
    layout: (root: number, width: number, height: number) => {
      y.YGNodeStyleSetWidth(root, width);
      y.YGNodeStyleSetHeight(root, height);
      y.YGNodeCalculateLayout(root, width, height, LTR);
    },
    // true once per new layout (clears the flag), like runtime.cpp
    fresh: (n: number) => {
      if (!y.YGNodeGetHasNewLayout(n)) return false;
      y.YGNodeSetHasNewLayout(n, false);
      return true;
    },
    frame: (n: number): Frame => ({
      x: y.YGNodeLayoutGetLeft(n), y: y.YGNodeLayoutGetTop(n),
      width: y.YGNodeLayoutGetWidth(n), height: y.YGNodeLayoutGetHeight(n),
    }),
    padding: (n: number) => edge4(y.YGNodeLayoutGetPadding, n),
    borders: (n: number) => edge4(y.YGNodeLayoutGetBorder, n),
    margin: (n: number) => edge4(y.YGNodeLayoutGetMargin, n),
  };
};
