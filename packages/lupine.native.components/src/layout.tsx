import { Child, gesture, insets, MaybeSignal, media, onBack, ScrollView, ScrollViewProps, Show, Size, Style, Text, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, MediaQueryMaxWidth, untrack } from 'lupine.core';
import { clampSplit, scrollHideStep, SplitSize, splitFromPx, splitToPx } from './nav-logic';
import { t } from './i18n';
import { latch } from './navigation';
import { col, theme } from './theme';
import { Button, Icon, IconButton, isWide, Str, val } from './ui';
import type { IconName } from './icons';
import * as icons from 'lupine.core/icons';

const list = (child: Child): Child[] => (Array.isArray(child) ? child.flatMap(list) : child === null || child === undefined || typeof child === 'boolean' ? [] : [child]);
const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

// ---- by the width of the window

/** up to MediaQueryMaxWidth.MobileMax (767px): 'phone', up to TabletMax (991px): 'tablet', else 'desktop'; the breakpoints of the web pages */
export const screenSize = (): 'phone' | 'tablet' | 'desktop' => {
  const width = windowInfo().width;
  return width <= Number.parseInt(MediaQueryMaxWidth.MobileMax) ? 'phone' : width <= Number.parseInt(MediaQueryMaxWidth.TabletMax) ? 'tablet' : 'desktop';
};

/** <ShowWhen wide> / <ShowWhen narrow> / <ShowWhen from={600} to={1023}> */
export const ShowWhen = (p: { wide?: boolean; narrow?: boolean; from?: number; to?: number; fallback?: Child; children?: Child }) => {
  const on = () => (!p.wide || isWide()) && (!p.narrow || !isWide()) && windowInfo().width >= (p.from ?? 0) && windowInfo().width <= (p.to ?? Infinity);
  return <Show when={on} fallback={p.fallback}>{p.children}</Show>;
};

