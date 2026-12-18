import { Canvas, Child, clipboard, escapeUsed, Handle, insets, MaybeSignal, onBack, Repeat, ScrollView, share, Spinner, Style, Text, TextInput, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, onCleanup, runWithOwner, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { withAlpha } from './color';
import { Option, Options, toOptions } from './controls';
import { t, tr } from './i18n';
import type { IconName } from './icons';
import { Key, matchShortcut, onKey, shortcutText } from './keys';
import { Presence } from './motion';
import { BottomSheet, MessageBox, openOverlay, Toast } from './overlay';
import { openSoft, Placement, PopupItem, showPopover, showPopup } from './popups';
import { openSheet } from './sheet';
import { col, theme, ThemeColors } from './theme';
import { Button, Color, Icon, isWide, Line, Str, val } from './ui';

type Box = Style<ViewStyle>;
const cover = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
const shadow = '0 8px 30px rgba(0,0,0,0.25)';
const rectOf = (h: Handle) => {
  const m = h.measure();
  return { x: m.pageX, y: m.pageY, width: m.width, height: m.height };
};
const heights = { small: 32, medium: 40, large: 50 };
type Size = keyof typeof heights;

// ---- spinners

export type SpinnerKind = 'native' | 'ring' | 'dots' | 'bars' | 'pulse';
const spinnerSizes = { small: 16, medium: 24, large: 36 };

/** a part that goes from..to and back in `round` ms, `delay` (0..1 of a round) after the first: the platform moves it */
const wave = (prop: Repeat['prop'], from: number, to: number, round: number, delay: number): Repeat =>
  ({ prop, from, to, duration: round / 2, alternate: true, easing: 'easeInOut', offset: -delay * round });

/**
 * A spinner of a kind: ring, dots, bars, pulse, or the platform's own ('native', the Spinner of lupine.native.core).
 * <LoadingSpinner kind='dots' size='large' color={col('success')} />
 */
export const LoadingSpinner = (p: { kind?: SpinnerKind; size?: Size | number; color?: Color; /** ms of a round */ speed?: number; style?: Box; testID?: string }) => {
  const kind = p.kind ?? 'ring';
  const size = typeof p.size === 'number' ? p.size : spinnerSizes[p.size ?? 'medium'];
  const color = () => (p.color === undefined ? theme().c.primary : val(p.color));
  const box = { width: size, height: size, alignItems: 'center', justifyContent: 'center', ...p.style } as const;
  if (kind === 'native') return <View testID={p.testID} style={box}><Spinner size={size > 28 ? 'large' : 'small'} style={{ color }} /></View>;
  const round = p.speed ?? (kind === 'ring' ? 900 : kind === 'pulse' ? 1300 : 1100);
  if (kind === 'ring') {
    const line = Math.max(2, Math.round(size / 9));
    return (
      <View testID={p.testID} repeat={{ prop: 'rotate', from: 0, to: 360, duration: round }} style={box}>
        <Canvas
          style={{ width: size, height: size }}
          draw={(ctx) => {
            const r = (size - line) / 2;
            ctx.lineWidth = line;
            ctx.lineCap = 'round';
            ctx.strokeStyle = withAlpha(color(), 0.2);
            ctx.beginPath();
            ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = color();
            ctx.beginPath();
            ctx.arc(size / 2, size / 2, r, -Math.PI / 2, Math.PI * 0.25);
            ctx.stroke();
          }}
        />
      </View>
    );
  }
  if (kind === 'dots') {
    const dot = Math.max(4, Math.round(size / 4));
    return (
      <View testID={p.testID} style={{ ...box, width: size * 1.6, flexDirection: 'row', gap: dot / 2 }}>
        {[0, 1, 2].map((i) => (
          <View repeat={[wave('opacity', 0.3, 1, round, i * 0.18), wave('scale', 0.6, 1, round, i * 0.18)]} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />
        ))}
      </View>
    );
  }
  if (kind === 'bars') {
    const bar = Math.max(2, Math.round(size / 7));
    return (
      <View testID={p.testID} style={{ ...box, flexDirection: 'row', gap: bar * 0.8 }}>
        {[0, 1, 2, 3].map((i) => (
          <View repeat={wave('scaleY', 0.3, 1, round, i * 0.14)} style={{ width: bar, height: size, borderRadius: bar / 2, backgroundColor: color }} />
        ))}
      </View>
    );
  }
  // pulse: two rings that grow and fade, one after the other
  return (
    <View testID={p.testID} style={box}>
      {[0, 0.5].map((delay) => (
        <View
          repeat={[
            { prop: 'scale', from: 0.15, to: 1, duration: round, offset: -delay * round },
            { prop: 'opacity', from: 0.7, to: 0, duration: round, offset: -delay * round },
          ]}
          style={{ ...cover, borderRadius: size / 2, backgroundColor: color }}
        />
      ))}
    </View>
  );
};

// ---- buttons in a row

/** the corners of a part of a row (or a column) of buttons: only the outer ones are round */
export const groupCorners = (index: number, count: number, radius: number, vertical = false) => {
  const first = index === 0 ? radius : 0;
  const last = index === count - 1 ? radius : 0;
  return vertical
    ? { borderTopLeftRadius: first, borderTopRightRadius: first, borderBottomLeftRadius: last, borderBottomRightRadius: last }
    : { borderTopLeftRadius: first, borderBottomLeftRadius: first, borderTopRightRadius: last, borderBottomRightRadius: last };
};

type GroupKind = 'secondary' | 'outline' | 'primary';
/** colors of a row of buttons: background, text, border, line between them; and those of a selected part */
const groupColors = (kind: GroupKind) => {
  const c = theme().c;
  if (kind === 'outline') return { bg: 'transparent', fg: c.primary, border: c.primary, line: c.primary, onBg: c.primary, onFg: c.onPrimary };
  if (kind === 'primary') return { bg: c.primary, fg: c.onPrimary, border: c.primary, line: withAlpha(c.onPrimary, 0.35), onBg: c.primaryBg, onFg: c.primary };
  return { bg: c.buttonBg, fg: c.buttonText, border: c.buttonBorder, line: c.buttonBorder, onBg: c.selected, onFg: c.primary };
};

/** a part of a row of buttons */
const Segment = (p: { kind: GroupKind; size: Size; index: number; count: number; vertical?: boolean; flex?: boolean; on?: () => boolean; off?: () => boolean; onPress?: () => void; testID?: string; children: (fg: () => string) => Child }) => {
  const colors = () => groupColors(p.kind);
  const on = () => !!p.on?.();
  const fg = () => (on() ? colors().onFg : colors().fg);
  return (
    <View
      testID={p.testID} onPress={() => !p.off?.() && p.onPress?.()}
      style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: heights[p.size], paddingHorizontal: p.size === 'small' ? 10 : 14,
        ...(p.flex ? { flex: 1 } : null), ...groupCorners(p.index, p.count, 9, p.vertical),
        backgroundColor: () => (on() ? colors().onBg : colors().bg), opacity: () => (p.off?.() ? 0.45 : 1),
        ...(p.index > 0 ? (p.vertical ? { borderTopWidth: 1, borderTopColor: () => colors().line } : { borderLeftWidth: 1, borderLeftColor: () => colors().line }) : null),
      }}
    >
      {p.children(fg)}
    </View>
  );
};
const groupFrame = (kind: GroupKind, vertical: boolean | undefined, block: boolean | undefined, style?: Box): Box => ({
  flexDirection: vertical ? 'column' : 'row', alignSelf: block ? 'stretch' : 'flex-start', borderRadius: 10, borderWidth: 1, overflow: 'hidden',
  borderColor: () => groupColors(kind).border, ...style,
});
const fontSize = (size: Size) => (size === 'small' ? 14 : size === 'large' ? 17 : 15);

