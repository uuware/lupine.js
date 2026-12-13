import { Child, For, gesture, insets, onBack, Platform, ScrollView, Show, Spinner, Text, TextInput, View, windowInfo } from 'lupine.native.core';
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import { t } from './i18n';
import { col, theme } from './theme';
import { Color, Header, Icon, isWide, Line, Str, val } from './ui';
import type { IconName } from './icons';
import { autoHost } from './overlay-host';
import * as icons from 'lupine.core/icons';

// Everything that lies over the pages: each overlay is a view of its own at the end of the root.

interface Overlay {
  id: number;
  render: () => Child;
}
const [overlays, setOverlays] = createSignal<Overlay[]>([]);
let nextId = 1;

/** OverlayHosts that are shown: none in a page of lupine.web, which gets overlays of its own (autoHost) */
const [hosts, setHosts] = createSignal(0);

/** Something over everything else; returns a function that removes it. */
export const openOverlay = (render: (remove: () => void) => Child) => {
  if (!untrack(hosts)) autoHost(PageOverlays);
  const id = nextId++;
  const remove = () => setOverlays((list) => list.filter((o) => o.id !== id));
  setOverlays((list) => [...list, { id, render: () => render(remove) }]);
  return remove;
};

const list = () => <For each={overlays}>{(o) => o.render()}</For>;
/**
 * The overlays, at the end of the root. In the browser they are in a box that cuts off what is outside it: a panel on its
 * way in or out (moved down by its height) would otherwise make the page longer, a second scroll bar for a moment.
 * (Not on the other platforms: where views are windows (Windows), a box would cover the pages.)
 */
const inBox = () => (
  <Show when={() => overlays().length > 0}>
    <View pointerEvents='box-none' style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {list()}
    </View>
  </Show>
);
export const OverlayHost = () => {
  setHosts((n) => n + 1);
  onCleanup(() => setHosts((n) => n - 1));
  return Platform.OS === 'web' ? inBox() : list();
};
/** the overlays of a page without an OverlayHost (made by autoHost); nothing while an app shows its own */
const PageOverlays = () => <Show when={() => hosts() === 0}>{inBox()}</Show>;

const duration = 220;
/** shown: false -> true right after the first frame, and back for the way out */
const usePresence = () => {
  const [shown, setShown] = createSignal(false);
  const timer = setTimeout(() => setShown(true), 30);
  onCleanup(() => clearTimeout(timer));
  return { shown, hide: (then: () => void) => (setShown(false), setTimeout(then, duration)) };
};

/** A panel over a dimmed background. */
const Sheet = (p: { from: 'bottom' | 'left' | 'right'; width?: () => number; onClose: () => void; shown: () => boolean; testID?: string; children?: Child }) => {
  onBack(() => p.onClose());
  const side = p.from !== 'bottom';
  const away = p.from === 'left' ? '-100%' : '100%';
  const move = () => (p.shown() ? '0%' : away);
  // two views, not one that contains both: where views are windows (Windows), a container would cover the pages
  return (
    <>
      <View
        transition={duration} feedback={false} onPress={p.onClose} testID={p.testID && `${p.testID}-mask`}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: col('mask'), opacity: () => (p.shown() ? 1 : 0) }}
      />
      <View
        transition={duration} catchTouches testID={p.testID}
        style={{
          position: 'absolute', bottom: 0, ...(p.from === 'left' ? { left: 0 } : { right: 0 }), ...(side ? { top: 0, width: p.width } : { left: 0 }),
          backgroundColor: col(p.from === 'left' ? 'bgSecondary' : side ? 'bg' : 'bgSecondary'),
          ...(side ? { translateX: move } : { translateY: move }),
        }}
      >
        {p.children}
      </View>
    </>
  );
};

// ---- toast