/** Cells of equal width: as many columns as fit (minWidth), or columns. */
export const Grid = (p: { minWidth?: number; columns?: MaybeSignal<number>; gap?: number; style?: Style<ViewStyle>; children?: Child }) => {
  const gap = p.gap ?? 12;
  const [width, setWidth] = createSignal(0);
  const columns = createMemo(() => (p.columns !== undefined ? val(p.columns) : Math.max(1, Math.floor((width() + gap) / ((p.minWidth ?? 160) + gap)))));
  return (
    <View style={p.style}>
      <View onLayout={(l) => setWidth(l.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {/* a little less: the width is rounded to pixels, and the last one must not wrap */}
        {list(p.children).map((child) => <View style={{ width: () => (width() ? (width() - 1 - gap * (columns() - 1)) / columns() : '100%') }}>{child}</View>)}
      </View>
    </View>
  );
};

/**
 * Beside each other on wide windows (mobileAbove, as isWide()), otherwise below each other. flex: the shares of the
 * width. Without wide by css on the web (media()): the page that a server renders is right at once.
 */
export const Columns = (p: { flex?: number[]; gap?: number; wide?: () => boolean; style?: Style<ViewStyle>; children?: Child }) => {
  const by = <T,>(narrow: T, onWide: T) => (p.wide ? () => (p.wide!() ? onWide : narrow) : media<T>({ base: narrow, mobileAbove: onWide }));
  return (
    <View style={{ flexDirection: by<'row' | 'column'>('column', 'row'), gap: p.gap ?? 16, ...p.style }}>
      {list(p.children).map((child, i) => <View style={{ flexGrow: by(0, p.flex?.[i] ?? 1), flexBasis: by<Size>('auto', 0), flexShrink: by(0, 1) }}>{child}</View>)}
    </View>
  );
};

// ---- two panes with a line to drag

export const Splitter = (p: {
  /** the panes are below each other */
  vertical?: boolean;
  /** of the first pane, in pixels or '30%' */
  size?: SplitSize; min?: number; max?: number; minOther?: number; onChange?: (size: SplitSize) => void; first: Child; second: Child; style?: Style<ViewStyle>; testID?: string;
}) => {
  const bar = 9;
  const start = p.size ?? '50%';
  const [size, setSize] = createSignal<SplitSize>(start);
  const [total, setTotal] = createSignal(0);
  const [dragging, setDragging] = createSignal(false);
  const px = () => clampSplit(splitToPx(size(), total() - bar), total() - bar, p);
  let from = 0;
  return (
    <View testID={p.testID} onLayout={(l) => setTotal(p.vertical ? l.height : l.width)} style={{ flex: 1, flexDirection: p.vertical ? 'column' : 'row', ...p.style }}>
      <View testID={p.testID && `${p.testID}-first`} style={{ overflow: 'hidden', [p.vertical ? 'height' : 'width']: () => (total() ? px() : size()) }}>{p.first}</View>
      <View
        testID={p.testID && `${p.testID}-bar`} grabTouches
        onTouch={gesture({
          slop: 0,
          onStart: () => ((from = px()), setDragging(true)),
          onPan: (g) => setSize(splitFromPx(clampSplit(from + (p.vertical ? g.dy : g.dx), total() - bar, p), total() - bar, start)),
          onEnd: () => (setDragging(false), p.onChange?.(size())),
        })}
        style={{ [p.vertical ? 'height' : 'width']: bar, alignItems: 'center', justifyContent: 'center', backgroundColor: () => theme().c[dragging() ? 'selected' : 'bgSecondary'] }}
      >
        <View style={{ [p.vertical ? 'width' : 'height']: 32, [p.vertical ? 'height' : 'width']: 3, borderRadius: 2, backgroundColor: () => theme().c[dragging() ? 'primary' : 'border'] }} />
      </View>
      <View style={{ flex: 1, overflow: 'hidden' }}>{p.second}</View>
    </View>
  );
};

// ---- headers that move with the page

/** The header slides away while one scrolls down and comes back while one scrolls up. */
export const ScrollHideHeader = (p: Omit<ScrollViewProps, 'style'> & { header: Child; headerHeight?: () => number }) => {
  const { header, children, onScroll, ...rest } = p;
  const height = p.headerHeight ?? (() => 49 + insets().top);
  const [state, setState] = createSignal({ hidden: false, y: 0, moved: 0 });
  const hidden = createMemo(() => state().hidden);
  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: col('bg') }}>
      <ScrollView {...rest} style={{ flex: 1 }} onScroll={(s) => (setState(scrollHideStep(state(), s.y, height())), onScroll?.(s))}>
        <View style={{ height }} />
        {children}
      </ScrollView>
      <View transition={200} testID={p.testID && `${p.testID}-header`} style={{ position: 'absolute', top: 0, left: 0, right: 0, translateY: () => (hidden() ? -height() : 0) }}>{header}</View>
    </View>
  );
};

/** A picture (or anything) behind the top of the page: it moves slower, grows when pulled and shrinks to a bar with the title. */
export const ParallaxHeader = (p: { height?: number; background: Child; title?: Str; onBack?: () => void; right?: Child; foreground?: Child; testID?: string; children?: Child }) => {
  const height = p.height ?? 240;
  const [y, setY] = createSignal(0);
  const bar = () => insets().top + 48;
  const shown = () => Math.max(0, Math.min(1, (y() - (height - bar() - 40)) / 40));
  return (
    <View testID={p.testID} style={{ flex: 1, overflow: 'hidden', backgroundColor: col('bg') }}>
      <View pointerEvents='none' style={{ position: 'absolute', top: 0, left: 0, right: 0, height, translateY: () => (y() > 0 ? -y() * 0.5 : -y() / 2), scale: () => (y() < 0 ? 1 - y() / height : 1) }}>{p.background}</View>
      <ScrollView style={{ flex: 1 }} onScroll={(s) => setY(s.y)} testID={p.testID && `${p.testID}-scroll`}>
        <View style={{ height, justifyContent: 'flex-end', opacity: () => 1 - shown() }}>{p.foreground}</View>
        <View style={{ backgroundColor: col('bg') }}>{p.children}</View>
      </ScrollView>
      <View pointerEvents='none' style={{ position: 'absolute', top: 0, left: 0, right: 0, height: bar, backgroundColor: col('header'), opacity: shown }} />
      <View style={{ position: 'absolute', top: () => insets().top, left: 0, right: 0, height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
        <View style={{ width: 80, flexDirection: 'row' }}>
          {p.onBack && (
            <View style={{ borderRadius: 19, backgroundColor: () => (shown() > 0.5 ? 'transparent' : 'rgba(0,0,0,0.35)') }}>
              <IconButton name={icons.chevronLeft} size={22} color={() => (shown() > 0.5 ? theme().c.headerText : '#ffffff')} onPress={p.onBack} testID={p.testID ? `${p.testID}-back` : 'header-back'} />
            </View>
          )}
        </View>
        <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: col('headerText'), opacity: shown }}>{p.title || ''}</Text>
        <View style={{ width: 80, flexDirection: 'row', justifyContent: 'flex-end' }}>{p.right}</View>
      </View>
    </View>
  );
};