export interface GroupItem {
  key: string;
  title?: Str;
  icon?: MaybeSignal<IconName>;
  disabled?: MaybeSignal<boolean>;
  onPress?: () => void;
}
/**
 * Buttons joined into one row: only the outer corners are round. With value/onChange one of them is selected (a choice
 * of one, like a SegmentedControl in the look of buttons): <ButtonGroup items={[...]} value={view} onChange={setView} />
 * testIDs: <testID>-<key>
 */
export const ButtonGroup = (p: {
  items: readonly GroupItem[]; value?: MaybeSignal<string | null>; onChange?: (key: string) => void; kind?: GroupKind; size?: Size;
  /** the whole width, the buttons share it */ block?: boolean; vertical?: boolean; style?: Box; testID?: string;
}) => {
  const kind = p.kind ?? 'secondary';
  const size = p.size ?? 'medium';
  return (
    <View testID={p.testID} style={groupFrame(kind, p.vertical, p.block, p.style)}>
      {p.items.map((item, i) => (
        <Segment
          kind={kind} size={size} index={i} count={p.items.length} vertical={p.vertical} flex={p.block} testID={p.testID && `${p.testID}-${item.key}`}
          on={p.value === undefined ? undefined : () => val(p.value!) === item.key} off={() => !!val(item.disabled ?? false)}
          onPress={() => {
            item.onPress?.();
            p.onChange?.(item.key);
          }}
        >
          {(fg) => [
            item.icon && <Icon name={item.icon} size={size === 'small' ? 16 : 18} color={fg} />,
            item.title !== undefined && <Text numberOfLines={1} style={{ fontSize: fontSize(size), fontWeight: '600', color: fg }}>{item.title}</Text>,
          ]}
        </Segment>
      ))}
    </View>
  );
};

// ---- toggles: buttons that stay pressed

export type ToggleKind = 'ghost' | 'outline';
/** the look of a toggle, pressed or not */
const toggleLook = (kind: ToggleKind, on: boolean, off: boolean) => {
  const c = theme().c;
  return {
    bg: on ? c.selected : 'transparent',
    fg: off ? c.textDisabled : on ? c.primary : c.text,
    border: kind === 'outline' ? (on ? c.primary : c.border) : 'transparent',
  };
};
const ToggleFace = (p: { kind: ToggleKind; size: Size; on: () => boolean; off: () => boolean; icon?: MaybeSignal<IconName>; title?: Str; onPress: () => void; style?: Box; testID?: string }) => {
  const look = () => toggleLook(p.kind, p.on(), p.off());
  const h = heights[p.size] - 4;
  return (
    <View
      testID={p.testID} onPress={() => !p.off() && p.onPress()}
      style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: h, minWidth: h, paddingHorizontal: p.title !== undefined ? (p.size === 'small' ? 8 : 12) : 0,
        borderRadius: 8, borderWidth: 1, borderColor: () => look().border, backgroundColor: () => look().bg, ...p.style,
      }}
    >
      {p.icon && <Icon name={p.icon} size={p.size === 'small' ? 16 : p.size === 'large' ? 22 : 18} color={() => look().fg} />}
      {p.title !== undefined && <Text numberOfLines={1} style={{ fontSize: fontSize(p.size), fontWeight: '500', color: () => look().fg }}>{p.title}</Text>}
    </View>
  );
};

/**
 * A button that stays pressed until it is pressed again: Bold, Mute, Pin. <Toggle icon={icons.bold} pressed={bold} onChange={setBold} />
 * Without pressed it keeps its state itself (defaultPressed). testID: the button; <testID> has the state in its look only.
 */
export const Toggle = (p: {
  pressed?: MaybeSignal<boolean>; defaultPressed?: boolean; onChange?: (pressed: boolean) => void; icon?: MaybeSignal<IconName>; title?: Str;
  /** ghost (no line until pressed, the default) or outline */ kind?: ToggleKind; size?: Size; disabled?: MaybeSignal<boolean>; style?: Box; testID?: string;
}) => {
  const [own, setOwn] = createSignal(!!p.defaultPressed);
  const on = () => (p.pressed === undefined ? own() : !!val(p.pressed));
  return (
    <ToggleFace
      kind={p.kind ?? 'ghost'} size={p.size ?? 'medium'} on={on} off={() => !!val(p.disabled ?? false)} icon={p.icon} title={p.title} style={p.style} testID={p.testID}
      onPress={() => {
        const next = !on();
        if (p.pressed === undefined) setOwn(next);
        p.onChange?.(next);
      }}
    />
  );
};

/**
 * Toggles side by side: one of them pressed (value is a key or null) or, with multiple, any of them (value is a list):
 * text alignment, or Bold / Italic / Underline in a toolbar. <ToggleGroup multiple items={[...]} value={marks} onChange={setMarks} />
 * Without value it keeps the state itself (defaultValue). A pressed one is let go with another press (one: value null,
 * unless required). attached: joined into one row like a ButtonGroup. testIDs: <testID>-<key>
 */