export type ToastKind = 'info' | 'success' | 'warning' | 'error';
export interface ToastAction {
  label: string;
  onPress: () => void;
}
let hideToast: (() => void) | null = null;
const toastIcon = (kind: ToastKind) => (kind === 'info' ? icons.info : kind === 'success' ? icons.circleCheck : kind === 'warning' ? icons.triangleAlert : icons.circleX);
const toast = (kind: ToastKind, text: string, ms?: number, action?: ToastAction) => {
  hideToast?.(); // one at a time
  const remove = openOverlay(() => {
    const { shown, hide } = usePresence();
    const close = (hideToast = () => {
      if (hideToast === close) hideToast = null;
      hide(remove);
    });
    const timer = setTimeout(close, ms ?? Math.min(6000, 1800 + text.length * 60) + (action ? 2000 : 0));
    onCleanup(() => clearTimeout(timer));
    const side = () => Math.max(24, (windowInfo().width - 400) / 2);
    return (
      <View
        transition={duration} testID='toast'
        style={{
          position: 'absolute', top: () => insets().top + 56, left: side, right: side, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
          paddingHorizontal: 16, paddingVertical: 11, borderRadius: 16, borderWidth: 1, borderColor: col('border'), backgroundColor: col('bgElevated'), boxShadow: '0 8px 24px rgba(0,0,0,0.18)', opacity: () => (shown() ? 1 : 0),
        }}
      >
        <Icon name={toastIcon(kind)} size={18} color={col(kind)} />
        <Text testID='toast-text' numberOfLines={3} style={{ flexShrink: 1, fontSize: 15, color: col('text') }}>{text}</Text>
        {action && (
          <View testID='toast-action' onPress={() => (action.onPress(), close())} style={{ marginLeft: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: col('primary') }}>{action.label}</Text>
          </View>
        )}
      </View>
    );
  });
};
/** A short note at the top that goes away by itself; a new one takes the place of the one shown. */
export const Toast = {
  info: (text: string, ms?: number) => toast('info', text, ms),
  success: (text: string, ms?: number) => toast('success', text, ms),
  warning: (text: string, ms?: number) => toast('warning', text, ms),
  error: (text: string, ms?: number) => toast('error', text, ms),
  /** with a button: Toast.show({ kind: 'success', text: 'Sent', action: { label: 'View', onPress } }) */
  show: (o: { text: string; kind?: ToastKind; ms?: number; action?: ToastAction }) => toast(o.kind ?? 'info', o.text, o.ms, o.action),
};

// ---- snackbar

export interface SnackbarOptions {
  /** a button: "Undo", "Retry" */
  action?: ToastAction;
  /** how long it stays, default 4 s (6 s with an action) */
  ms?: number;
  kind?: ToastKind;
  /** how it went away: the button, the time, closed (x or close()) */
  onClose?: (why: 'action' | 'timeout' | 'closed') => void;
  /** an x to close it */
  closable?: boolean;
}
const snacks: (() => void)[] = [];
let snackShown = false;
const nextSnack = () => {
  const show = snacks.shift();
  snackShown = !!show;
  show?.();
};
/**
 * A note at the bottom, with a button: Snackbar.show('Deleted', { action: { label: 'Undo', onPress: undo } }).
 * Several wait for each other (one after another). Returns { close }.
 */