// ---- drawer

/**
 * A page with a drawer: beside it on wide windows (permanent), otherwise over it ('over') or moving it aside ('push').
 * It is dragged from the edge.
 */
export const DrawerLayout = (p: { open: () => boolean; onChange: (open: boolean) => void; drawer: Child; side?: 'left' | 'right'; kind?: 'over' | 'push'; width?: number; permanent?: () => boolean; testID?: string; children?: Child }) => {
  const right = p.side === 'right';
  const permanent = p.permanent ?? isWide;
  const width = () => Math.min(p.width ?? 280, windowInfo().width * 0.85);
  const [drag, setDrag] = createSignal<number | null>(null); // how much is visible while dragged
  const visible = () => (permanent() ? width() : (drag() ?? (p.open() ? width() : 0)));
  const sign = right ? -1 : 1;
  const duration = () => (drag() === null && !permanent() ? 220 : 0);
  createEffect(() => {
    if (p.open() && !permanent()) onBack(() => p.onChange(false));
  });
  const pull = () =>
    gesture({
      slop: 8,
      onPan: (g) => {
        if (drag() === null && Math.abs(g.dy) > Math.abs(g.dx)) return;
        setDrag(Math.max(0, Math.min(width(), (p.open() ? width() : 0) + g.dx * sign)));
      },
      onEnd: (g) => {
        const d = drag();
        setDrag(null);
        if (d !== null) p.onChange(Math.abs(g.vx) > 400 ? g.vx * sign > 0 : d > width() / 2);
      },
    });
  return (
    <View testID={p.testID} style={{ flex: 1, overflow: 'hidden' }}>
      <View
        transition={duration}
        style={{ ...fill, left: () => (permanent() && !right ? width() : 0), right: () => (permanent() && right ? width() : 0), translateX: () => (p.kind === 'push' && !permanent() ? visible() * sign : 0) }}
      >
        {p.children}
      </View>
      {() => !permanent() && <View grabTouches onTouch={pull()} testID={p.testID && `${p.testID}-edge`} style={{ position: 'absolute', top: 0, bottom: 0, width: 18, ...(right ? { right: 0 } : { left: 0 }) }} />}
      <View
        transition={duration} feedback={false} testID={p.testID && `${p.testID}-mask`} pointerEvents={() => (!permanent() && p.open() ? 'auto' : 'none')} onPress={() => p.onChange(false)} onTouch={pull()}
        style={{ ...fill, backgroundColor: col('mask'), opacity: () => (permanent() || !width() ? 0 : visible() / width()) }}
      />
      <View
        transition={duration} catchTouches testID={p.testID && `${p.testID}-drawer`} onTouch={pull()}
        style={{ position: 'absolute', top: 0, bottom: 0, width, ...(right ? { right: 0 } : { left: 0 }), backgroundColor: col('sidebar'), translateX: () => (visible() - width()) * sign }}
      >
        <View style={{ flex: 1, paddingTop: () => insets().top }}>{p.drawer}</View>
        {() => permanent() && <View style={{ position: 'absolute', top: 0, bottom: 0, width: 1, ...(right ? { left: 0 } : { right: 0 }), backgroundColor: col('separator') }} />}
      </View>
    </View>
  );
};