export const ToggleGroup = <M extends boolean = false>(p: {
  items: readonly GroupItem[]; multiple?: M; value?: MaybeSignal<M extends true ? readonly string[] : string | null>;
  defaultValue?: M extends true ? readonly string[] : string | null; onChange?: (value: M extends true ? string[] : string | null) => void;
  /** one of them stays pressed (not with multiple) */ required?: boolean; kind?: ToggleKind; size?: Size; attached?: boolean; gap?: number; style?: Box; testID?: string;
}) => {
  const kind = p.kind ?? 'ghost';
  const size = p.size ?? 'medium';
  const list = (v: unknown): string[] => (Array.isArray(v) ? [...v] : v === null || v === undefined ? [] : [String(v)]);
  const [own, setOwn] = createSignal<string[]>(list(p.defaultValue));
  const chosen = () => (p.value === undefined ? own() : list(val(p.value as MaybeSignal<unknown>)));
  const press = (key: string) => {
    const now = chosen();
    const has = now.includes(key);
    let next: string[];
    if (p.multiple) next = has ? now.filter((k) => k !== key) : p.items.filter((i) => i.key === key || now.includes(i.key)).map((i) => i.key);
    else next = has ? (p.required ? now : []) : [key];
    if (p.value === undefined) setOwn(next);
    p.onChange?.((p.multiple ? next : next[0] ?? null) as never);
  };
  if (p.attached)
    return (
      <View testID={p.testID} style={{ flexDirection: 'row', alignSelf: 'flex-start', borderRadius: 10, borderWidth: 1, overflow: 'hidden', borderColor: col('border'), ...p.style }}>
        {p.items.map((item, i) => (
          <View
            testID={p.testID && `${p.testID}-${item.key}`}
            onPress={() => !val(item.disabled ?? false) && (item.onPress?.(), press(item.key))}
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: heights[size] - 2, minWidth: heights[size] - 2,
              paddingHorizontal: item.title !== undefined ? 12 : 0, ...(i > 0 ? { borderLeftWidth: 1, borderLeftColor: col('border') } : null),
              backgroundColor: () => toggleLook(kind, chosen().includes(item.key), false).bg,
            }}
          >
            {item.icon && <Icon name={item.icon} size={size === 'small' ? 16 : 18} color={() => toggleLook(kind, chosen().includes(item.key), !!val(item.disabled ?? false)).fg} />}
            {item.title !== undefined && (
              <Text numberOfLines={1} style={{ fontSize: fontSize(size), fontWeight: '500', color: () => toggleLook(kind, chosen().includes(item.key), !!val(item.disabled ?? false)).fg }}>{item.title}</Text>
            )}
          </View>
        ))}
      </View>
    );
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: p.gap ?? 2, ...p.style }}>
      {p.items.map((item) => (
        <ToggleFace
          kind={kind} size={size} icon={item.icon} title={item.title} testID={p.testID && `${p.testID}-${item.key}`}
          on={() => chosen().includes(item.key)} off={() => !!val(item.disabled ?? false)}
          onPress={() => (item.onPress?.(), press(item.key))}
        />
      ))}
    </View>
  );
};

/**
 * A button with an arrow beside it that opens a menu of more actions:
 * <SplitButton title='Save' onPress={save} items={[{ label: 'Save as…', value: 'as' }]} onSelect={(v) => ...} />
 * testIDs: <testID>-main, <testID>-menu; the menu's items popup-<value>.
 */
export const SplitButton = (p: {
  title: Str; icon?: MaybeSignal<IconName>; onPress: () => void; items: MaybeSignal<readonly PopupItem[]>; onSelect: (value: string) => void;
  kind?: GroupKind; size?: Size; disabled?: MaybeSignal<boolean>; loading?: MaybeSignal<boolean>; menuWidth?: number; style?: Box; testID?: string;
}) => {
  const kind = p.kind ?? 'primary';
  const size = p.size ?? 'medium';
  const off = () => !!val(p.disabled ?? false) || !!val(p.loading ?? false);
  let own: Handle;
  const open = async () => {
    const value = await showPopup(rectOf(own), val(p.items), { placement: 'bottom', align: 'end', width: p.menuWidth });
    if (value !== null) p.onSelect(value);
  };
  return (
    <View ref={(h) => (own = h)} testID={p.testID} style={groupFrame(kind, false, false, p.style)}>
      <Segment kind={kind} size={size} index={0} count={2} off={off} onPress={p.onPress} testID={p.testID && `${p.testID}-main`}>
        {(fg) => [
          () => (val(p.loading ?? false) ? <Spinner size='small' style={{ color: fg }} /> : p.icon ? <Icon name={p.icon} size={size === 'small' ? 16 : 18} color={fg} /> : null),
          <Text numberOfLines={1} style={{ fontSize: fontSize(size), fontWeight: '600', color: fg }}>{p.title}</Text>,
        ]}
      </Segment>
      <Segment kind={kind} size={size} index={1} count={2} off={() => !!val(p.disabled ?? false)} onPress={open} testID={p.testID && `${p.testID}-menu`}>
        {(fg) => <Icon name={icons.chevronDown} size={size === 'small' ? 15 : 17} color={fg} />}
      </Segment>
    </View>
  );
};

// ---- toolbar

export interface ToolbarItem {
  key: string;
  icon: MaybeSignal<IconName>;
  /** in the "more" menu, and for screen readers */
  label: Str;
  onPress?: () => void;
  disabled?: MaybeSignal<boolean>;
  selected?: MaybeSignal<boolean>;
  destructive?: boolean;
}
/** How many buttons are shown in a width: all, or as many as fit beside a "more" button that takes one place. */
export const toolbarFit = (width: number, count: number, itemWidth: number, gap = 0) => {
  const room = (n: number) => n * itemWidth + Math.max(0, n - 1) * gap;
  if (room(count) <= width) return count;
  return Math.max(0, Math.min(count, Math.floor((width + gap) / (itemWidth + gap)) - 1));
};

/**
 * A row of icon buttons; what doesn't fit goes into a menu behind "…" at the end.
 * testIDs: <testID>-<key>, <testID>-more; in the menu popup-<key>.
 */