export const Snackbar = {
  show: (text: string, o: SnackbarOptions = {}) => {
    let closeIt: ((why: 'action' | 'timeout' | 'closed') => void) | null = null;
    let cancelled = false;
    const open = () => {
      if (cancelled) return nextSnack();
      const remove = openOverlay(() => {
        const { shown, hide } = usePresence();
        let done = false;
        const close = (closeIt = (why) => {
          if (done) return;
          done = true;
          o.onClose?.(why);
          hide(() => (remove(), nextSnack()));
        });
        const timer = setTimeout(() => close('timeout'), o.ms ?? (o.action ? 6000 : 4000));
        onCleanup(() => clearTimeout(timer));
        const side = () => Math.max(12, (windowInfo().width - 560) / 2);
        return (
          <View
            transition={duration} testID='snackbar'
            style={{
              position: 'absolute', bottom: () => insets().bottom + 16, left: side, right: side, flexDirection: 'row', alignItems: 'center', gap: 10,
              paddingLeft: 16, paddingRight: 8, minHeight: 48, borderRadius: 10, backgroundColor: () => theme().c.text,
              boxShadow: '0 4px 14px rgba(0,0,0,0.25)', opacity: () => (shown() ? 1 : 0), translateY: () => (shown() ? 0 : 20),
            }}
          >
            {o.kind && <Icon name={toastIcon(o.kind)} size={18} color={col(o.kind)} />}
            <Text testID='snackbar-text' numberOfLines={2} style={{ flex: 1, paddingVertical: 12, fontSize: 15, color: () => theme().c.bg }}>{text}</Text>
            {o.action && (
              <View testID='snackbar-action' onPress={() => (o.action!.onPress(), close('action'))} style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: () => theme().c.primaryBg }}>{o.action.label}</Text>
              </View>
            )}
            {o.closable && (
              <View testID='snackbar-close' onPress={() => close('closed')} style={{ padding: 8 }}>
                <Icon name={icons.x} size={18} color={() => theme().c.bg} />
              </View>
            )}
          </View>
        );
      });
    };
    snacks.push(open);
    if (!snackShown) nextSnack();
    return {
      close: () => {
        if (closeIt) closeIt('closed');
        else cancelled = true;
      },
    };
  },
};

// ---- progress

/**
 * A box at the bottom while something takes a while (an upload): const box = showProgress('Photos'); box.set(0.4); box.close().
 * set: 0..1, and a new title if given. Pages can still be used under it.
 */