// ---- events and steps

export interface TimelineItem {
  title?: Str;
  time?: Str;
  text?: Str;
  /** default: done */
  status?: 'done' | 'active' | 'pending' | 'error';
  color?: string;
  icon?: IconName;
  content?: Child;
  /** horizontal: 0 to 100, default: the same distances */
  percent?: number;
}
const statusColor = (item: TimelineItem) => () => item.color || theme().c[item.status === 'error' ? 'error' : item.status === 'pending' ? 'border' : 'primary'];

const Dot = (p: { item: TimelineItem; number?: number }) => {
  const color = statusColor(p.item);
  const hollow = p.item.status === 'pending' || (p.item.status === 'active' && !p.item.icon && !p.number);
  if (!p.item.icon && !p.number) return <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: p.item.status === 'active' ? 3 : 2, borderColor: color, backgroundColor: () => (hollow ? theme().c.bgElevated : color()) }} />;
  const fg = () => (hollow ? theme().c.textSecondary : theme().c.onPrimary);
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: color, backgroundColor: () => (hollow ? theme().c.bgElevated : color()), alignItems: 'center', justifyContent: 'center' }}>
      {p.item.icon ? <Icon name={p.item.icon} size={14} color={fg} /> : <Text style={{ fontSize: 12, fontWeight: '700', color: fg }}>{p.number}</Text>}
    </View>
  );
};

/** Events below each other, or a progress line with points. */
export const Timeline = (p: { items: TimelineItem[]; horizontal?: boolean; numbers?: boolean; /** a column for the time */ timeWidth?: number; testID?: string }) => {
  const done = (i: TimelineItem) => (i.status ?? 'done') === 'done';
  if (p.horizontal) {
    const at = p.items.map((i, n) => i.percent ?? (p.items.length > 1 ? (n / (p.items.length - 1)) * 100 : 50));
    const reached = p.items.reduce((max, i, n) => (done(i) ? Math.max(max, at[n]) : max), 0);
    return (
      <View testID={p.testID} style={{ height: 104, marginHorizontal: 44 }}>
        <View style={{ position: 'absolute', top: 50, left: 0, right: 0, height: 4, borderRadius: 2, backgroundColor: col('separator') }} />
        <View style={{ position: 'absolute', top: 50, left: 0, width: `${reached}%`, height: 4, borderRadius: 2, backgroundColor: col('primary') }} />
        {p.items.map((item, n) => (
          <View style={{ position: 'absolute', top: 0, bottom: 0, left: `${at[n]}%`, marginLeft: -44, width: 88, alignItems: 'center', justifyContent: 'center' }}>
            {item.title && <Text numberOfLines={2} style={{ position: 'absolute', left: 0, right: 0, bottom: 68, fontSize: 12, fontWeight: '700', textAlign: 'center', color: col('text') }}>{item.title}</Text>}
            <Dot item={item} number={p.numbers ? n + 1 : undefined} />
            {(item.time || item.text) && <Text numberOfLines={2} style={{ position: 'absolute', left: 0, right: 0, top: 68, fontSize: 12, textAlign: 'center', color: col('textTertiary') }}>{item.time || item.text}</Text>}
          </View>
        ))}
      </View>
    );
  }
  return (
    <View testID={p.testID}>
      {p.items.map((item, n) => {
        const last = n === p.items.length - 1;
        return (
          <View style={{ flexDirection: 'row' }}>
            {p.timeWidth !== undefined && <Text numberOfLines={2} style={{ width: p.timeWidth, paddingRight: 10, paddingTop: 2, fontSize: 12, textAlign: 'right', color: col('textTertiary') }}>{item.time || ''}</Text>}
            <View style={{ width: 26, alignItems: 'center', paddingTop: item.icon || p.numbers ? 0 : 5 }}>
              <Dot item={item} number={p.numbers ? n + 1 : undefined} />
              {!last && <View style={{ flex: 1, width: 2, minHeight: 12, marginVertical: 4, borderRadius: 1, backgroundColor: col(done(item) && p.items[n + 1].status !== 'pending' ? 'primary' : 'separator') }} />}
            </View>
            <View style={{ flex: 1, paddingLeft: 10, paddingTop: item.icon || p.numbers ? 3 : 0, paddingBottom: last ? 0 : 18, gap: 2 }}>
              {p.timeWidth === undefined && item.time && <Text style={{ fontSize: 12, color: col('textTertiary') }}>{item.time}</Text>}
              {item.title && <Text style={{ fontSize: 15, fontWeight: '600', color: col(item.status === 'pending' ? 'textSecondary' : 'text') }}>{item.title}</Text>}
              {item.text && <Text style={{ fontSize: 14, lineHeight: 20, color: col('textSecondary') }}>{item.text}</Text>}
              {item.content}
            </View>
          </View>
        );
      })}
    </View>
  );
};