export const Toolbar = (p: { items: MaybeSignal<readonly ToolbarItem[]>; iconSize?: number; gap?: number; align?: 'start' | 'center' | 'end'; menuWidth?: number; style?: Box; testID?: string }) => {
  const iconSize = p.iconSize ?? 20;
  const item = iconSize + 18;
  const gap = p.gap ?? 4;
  const [width, setWidth] = createSignal(0);
  const fit = createMemo(() => toolbarFit(width(), val(p.items).length, item, gap));
  let more: Handle;
  const button = (b: { icon: MaybeSignal<IconName>; selected?: MaybeSignal<boolean>; disabled?: MaybeSignal<boolean>; destructive?: boolean; onPress?: () => void }, testID?: string, ref?: (h: Handle) => void) => {
    const on = () => !!val(b.selected ?? false);
    return (
      <View
        ref={ref} testID={testID} onPress={() => !val(b.disabled ?? false) && b.onPress?.()}
        style={{ width: item, height: item, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: () => (on() ? theme().c.selected : 'transparent'), opacity: () => (val(b.disabled ?? false) ? 0.4 : 1) }}
      >
        <Icon name={b.icon} size={iconSize} color={() => theme().c[on() ? 'primary' : b.destructive ? 'error' : 'text']} />
      </View>
    );
  };
  const openMore = async () => {
    const rest = val(p.items).slice(fit());
    const value = await showPopup(rectOf(more), rest.map((r): PopupItem => ({ label: r.label, value: r.key, icon: val(r.icon), disabled: !!val(r.disabled ?? false), selected: !!val(r.selected ?? false), destructive: r.destructive })), { placement: 'bottom', align: 'end', width: p.menuWidth });
    rest.find((r) => r.key === value)?.onPress?.();
  };
  return (
    <View
      testID={p.testID} onLayout={(l) => setWidth(l.width)}
      style={{ height: item, flexDirection: 'row', alignItems: 'center', gap, justifyContent: { start: 'flex-start', center: 'center', end: 'flex-end' }[p.align ?? 'start'] as 'flex-start', overflow: 'hidden', ...p.style }}
    >
      {() => {
        if (!width()) return null;
        const all = val(p.items);
        const n = fit();
        return [
          ...all.slice(0, n).map((b) => button(b, p.testID && `${p.testID}-${b.key}`)),
          n < all.length && button({ icon: icons.ellipsis, onPress: openMore }, p.testID && `${p.testID}-more`, (h) => (more = h)),
        ];
      }}
    </View>
  );
};

// ---- a confirm next to a button

export interface PopconfirmProps {
  title: Str;
  message?: Str;
  okText?: Str;
  cancelText?: Str;
  /** the OK button in red */
  destructive?: boolean;
  /** default a warning sign; null: none */
  icon?: IconName | null;
  /** a promise: the button turns into a spinner until it is done (a failure keeps it open) */
  onConfirm: () => unknown;
  onCancel?: () => void;
  placement?: Placement;
  /** the action sheet of MessageBox.confirm instead of a bubble: 'auto' (default) on narrow windows (phones) */
  sheet?: 'auto' | boolean;
  disabled?: MaybeSignal<boolean>;
  width?: number;
  style?: Box;
  /** the bubble <testID>, its buttons <testID>-ok and <testID>-cancel; the trigger <testID>-target. As a sheet: dialog-ok, dialog-cancel. */
  testID?: string;
  children?: Child;
}
/**
 * Asks before something is done, in a small bubble next to the button (on phones in a sheet from the bottom, as
 * MessageBox.confirm): <Popconfirm title='Delete the file?' destructive onConfirm={remove}><Button title='Delete' /></Popconfirm>
 */
export const Popconfirm = (p: PopconfirmProps) => {
  const id = p.testID ?? 'popconfirm';
  let own: Handle;
  const open = () => {
    if (val(p.disabled ?? false)) return;
    const okText = p.okText ? val(p.okText) : t('ln.ok', 'OK');
    const cancelText = p.cancelText ? val(p.cancelText) : t('ln.cancel', 'Cancel');
    if (p.sheet === true || (p.sheet !== false && !isWide())) {
      void MessageBox.confirm({ title: val(p.title), message: val(p.message ?? '') || val(p.title), okText, cancelText, destructive: p.destructive, onOk: p.onConfirm }).then((ok) => !ok && p.onCancel?.());
      return;
    }
    const [busy, setBusy] = createSignal(false);
    let done = false;
    const close = showPopover(
      rectOf(own),
      (closeIt) => (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {p.icon !== null && <Icon name={p.icon ?? icons.triangleAlert} size={20} color={col(p.destructive ? 'error' : 'warning')} />}
            <View style={{ flex: 1, gap: 4 }}>
              <Text testID={`${id}-title`} style={{ fontSize: 15, fontWeight: '600', color: col('text') }}>{p.title}</Text>
              {p.message !== undefined && <Text style={{ fontSize: 14, color: col('textSecondary') }}>{p.message}</Text>}
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
            <Button size='small' title={cancelText} disabled={busy} testID={`${id}-cancel`} onPress={closeIt} />
            <Button
              size='small' kind={p.destructive ? 'destructive' : 'primary'} title={okText} loading={busy} testID={`${id}-ok`}
              onPress={async () => {
                setBusy(true);
                try {
                  await p.onConfirm();
                } catch {
                  return void setBusy(false);
                }
                done = true;
                closeIt();
              }}
            />
          </View>
        </View>
      ),
      { placement: p.placement ?? 'top', width: p.width ?? 260, testID: id, onClose: () => !done && p.onCancel?.() },
    );
    void close;
  };
  return <View ref={(h) => (own = h)} testID={`${id}-target`} onPress={open} style={{ alignSelf: 'flex-start', ...p.style }}>{p.children}</View>;
};

// ---- share sheet

export interface ShareTarget {
  key: string;
  label: Str;
  icon: IconName;
  /** the background of its round icon (the icon is white on it) */
  color?: string;
}
export interface ShareOptions {
  title?: Str;
  /** a line under the title */
  text?: Str;
  /** one row, or several rows (each scrolls sideways) */
  targets?: readonly ShareTarget[] | readonly (readonly ShareTarget[])[];
  /** what is shared: the 'system' target gives it to the share dialog of the system, 'copy' copies url (or text) */
  content?: { text?: string; url?: string; title?: string; file?: string };
  /** the targets 'copy' (Copy link) and 'system' (More: the system's dialog) at the end, default true with content */
  copy?: boolean;
  system?: boolean;
  cancelText?: Str;
  /** testIDs: <testID>-<key>, <testID>-cancel (default 'share') */
  testID?: string;
}
/** the rows of a share sheet, with the targets that it adds itself */
export const shareRows = (o: Pick<ShareOptions, 'targets' | 'content' | 'copy' | 'system'>): ShareTarget[][] => {
  const list = o.targets ?? [];
  const rows = (list.length && Array.isArray(list[0]) ? list : list.length ? [list] : []) as ShareTarget[][];
  const own: ShareTarget[] = [];
  if (o.copy ?? (!!o.content && !!(o.content.url || o.content.text))) own.push({ key: 'copy', label: tr('ln.copyLink', 'Copy link'), icon: icons.link });
  if (o.system ?? !!o.content) own.push({ key: 'system', label: tr('ln.moreOptions', 'More'), icon: icons.ellipsis });
  if (!own.length) return rows.map((r) => [...r]);
  // beside the targets of one row, or in a row of their own
  return rows.length === 1 ? [[...rows[0], ...own]] : [...rows.map((r) => [...r]), own];
};

/**
 * Targets to share to, in a sheet from the bottom: `const key = await ShareSheet.open({ targets, content: { url } })`.
 * null: cancelled. 'copy' and 'system' are done by the sheet (and still returned).
 */