export const showProgress = (title?: string) => {
  const [value, setValue] = createSignal(0);
  const [text, setText] = createSignal(title ?? t('ln.uploading', 'Uploading…'));
  let close: () => void = () => remove();
  const remove = openOverlay(() => {
    const { shown, hide } = usePresence();
    close = () => hide(remove);
    const side = () => Math.max(16, (windowInfo().width - 480) / 2);
    const part = () => Math.min(1, Math.max(0, value()));
    return (
      <View
        transition={duration} catchTouches testID='progress-box'
        style={{
          position: 'absolute', left: side, right: side, bottom: () => insets().bottom + 24, gap: 10, padding: 16, borderRadius: 14,
          borderWidth: 1, borderColor: col('border'), backgroundColor: col('bgElevated'), opacity: () => (shown() ? 1 : 0),
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text testID='progress-box-title' numberOfLines={2} style={{ flex: 1, fontSize: 15, color: col('text') }}>{text}</Text>
          <Text testID='progress-box-percent' style={{ fontSize: 15, fontWeight: '600', color: col('primary') }}>{() => `${Math.round(part() * 100)}%`}</Text>
        </View>
        <View style={{ height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: col('separator') }}>
          <View transition={250} style={{ width: '100%', height: 6, borderRadius: 3, backgroundColor: col('primary'), translateX: () => `${(part() - 1) * 100}%` }} />
        </View>
      </View>
    );
  });
  return {
    set: (fraction: number, newTitle?: string) => {
      setValue(fraction);
      if (newTitle !== undefined) setText(newTitle);
    },
    close: () => close(),
  };
};

// ---- action sheet

export interface SheetOption {
  label: string;
  value: string;
  icon?: IconName;
}
type SelectProps = { title?: string; cancelText?: string };

const openSelect = (p: SelectProps & { selected?: string; destructive?: string; options: SheetOption[] }) =>
  new Promise<string | null>((done) => {
    openOverlay((remove) => {
      const { shown, hide } = usePresence();
      const close = (value: string | null) => {
        hide(remove);
        done(value);
      };
      return (
        <Sheet from='bottom' shown={shown} onClose={() => close(null)} testID='sheet'>
          <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', padding: 10, gap: 10, paddingBottom: () => insets().bottom + 10 }}>
            <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: col('bgElevated'), borderWidth: 0.5, borderColor: col('separator'), boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
              {p.title && <Text style={{ padding: 12, fontSize: 13, textAlign: 'center', color: col('textSecondary') }}>{p.title}</Text>}
              {p.options.map((o, i) => {
                const color = col(o.value === p.destructive ? 'error' : 'primary');
                return [
                  (i > 0 || p.title) && <Line />,
                  <View testID={`option-${o.value}`} onPress={() => close(o.value)} style={{ height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16 }}>
                    {o.icon && <Icon name={o.icon} size={20} color={color} />}
                    <Text style={{ fontSize: 18, color }}>{o.label}</Text>
                    {o.value === p.selected && <Icon name={icons.check} size={18} color={color} />}
                  </View>,
                ];
              })}
            </View>
            <View testID='sheet-cancel' onPress={() => close(null)} style={{ height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: col('bgElevated'), borderWidth: 0.5, borderColor: col('separator'), boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
              <Text style={{ fontSize: 18, fontWeight: '600', color: col('primary') }}>{p.cancelText || t('ln.cancel', 'Cancel')}</Text>
            </View>
          </View>
        </Sheet>
      );
    });
  });

/** texts: the index of the one chosen, -1 when the sheet is closed (option-<index>; destructive: an index, in red) */
function select(p: SelectProps & { options: string[]; selected?: number; destructive?: number }): Promise<number>;
/** options with values: the value chosen, null when the sheet is closed (option-<value>) */
function select(p: SelectProps & { options: SheetOption[]; selected?: string; destructive?: string }): Promise<string | null>;
function select(p: SelectProps & { options: (string | SheetOption)[]; selected?: string | number; destructive?: string | number }): Promise<number | string | null> {
  if (p.options.every((o) => typeof o === 'string')) {
    const key = (i: number | undefined) => (i === undefined ? undefined : String(i));
    return openSelect({ ...p, selected: key(p.selected as number), destructive: key(p.destructive as number), options: (p.options as string[]).map((label, i) => ({ label, value: String(i) })) }).then((v) => (v === null ? -1 : Number(v)));
  }
  return openSelect(p as Parameters<typeof openSelect>[0]);
}

/** Choices in a sheet from the bottom: `const i = await ActionSheet.select({ title, options: ['Edit', 'Delete'] })`. */
export const ActionSheet = { select };

// ---- confirm and alert, in the same style

const ask = (p: { title?: string; message: string; buttons: { title: string; value: boolean; destructive?: boolean; testID: string }[]; cancel?: string; onOk?: () => unknown }) =>
  new Promise<boolean>((done) => {
    openOverlay((remove) => {
      const { shown, hide } = usePresence();
      const [busy, setBusy] = createSignal(false);
      let closed = false;
      const close = async (value: boolean) => {
        if (busy() || closed) return;
        if (value && p.onOk) {
          // it stays until the work is done; a failure keeps it open
          setBusy(true);
          try {
            await p.onOk();
          } catch {
            return void setBusy(false);
          }
        }
        closed = true;
        hide(remove);
        done(value);
      };
      const row = (title: string, color: 'primary' | 'error', bold: boolean, value: boolean, testID: string) => (
        <View testID={testID} onPress={() => void close(value)} style={{ height: 52, alignItems: 'center', justifyContent: 'center', opacity: () => (busy() && !value ? 0.4 : 1) }}>
          {() => (busy() && value ? <Spinner size='small' testID={`${testID}-busy`} style={{ color: col(color) }} /> : <Text style={{ fontSize: 18, fontWeight: bold ? '600' : 'normal', color: col(color) }}>{title}</Text>)}
        </View>
      );
      return (
        <Sheet from='bottom' shown={shown} onClose={() => void close(false)} testID='dialog'>
          <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', padding: 10, gap: 10, paddingBottom: () => insets().bottom + 10 }}>
            <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: col('bgElevated'), borderWidth: 0.5, borderColor: col('separator'), boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
              {p.title && <Text style={{ paddingTop: 14, paddingHorizontal: 16, marginBottom: -8, fontSize: 15, fontWeight: '600', textAlign: 'center', color: col('text') }}>{p.title}</Text>}
              <Text testID='dialog-text' style={{ padding: 16, fontSize: 14, textAlign: 'center', color: col('textSecondary') }}>{p.message}</Text>
              {p.buttons.map((b) => [<Line />, row(b.title, b.destructive ? 'error' : 'primary', false, b.value, b.testID)])}
            </View>
            {p.cancel && <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: col('bgElevated'), borderWidth: 0.5, borderColor: col('separator'), boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>{row(p.cancel, 'primary', true, false, 'dialog-cancel')}</View>}
          </View>
        </Sheet>
      );
    });
  });

/** a text in a sheet: the text, or null when it is cancelled */
const prompt = (p: { title?: string; message?: string; value?: string; placeholder?: string; okText?: string; cancelText?: string; secure?: boolean; multiline?: boolean; required?: boolean; maxLength?: number }) =>
  new Promise<string | null>((done) => {
    openOverlay((remove) => {
      const { shown, hide } = usePresence();
      const [text, setText] = createSignal(p.value ?? '');
      const empty = () => !!p.required && !text().trim();
      const close = (value: string | null) => {
        if (value !== null && empty()) return;
        hide(remove);
        done(value);
      };
      const button = (title: string, bold: boolean, value: () => string | null, testID: string, off?: () => boolean) => (
        <View testID={testID} onPress={() => close(value())} style={{ flex: 1, height: 50, alignItems: 'center', justifyContent: 'center', opacity: () => (off?.() ? 0.4 : 1) }}>
          <Text style={{ fontSize: 17, fontWeight: bold ? '600' : 'normal', color: col('primary') }}>{title}</Text>
        </View>
      );
      return (
        <Sheet from='bottom' shown={shown} onClose={() => close(null)} testID='prompt'>
          <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center', padding: 10, paddingBottom: () => insets().bottom + 10 }}>
            <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: col('bgElevated'), borderWidth: 0.5, borderColor: col('separator'), boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
              <View style={{ padding: 16, gap: 10 }}>
                {p.title && <Text style={{ fontSize: 15, fontWeight: '600', textAlign: 'center', color: col('text') }}>{p.title}</Text>}
                {p.message && <Text style={{ fontSize: 14, textAlign: 'center', color: col('textSecondary') }}>{p.message}</Text>}
                <TextInput
                  testID='prompt-input' autoFocus value={text} onChangeText={setText} onSubmit={() => !p.multiline && close(text())} placeholder={p.placeholder} secureTextEntry={p.secure} multiline={p.multiline}
                  maxLength={p.maxLength} returnKey='done'
                  style={{ fontSize: 16, color: col('inputText'), backgroundColor: col('inputBg'), borderWidth: 1, borderColor: col('inputBorder'), borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, height: p.multiline ? 110 : 40 }}
                />
              </View>
              <Line />
              <View style={{ flexDirection: 'row' }}>
                {button(p.cancelText || t('ln.cancel', 'Cancel'), false, () => null, 'prompt-cancel')}
                <View style={{ width: 1, backgroundColor: col('separator') }} />
                {button(p.okText || t('ln.ok', 'OK'), true, text, 'prompt-ok', empty)}
              </View>
            </View>
          </View>
        </Sheet>
      );
    });
  });

export const MessageBox = {
  /** `const name = await MessageBox.prompt({ title: 'Name', value: old })`: null when cancelled */
  prompt,
  /** onOk: done before it closes (a promise: a spinner on the button meanwhile; a failure keeps it open) */
  confirm: (p: { title?: string; message: string; okText?: string; cancelText?: string; destructive?: boolean; onOk?: () => unknown }) =>
    ask({ title: p.title, message: p.message, buttons: [{ title: p.okText || t('ln.ok', 'OK'), value: true, destructive: p.destructive, testID: 'dialog-ok' }], cancel: p.cancelText || t('ln.cancel', 'Cancel'), onOk: p.onOk }),
  alert: async (p: { message: string; okText?: string }): Promise<void> => {
    await ask({ message: p.message, buttons: [{ title: p.okText || t('ln.ok', 'OK'), value: true, testID: 'dialog-ok' }] });
  },
};

// ---- panels that are opened and closed by a signal

const usePanel = (visible: () => boolean, content: (shown: () => boolean) => Child) => {
  let close: (() => void) | null = null;
  createEffect(() => {
    if (visible() && !close) {
      const remove = openOverlay(() => {
        const { shown, hide } = usePresence();
        close = () => {
          close = null;
          hide(remove);
        };
        return content(shown);
      });
    } else if (!visible() && close) close();
  });
  onCleanup(() => close?.());
};

/** A sheet with its own content. Drag its head down, or touch what is behind it, to close it. */
export const BottomSheet = (p: { visible: () => boolean; onClose: () => void; color?: Color; maxWidth?: number; maxHeight?: () => number; head?: Child; testID?: string; children?: Child }) => {
  const side = () => Math.max(0, (windowInfo().width - (p.maxWidth ?? Infinity)) / 2);
  usePanel(p.visible, (shown) => {
    const [drag, setDrag] = createSignal(0);
    onBack(() => p.onClose());
    return (
      <>
        <View
          transition={duration} feedback={false} onPress={p.onClose} testID={p.testID && `${p.testID}-mask`}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: col('mask'), opacity: () => (shown() ? 1 : 0) }}
        />
        <View
          transition={() => (drag() ? 0 : duration)} catchTouches testID={p.testID}
          style={{
            position: 'absolute', left: side, right: side, bottom: 0, maxHeight: p.maxHeight, overflow: 'hidden', borderTopLeftRadius: 20, borderTopRightRadius: 20,
            backgroundColor: p.color ?? col('bgSecondary'), boxShadow: '0 -6px 28px rgba(0,0,0,0.2)', translateY: () => (shown() ? drag() : '100%'),
          }}
        >
          <View
            onTouch={gesture({
              slop: 8,
              onPan: (g) => setDrag(Math.max(0, g.dy)),
              onEnd: (g) => (g.dy > 90 || g.vy > 800 ? p.onClose() : setDrag(0)),
            })}
          >
            <View style={{ alignSelf: 'center', width: 38, height: 4, borderRadius: 2, marginTop: 8, opacity: 0.45, backgroundColor: col('textTertiary') }} />
            {p.head}
          </View>
          {p.children}
        </View>
      </>
    );
  });
  return null;
};

/** A window that slides in from the right. */
export const SlidePanel = (p: { visible: () => boolean; onClose: () => void; title: Str; testID?: string; children?: Child }) => {
  usePanel(p.visible, (shown) => (
    <Sheet from='right' shown={shown} width={() => (isWide() ? 520 : windowInfo().width)} onClose={p.onClose} testID={p.testID}>
      <Header title={p.title} onBack={p.onClose} />
      <ScrollView style={{ flex: 1 }}>{p.children}</ScrollView>
    </Sheet>
  ));
  return null;
};

/** The drawer on the left. */
export const SideMenu = (p: { visible: () => boolean; onClose: () => void; testID?: string; children?: Child }) => {
  usePanel(p.visible, (shown) => (
    <Sheet from='left' shown={shown} width={() => Math.min(300, windowInfo().width * 0.8)} onClose={p.onClose} testID={p.testID}>
      <View style={{ flex: 1, paddingTop: () => insets().top }}>{p.children}</View>
    </Sheet>
  ));
  return null;
};

export { Show, theme, val };