export type StepStatus = 'done' | 'current' | 'error' | 'wait';
export interface StepItem {
  title: Str;
  /** a line or two under the title */
  description?: Str;
  /** default: by step (before it done, at it current, after it wait) */
  status?: MaybeSignal<StepStatus>;
  /** instead of the number */
  icon?: IconName;
  /** vertical: under the description (the form of the step) */
  content?: Child;
}

/**
 * Where one is in a number of steps: titles, or items with a description and a status of their own; across, or vertical.
 * Done ones can be pressed to go back. testIDs: <id>-<i> (the circle), <id>-<i>-title.
 */
export const Steps = (p: { titles?: Str[]; items?: StepItem[]; step?: () => number; error?: () => boolean; vertical?: boolean; onPress?: (step: number) => void; testID?: string }) => {
  const items: StepItem[] = p.items ?? (p.titles ?? []).map((title) => ({ title }));
  const step = p.step ?? (() => -1);
  const state = (i: number): StepStatus => {
    const own = items[i].status;
    if (own !== undefined) return val(own);
    return step() > i ? 'done' : step() === i ? (p.error?.() ? 'error' : 'current') : 'wait';
  };
  const color = (i: number) => () => theme().c[state(i) === 'wait' ? 'border' : state(i) === 'error' ? 'error' : 'primary'];
  const circle = (i: number) => (
    <View
      testID={p.testID && `${p.testID}-${i}`} feedback={false} onPress={() => state(i) === 'done' && p.onPress?.(i)}
      style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: color(i), backgroundColor: () => (state(i) === 'wait' ? 'transparent' : color(i)()), alignItems: 'center', justifyContent: 'center' }}
    >
      {() => {
        const s = state(i);
        if (s === 'done' || s === 'error') return <Icon name={s === 'done' ? icons.check : icons.x} size={15} color={col('onPrimary')} />;
        const fg = () => theme().c[s === 'current' ? 'onPrimary' : 'textSecondary'];
        return items[i].icon ? <Icon name={items[i].icon!} size={15} color={fg} /> : <Text style={{ fontSize: 13, fontWeight: '700', color: fg }}>{i + 1}</Text>;
      }}
    </View>
  );
  const current = (i: number) => state(i) === 'current' || state(i) === 'error';
  const titleColor = (i: number) => () => theme().c[state(i) === 'error' ? 'error' : current(i) ? 'text' : 'textSecondary'];
  if (p.vertical)
    return (
      <View testID={p.testID}>
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ width: 28, alignItems: 'center' }}>
                {circle(i)}
                {!last && <View style={{ flex: 1, width: 2, minHeight: 14, marginVertical: 4, borderRadius: 1, backgroundColor: () => theme().c[state(i) === 'done' ? 'primary' : 'separator'] }} />}
              </View>
              <View style={{ flex: 1, paddingTop: 4, paddingBottom: last ? 0 : 18, gap: 3 }}>
                <Text testID={p.testID && `${p.testID}-${i}-title`} style={{ fontSize: 15, fontWeight: () => (current(i) ? '600' : 'normal'), color: titleColor(i) }}>{item.title}</Text>
                {item.description !== undefined && <Text style={{ fontSize: 13, lineHeight: 18, color: col('textTertiary') }}>{item.description}</Text>}
                {item.content}
              </View>
            </View>
          );
        })}
      </View>
    );
  return (
    <View testID={p.testID} style={{ flexDirection: 'row' }}>
      {items.map((item, i) => (
        <View style={{ flexGrow: 1, flexBasis: 0, alignItems: 'center' }}>
          {i > 0 && <View style={{ position: 'absolute', top: 13, left: '-50%', right: '50%', marginHorizontal: 20, height: 2, backgroundColor: () => theme().c[state(i - 1) === 'done' ? 'primary' : 'separator'] }} />}
          {circle(i)}
          <Text testID={p.testID && `${p.testID}-${i}-title`} numberOfLines={2} style={{ marginTop: 6, marginHorizontal: 4, fontSize: 12, textAlign: 'center', fontWeight: () => (current(i) ? '600' : 'normal'), color: titleColor(i) }}>{item.title}</Text>
          {item.description !== undefined && <Text numberOfLines={2} style={{ marginTop: 2, marginHorizontal: 4, fontSize: 11, textAlign: 'center', color: col('textTertiary') }}>{item.description}</Text>}
        </View>
      ))}
    </View>
  );
};