export const ShareSheet = {
  open: (o: ShareOptions) =>
    new Promise<string | null>((resolve) => {
      const id = o.testID ?? 'share';
      openOverlay((remove) => {
        const [open, setOpen] = createSignal(true);
        const close = (key: string | null) => {
          if (!open()) return;
          setOpen(false);
          setTimeout(remove, 300);
          resolve(key);
          if (key === 'copy') {
            const c = o.content ?? {};
            void clipboard.set(c.url || c.text || '').then(() => Toast.success(t('ln.copied', 'Copied')));
          }
          if (key === 'system') setTimeout(() => void share(o.content ?? {}).catch(() => {}), 250);
        };
        const target = (s: ShareTarget) => (
          <View testID={`${id}-${s.key}`} onPress={() => close(s.key)} style={{ width: 76, alignItems: 'center', gap: 7, paddingVertical: 4 }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: s.color ?? col('bgElevated') }}>
              <Icon name={s.icon} size={24} color={s.color ? '#ffffff' : col('text')} />
            </View>
            <Text numberOfLines={2} style={{ fontSize: 12, textAlign: 'center', color: col('textSecondary') }}>{s.label}</Text>
          </View>
        );
        return (
          <BottomSheet visible={open} onClose={() => close(null)} maxWidth={560} testID={id}>
            <View style={{ paddingTop: 12, paddingBottom: () => insets().bottom }}>
              <View style={{ paddingHorizontal: 20, paddingBottom: 10, gap: 4, alignItems: 'center' }}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: col('text') }}>{o.title ?? tr('ln.share', 'Share')}</Text>
                {o.text !== undefined && <Text numberOfLines={2} style={{ fontSize: 13, textAlign: 'center', color: col('textSecondary') }}>{o.text}</Text>}
              </View>
              {shareRows(o).map((row, i) => [
                i > 0 && <Line style={{ marginHorizontal: 16 }} />,
                <ScrollView horizontal showsIndicator={false} style={{ flexGrow: 0 }}>
                  <View style={{ flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 10 }}>{row.map(target)}</View>
                </ScrollView>,
              ])}
              <View testID={`${id}-cancel`} onPress={() => close(null)} style={{ marginTop: 8, height: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: col('bgElevated') }}>
                <Text style={{ fontSize: 17, color: col('text') }}>{o.cancelText ?? tr('ln.cancel', 'Cancel')}</Text>
              </View>
            </View>
          </BottomSheet>
        );
      });
    }),
};

// ---- dropdown menu over a list

export interface DropdownItem<T = string> {
  key: string;
  /** shown when no option has the value */
  title?: Str;
  options: Options<T>;
  value: MaybeSignal<T>;
  onChange: (value: T) => void;
  disabled?: boolean;
}
/** the text of a filter: the label of its option, or its title */
export const dropdownLabel = <T,>(options: readonly Option<T>[], value: T, title?: string) => {
  const o = options.find((x) => x.value === value);
  return o ? val(o.label) : title ?? '';
};

/**
 * Filters in a bar at the top of a list: a press drops the options of one below the bar, over the list (with a mask).
 * testIDs: <testID>-<key> (and -label), <testID>-option-<value>, <testID>-mask.
 */
export const DropdownMenu = (p: { items: readonly DropdownItem<any>[]; activeColor?: Color; /** of the panel, default 60% of the window */ maxHeight?: number; style?: Box; testID?: string }) => {
  const id = p.testID ?? 'dropdown';
  const active = () => (p.activeColor === undefined ? theme().c.primary : val(p.activeColor));
  const [open, setOpen] = createSignal<string | null>(null);
  let bar: Handle;
  let close: (() => void) | null = null;
  const panel = () =>
    openSoft((shown, done) => {
      const r = rectOf(bar);
      const top = r.y + r.height;
      // what is shown: the one open, also on the way out
      const [item, setItem] = createSignal(p.items.find((x) => x.key === untrack(open))!);
      createEffect(() => {
        const key = open();
        const it = p.items.find((x) => x.key === key);
        if (it) setItem(() => it);
      });
      onBack(() => void setOpen(null));
      void done;
      return (
        <>
          <View testID={`${id}-mask`} transition={200} feedback={false} onPress={() => setOpen(null)} style={{ position: 'absolute', top, left: 0, right: 0, bottom: 0, backgroundColor: col('mask'), opacity: () => (shown() ? 1 : 0) }} />
          <View pointerEvents='box-none' style={{ position: 'absolute', top, left: r.x, width: r.width, bottom: 0, overflow: 'hidden' }}>
            <View
              transition={200} catchTouches
              style={{ maxHeight: p.maxHeight ?? windowInfo().height * 0.6, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, overflow: 'hidden', backgroundColor: col('bgElevated'), translateY: () => (shown() ? 0 : '-100%') }}
            >
              <ScrollView style={{ flexGrow: 0 }}>
                {() => {
                  const it = item();
                  const value = val(it.value);
                  return toOptions(it.options).map((o, i) => {
                    const on = o.value === value;
                    return [
                      i > 0 && <Line style={{ marginLeft: 16 }} />,
                      <View
                        testID={`${id}-option-${o.value}`} onPress={() => void (!o.disabled && (it.onChange(o.value), setOpen(null)))}
                        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, opacity: o.disabled ? 0.4 : 1 }}
                      >
                        {o.icon && <Icon name={o.icon} size={18} color={on ? active : col('textSecondary')} />}
                        <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: on ? active : col('text'), fontWeight: on ? '600' : '400' }}>{o.label}</Text>
                        {on && <Icon name={icons.check} size={18} color={active} />}
                      </View>,
                    ];
                  });
                }}
              </ScrollView>
            </View>
          </View>
        </>
      );
    });
  createEffect(() => {
    const key = open();
    untrack(() => {
      if (key && !close) close = panel();
      else if (!key && close) {
        close();
        close = null;
      }
    });
  });
  onCleanup(() => close?.());
  return (
    <View ref={(h) => (bar = h)} testID={p.testID} style={{ height: 48, flexDirection: 'row', backgroundColor: col('bgElevated'), borderBottomWidth: 1, borderBottomColor: col('separator'), ...p.style }}>
      {p.items.map((it) => {
        const on = () => open() === it.key;
        const color = () => (on() ? active() : theme().c[it.disabled ? 'textDisabled' : 'text']);
        return (
          <View testID={`${id}-${it.key}`} feedback={false} onPress={() => !it.disabled && setOpen(on() ? null : it.key)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8 }}>
            <Text testID={`${id}-${it.key}-label`} numberOfLines={1} style={{ flexShrink: 1, fontSize: 15, color }}>{() => dropdownLabel(toOptions(it.options), val(it.value), it.title === undefined ? undefined : val(it.title))}</Text>
            <View transition={200} style={{ rotate: () => (on() ? 180 : 0) }}><Icon name={icons.chevronDown} size={14} color={color} /></View>
          </View>
        );
      })}
    </View>
  );
};

// ---- hotkeys

export type HotkeyHandler = () => unknown;
export interface Hotkey {
  /** 'mod+k', 'shift+?', 'escape', 'f2': mod is command on a Mac, control elsewhere */
  keys: string;
  /** false: not handled, the key goes on to the hotkeys before it */
  run: HotkeyHandler;
  /** for the list of shortcuts (Hotkeys.showHelp) */
  title?: Str;
  group?: Str;
  /** only while this is true */
  when?: () => boolean;
  /** also when it is pressed in a text field (ArrowUp, ArrowDown, Enter, Tab, PageUp, PageDown; Escape always comes) */
  fields?: boolean;
}
type HotkeyMap = { [keys: string]: HotkeyHandler | Omit<Hotkey, 'keys'> };

/** as matchShortcut, but a sign that needs shift on some keyboards ('?', '+') is found with shift or without it */
export const hotkeyMatches = (shortcut: string, k: Key, isMac?: boolean) => {
  const last = shortcut.slice(shortcut.lastIndexOf('+', shortcut.length - 2) + 1);
  const sign = last.length === 1 && !/[a-z0-9]/i.test(last);
  if (!sign) return matchShortcut(shortcut, k, isMac);
  const mods = shortcut.slice(0, -1).split('+').filter((m) => m && m.toLowerCase() !== 'shift');
  return k.key === last && matchShortcut([...mods, 'x'].join('+'), { ...k, key: 'x', shift: false }, isMac);
};

/** how a hotkey is written: ⇧⌘S or Ctrl+Shift+S; a sign without the shift that it needs ('shift+?' is ?) */
export const hotkeyText = (keys: string, isMac?: boolean) => {
  const last = keys.slice(keys.lastIndexOf('+', keys.length - 2) + 1);
  const sign = last.length === 1 && !/[a-z0-9]/i.test(last);
  if (!sign) return shortcutText(keys, isMac);
  const mods = keys.slice(0, -1).split('+').filter((m) => m && m.toLowerCase() !== 'shift');
  return mods.length ? shortcutText([...mods, 'x'].join('+'), isMac).slice(0, -1) + last : last;
};

interface Layer {
  list: Hotkey[];
  modal: boolean;
}
const layers: Layer[] = [];
let listening = false;
/** the newest first; a modal layer (an open palette) keeps the keys from those before it */
export const dispatchHotkey = (k: Key, list: readonly Layer[] = layers, isMac?: boolean) => {
  // a key pressed in a text field: only Escape, and those that ask for keys of fields
  const fits = (h: Hotkey) => !k.field || k.key === 'Escape' || !!h.fields;
  for (let i = list.length - 1; i >= 0; i--) {
    for (const h of list[i].list)
      if (fits(h) && hotkeyMatches(h.keys, k, isMac) && (!h.when || h.when()) && h.run() !== false) {
        if (k.key === 'Escape') escapeUsed(); // not also back
        return true;
      }
    if (list[i].modal) return false;
  }
  return false;
};

/**
 * Keyboard shortcuts of desktops and the web (keys typed into a text field are the field's, except with ctrl/command).
 * Hotkeys.add({ 'mod+k': open, 'shift+?': { run: Hotkeys.showHelp, title: 'Shortcuts' } }) while the owner lives.
 */
export const Hotkeys = {
  /** modal: while it is there, the hotkeys added before it get no keys (a dialog). Returns what removes them. */
  add: (map: HotkeyMap, o: { modal?: boolean } = {}) => {
    if (!listening) {
      listening = true;
      runWithOwner(null, () => onKey((k) => void dispatchHotkey(k), { fields: true }));
    }
    const layer: Layer = { modal: !!o.modal, list: Object.entries(map).map(([keys, v]) => (typeof v === 'function' ? { keys, run: v } : { keys, ...v })) };
    layers.push(layer);
    const remove = () => {
      const i = layers.indexOf(layer);
      if (i >= 0) layers.splice(i, 1);
    };
    onCleanup(remove);
    return remove;
  },
  /** those with a title that are active now, the newest first */
  list: (): Hotkey[] => {
    const out: Hotkey[] = [];
    for (let i = layers.length - 1; i >= 0; i--) {
      out.push(...layers[i].list.filter((h) => h.title !== undefined && (!h.when || h.when())));
      if (layers[i].modal) break;
    }
    return out;
  },
  /** ⇧⌘S or Ctrl+Shift+S */
  text: (keys: string) => hotkeyText(keys),
  /** the shortcuts with a title, in a sheet */
  showHelp: () => {
    const list = Hotkeys.list();
    void openSheet({
      title: tr('ln.shortcuts', 'Keyboard shortcuts'), scroll: true, testID: 'hotkeys',
      render: () => (
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          {list.map((h, i) => [
            i > 0 && <Line />,
            <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={{ flex: 1, fontSize: 15, color: col('text') }}>{h.title}</Text>
              <KeyCaps keys={h.keys} />
            </View>,
          ])}
        </View>
      ),
    });
  },
};

/** a shortcut as keys on a keyboard */
export const KeyCaps = (p: { keys: string; style?: Box }) => (
  <View style={{ paddingHorizontal: 7, height: 22, borderRadius: 6, borderWidth: 1, borderColor: col('border'), justifyContent: 'center', backgroundColor: col('bgSecondary'), ...p.style }}>
    <Text style={{ fontSize: 12, color: col('textSecondary') }}>{hotkeyText(p.keys)}</Text>
  </View>
);

// ---- command palette

export interface Command {
  id: string;
  title: Str;
  icon?: IconName;
  /** shown on the right: 'mod+s' (it isn't registered: see Hotkeys) */
  shortcut?: string;
  group?: Str;
  /** more words that find it */
  keywords?: string;
  disabled?: boolean;
  run?: () => void;
}
/** How well a command fits a query: 0 not at all. Every word of the query has to be found. */
export const commandScore = (c: { title: string; keywords?: string; group?: string }, query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  const title = c.title.toLowerCase();
  const more = `${c.keywords ?? ''} ${c.group ?? ''}`.toLowerCase();
  let score = 0;
  for (const w of words) {
    const at = title.indexOf(w);
    let s = 0;
    if (at === 0) s = 100;
    else if (at > 0 && /[\s\-_/.:]/.test(title[at - 1])) s = 60;
    else if (at > 0) s = 40;
    else if (more.includes(w)) s = 20;
    else {
      // the letters in this order (gt -> "Go to")
      let i = 0;
      for (const ch of title) if (ch === w[i]) i++;
      if (i === w.length) s = 10;
    }
    if (!s) return 0;
    score += s;
  }
  return score - title.length / 1000;
};
/** the commands that fit, the best first, kept together by group (in the order of their best) */
export const filterCommands = <C extends { title: Str; keywords?: string; group?: Str }>(commands: readonly C[], query: string): C[] => {
  const scored = commands.map((c, i) => ({ c, i, s: commandScore({ title: val(c.title), keywords: c.keywords, group: c.group === undefined ? undefined : val(c.group) }, query) })).filter((x) => x.s > 0);
  if (query.trim()) scored.sort((a, b) => b.s - a.s || a.i - b.i);
  const groups = new Map<string, C[]>();
  for (const { c } of scored) {
    const g = c.group === undefined ? '' : val(c.group);
    groups.set(g, [...(groups.get(g) ?? []), c]);
  }
  return [...groups.values()].flat();
};