/** Steps, the content of the current one, and buttons. valid: may one go on? vertical: the content and the buttons under the title of the step. */
export const Wizard = (p: { steps: { title: Str; description?: Str; content: () => Child; valid?: () => boolean }[]; onDone: () => void; doneText?: Str; vertical?: boolean; testID?: string }) => {
  const id = p.testID || 'wizard';
  const [step, setStep] = createSignal(0);
  const last = () => step() === p.steps.length - 1;
  const ok = () => p.steps[step()].valid?.() ?? true;
  const buttons = () => (
    <View style={{ flexDirection: 'row', justifyContent: p.vertical ? 'flex-start' : 'space-between', gap: 10 }}>
      <Button title={() => t('ln.previous', 'Back')} disabled={() => step() === 0} onPress={() => setStep(step() - 1)} size={p.vertical ? 'small' : undefined} testID={`${id}-back`} />
      <Button title={() => (last() ? val(p.doneText ?? t('ln.finish', 'Finish')) : t('ln.next', 'Next'))} kind='primary' disabled={() => !ok()} onPress={() => (last() ? p.onDone() : setStep(step() + 1))} size={p.vertical ? 'small' : undefined} testID={`${id}-next`} />
    </View>
  );
  const page = (s: (typeof p.steps)[number], i: number) => {
    const visited = latch(() => step() >= i);
    return <View style={{ display: () => (step() === i ? 'flex' : 'none') }}>{() => (visited() ? untrack(s.content) : null)}</View>;
  };
  if (p.vertical)
    return (
      <View testID={p.testID}>
        <Steps
          vertical step={step} onPress={setStep} testID={id}
          items={p.steps.map((s, i) => ({
            title: s.title, description: s.description,
            content: (
              <View style={{ display: () => (step() === i ? 'flex' : 'none'), gap: 12, paddingTop: 8 }}>
                {page(s, i)}
                {() => (step() === i ? buttons() : null)}
              </View>
            ),
          }))}
        />
      </View>
    );
  return (
    <View testID={p.testID} style={{ gap: 18 }}>
      <Steps items={p.steps.map((s) => ({ title: s.title, description: s.description }))} step={step} onPress={setStep} testID={id} />
      {p.steps.map(page)}
      {buttons()}
    </View>
  );
};