/**
 * Commands to search and run: a field and the commands that fit; arrows (ctrl+n / ctrl+p in the field) and Enter.
 * Returns the id of the command that was run, or null. testIDs: <testID>-input, <testID>-<id>, <testID>-empty (default 'palette').
 */
export const openCommandPalette = (commands: MaybeSignal<readonly Command[]>, o: { placeholder?: Str; testID?: string } = {}) =>
  new Promise<string | null>((resolve) => {
    const id = o.testID ?? 'palette';
    openSoft((shown, close) => {
      const [query, setQuery] = createSignal('');
      const [index, setIndex] = createSignal(0);
      const list = createMemo(() => filterCommands(val(commands), query()).filter((c) => !c.disabled));
      createEffect(() => (list(), setIndex(0)));
      let scroll: Handle;
      let view = { y: 0, height: 0 };
      const rowHeight = 44;
      const headHeight = 28;
      // where a row is in the list (the titles of groups take room)
      const rowTop = (i: number) => {
        let y = 4;
        let group: string | undefined;
        const all = list();
        for (let k = 0; k <= i && k < all.length; k++) {
          const g = all[k].group === undefined ? '' : val(all[k].group!);
          if (g && g !== group) y += headHeight;
          group = g;
          if (k < i) y += rowHeight;
        }
        return y;
      };
      const move = (by: number) => {
        const n = list().length;
        if (!n) return;
        const i = (index() + by + n) % n;
        setIndex(i);
        const top = rowTop(i);
        if (top < view.y + 4) scroll?.scrollTo({ y: Math.max(0, top - headHeight - 4) });
        else if (top + rowHeight > view.y + view.height) scroll?.scrollTo({ y: top + rowHeight - view.height + 4 });
      };
      let finished = false;
      const finish = (c: Command | null) => {
        if (finished) return;
        finished = true;
        close();
        resolve(c?.id ?? null);
        if (c) setTimeout(() => c.run?.(), 0);
      };
      onBack(() => finish(null));
      Hotkeys.add(
        { arrowdown: { run: () => move(1), fields: true }, arrowup: { run: () => move(-1), fields: true }, 'ctrl+n': () => move(1), 'ctrl+p': () => move(-1), enter: () => finish(list()[index()] ?? null), escape: () => finish(null), 'mod+k': () => finish(null) },
        { modal: true },
      );
      const top = () => insets().top + (isWide() ? Math.round(windowInfo().height * 0.12) : 8);
      const side = () => Math.max(8, (windowInfo().width - 600) / 2);
      return (
        <>
          <View testID={`${id}-mask`} transition={180} feedback={false} onPress={() => finish(null)} style={{ ...cover, backgroundColor: col('mask'), opacity: () => (shown() ? 1 : 0) }} />
          <View
            testID={id} transition={180} catchTouches
            style={{
              position: 'absolute', top, left: side, right: side, borderRadius: 14, overflow: 'hidden', backgroundColor: col('bgElevated'), boxShadow: shadow,
              opacity: () => (shown() ? 1 : 0), translateY: () => (shown() ? 0 : -12),
            }}
          >
            <View style={{ height: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 }}>
              <Icon name={icons.search} size={19} color={col('textTertiary')} />
              <TextInput
                testID={`${id}-input`} bare autoFocus value={query} onChangeText={setQuery} onSubmit={() => finish(list()[index()] ?? null)} returnKey='go'
                placeholder={o.placeholder ?? tr('ln.typeCommand', 'Type a command…')} placeholderColor={col('textTertiary')} style={{ flex: 1, fontSize: 17, color: col('text') }}
              />
            </View>
            <Line />
            <ScrollView
              ref={(h) => (scroll = h)} onScroll={(s) => (view = { ...view, y: s.y })} onLayout={(l) => (view = { ...view, height: l.height })}
              style={{ flexGrow: 0, maxHeight: () => Math.min(420, windowInfo().height - top() - 52 - insets().bottom - 24) }}
            >
              <View style={{ paddingVertical: 4 }}>
                {() => {
                  const all = list();
                  if (!all.length) return <Text testID={`${id}-empty`} style={{ padding: 20, textAlign: 'center', fontSize: 15, color: col('textTertiary') }}>{t('ln.noMatch', 'Nothing found')}</Text>;
                  let group: string | undefined;
                  return all.map((c, i) => {
                    const g = c.group === undefined ? '' : val(c.group);
                    const head = g && g !== group ? <Text style={{ height: headHeight, paddingTop: 10, paddingHorizontal: 16, fontSize: 12, fontWeight: '600', color: col('textTertiary') }}>{g}</Text> : null;
                    group = g;
                    const on = () => index() === i;
                    return [
                      head,
                      <View
                        testID={`${id}-${c.id}`} onPress={() => finish(c)} onHover={(inside) => inside && setIndex(i)} feedback={false}
                        style={{ height: rowHeight, marginHorizontal: 6, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, backgroundColor: () => (on() ? theme().c.selected : 'transparent') }}
                      >
                        {c.icon && <Icon name={c.icon} size={18} color={() => theme().c[on() ? 'primary' : 'textSecondary']} />}
                        <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: col('text') }}>{c.title}</Text>
                        {c.shortcut && <KeyCaps keys={c.shortcut} />}
                      </View>,
                    ];
                  });
                }}
              </View>
            </ScrollView>
          </View>
        </>
      );
    });
  });

/** Opens the command palette with a shortcut (default mod+k) while it is shown; renders nothing. */
export const CommandPalette = (p: { commands: MaybeSignal<readonly Command[]>; hotkey?: string; placeholder?: Str; testID?: string; onRun?: (id: string) => void }) => {
  let opened = false;
  Hotkeys.add({
    [p.hotkey ?? 'mod+k']: () => {
      if (opened) return false;
      opened = true;
      void openCommandPalette(p.commands, p).then((id) => {
        opened = false;
        if (id) p.onRun?.(id);
      });
    },
  });
  return null;
};

// ---- loading in a part of the page

/**
 * Its children, covered with a spinner (and a text) while `loading`: nothing in it can be pressed then.
 * <LoadingOverlay loading={busy} text='Saving…'><Card>…</Card></LoadingOverlay>   testID: <testID>-cover
 */
export const LoadingOverlay = (p: { loading: MaybeSignal<boolean>; text?: Str; kind?: SpinnerKind; size?: Size; style?: Box; testID?: string; children?: Child }) => (
  <View testID={p.testID} style={p.style}>
    {p.children}
    <Presence when={() => !!val(p.loading)} from={{ opacity: 0 }} duration={180} style={{ ...cover }}>
      <View
        testID={p.testID && `${p.testID}-cover`} catchTouches feedback={false} onPress={() => {}}
        style={{ ...cover, alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: (p.style?.borderRadius as number) ?? 0, backgroundColor: () => withAlpha(theme().c.bgElevated, 0.72) }}
      >
        <LoadingSpinner kind={p.kind ?? 'ring'} size={p.size ?? 'large'} />
        {p.text !== undefined && <Text style={{ fontSize: 14, color: col('textSecondary') }}>{p.text}</Text>}
      </View>
    </Presence>
  </View>
);

// ---- a thin bar at the top

/** the next step of a bar that creeps on: slower and slower, never to the end */
export const creep = (v: number) => (v >= 0.95 ? v : v + (0.95 - v) * (v < 0.25 ? 0.1 : v < 0.65 ? 0.05 : 0.02));

const [barValue, setBarValue] = createSignal(0);
const [barFailed, setBarFailed] = createSignal(false);
let barTimer: any;
let barClose: (() => void) | null = null;
let barEnd: any;
const barColor = () => theme().c[barFailed() ? 'error' : 'primary'];
const barOpen = () => {
  clearTimeout(barEnd);
  if (barClose) return;
  barClose = openSoft((shown) => (
    <View
      testID='loading-bar' pointerEvents='none' transition={300}
      style={{ position: 'absolute', top: () => insets().top, left: 0, right: 0, height: 3, opacity: () => (shown() ? 1 : 0) }}
    >
      <View transition={200} style={{ width: '100%', height: 3, backgroundColor: barColor, boxShadow: '0 0 6px rgba(0,0,0,0.15)', translateX: () => `${(barValue() - 1) * 100}%` }} />
    </View>
  ));
};
const barStop = () => {
  clearInterval(barTimer);
  setBarValue(1);
  clearTimeout(barEnd);
  barEnd = setTimeout(() => {
    barClose?.();
    barClose = null;
    barEnd = setTimeout(() => (setBarValue(0), setBarFailed(false)), 300);
  }, 350);
};
/**
 * A thin bar at the top of the window while something loads (a page, a request): LoadingBar.start(); … LoadingBar.done().
 * It creeps on by itself; set(0..1) sets it.
 */
export const LoadingBar = {
  start: () => {
    clearInterval(barTimer);
    setBarFailed(false);
    setBarValue(0.08);
    barOpen();
    barTimer = setInterval(() => setBarValue(creep(untrack(barValue))), 250);
  },
  set: (fraction: number) => {
    barOpen();
    setBarValue(Math.max(0, Math.min(1, fraction)));
  },
  done: () => barStop(),
  /** to the end in red */
  fail: () => {
    setBarFailed(true);
    barStop();
  },
  /** where it is: 0..1 */
  value: () => barValue(),
  during: async <T,>(work: Promise<T>): Promise<T> => {
    LoadingBar.start();
    try {
      const r = await work;
      LoadingBar.done();
      return r;
    } catch (e) {
      LoadingBar.fail();
      throw e;
    }
  },
};

// ---- result

export type ResultStatus = 'success' | 'error' | 'info' | 'warning' | '403' | '404' | '500';
const resultLook: { [s in ResultStatus]: { icon: IconName; color: keyof ThemeColors; bg: keyof ThemeColors } } = {
  success: { icon: icons.circleCheck, color: 'success', bg: 'successBg' },
  error: { icon: icons.circleX, color: 'error', bg: 'errorBg' },
  info: { icon: icons.info, color: 'info', bg: 'infoBg' },
  warning: { icon: icons.triangleAlert, color: 'warning', bg: 'warningBg' },
  '403': { icon: icons.lock, color: 'warning', bg: 'warningBg' },
  '404': { icon: icons.compass, color: 'primary', bg: 'primaryBg' },
  '500': { icon: icons.server, color: 'error', bg: 'errorBg' },
};
const resultTitle = (s: ResultStatus) =>
  s === '404' ? tr('ln.notFound', 'Page not found') : s === '403' ? tr('ln.noAccess', 'No access') : s === '500' ? tr('ln.serverError', 'Something went wrong') : undefined;

/**
 * The result of something, on a whole page: a big icon, a title, a text and buttons.
 * <Result status='success' title='Payment done' text='…' actions={<Button title='Back home' kind='primary' />} />
 * 403, 404, 500: the number and a title of their own.
 */
export const Result = (p: { status?: ResultStatus; icon?: IconName; title?: Str; text?: Str; actions?: Child; /** below the buttons: details */ extra?: Child; style?: Box; testID?: string }) => {
  const status = p.status ?? 'info';
  const look = resultLook[status];
  const code = /^\d+$/.test(status);
  const title = p.title ?? resultTitle(status);
  return (
    <View testID={p.testID} style={{ alignItems: 'center', paddingHorizontal: 24, paddingVertical: 40, gap: 12, ...p.style }}>
      <View style={{ width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: col(look.bg), marginBottom: 4 }}>
        <Icon name={p.icon ?? look.icon} size={46} color={col(look.color)} />
      </View>
      {code && <Text testID={p.testID && `${p.testID}-code`} style={{ fontSize: 44, fontWeight: '800', letterSpacing: 2, color: col('textTertiary') }}>{status}</Text>}
      {title !== undefined && <Text testID={p.testID && `${p.testID}-title`} style={{ fontSize: 22, fontWeight: '700', textAlign: 'center', color: col('text') }}>{title}</Text>}
      {p.text !== undefined && <Text testID={p.testID && `${p.testID}-text`} style={{ maxWidth: 420, fontSize: 15, lineHeight: 21, textAlign: 'center', color: col('textSecondary') }}>{p.text}</Text>}
      {p.actions && <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 10 }}>{p.actions}</View>}
      {p.extra && <View style={{ alignSelf: 'stretch', marginTop: 12 }}>{p.extra}</View>}
    </View>
  );
};
