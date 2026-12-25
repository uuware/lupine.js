// OTP: a one-time code or a PIN in boxes, one character each. One input that nobody sees holds the whole code, so the
// focus stays in one place on every platform: typing, deleting and pasting are its own.
import { clipboard, Handle, MaybeSignal, Style, Text, TextInput, View, ViewStyle } from 'lupine.native.core';
import { createEffect, createSignal, onCleanup, untrack } from 'lupine.core';
import { Shake } from './motion';
import { col, theme } from './theme';
import { Field, Str, val } from './ui';

export type OtpKind = 'number' | 'text';

/** what may be in the boxes: digits (number) or letters and digits (text, upper case unless keepCase); the rest is dropped */
export const cleanCode = (text: string, length: number, kind: OtpKind = 'number', keepCase = false): string => {
  const kept = kind === 'number' ? text.replace(/[^0-9]/g, '') : text.replace(/[^0-9A-Za-z]/g, '');
  return (kind === 'text' && !keepCase ? kept.toUpperCase() : kept).slice(0, length);
};

const sizes = { small: [36, 44, 18], medium: [44, 52, 22], large: [52, 60, 26] } as const;

export interface OtpProps {
  /** boxes (default 6) */
  length?: number;
  /** without it the boxes keep their own code */
  value?: MaybeSignal<string>;
  onChange?: (code: string) => void;
  /** every box is filled (also by a paste) */
  onComplete?: (code: string) => void;
  /** number: digits (the default); text: letters and digits */
  kind?: OtpKind;
  /** text: as typed, not in upper case */
  keepCase?: boolean;
  /** dots instead of the characters (a PIN) */
  secure?: MaybeSignal<boolean>;
  /** red boxes; a text is shown under them */
  error?: MaybeSignal<boolean | string | null | undefined>;
  /** the boxes shake when error comes */
  shake?: boolean;
  disabled?: MaybeSignal<boolean>;
  /** small, medium (default), large, or the width of a box */
  size?: 'small' | 'medium' | 'large' | number;
  /** between the boxes (default 8) */
  gap?: number;
  /** a long press on the boxes pastes what is on the clipboard (default true) */
  pasteOnLongPress?: boolean;
  autoFocus?: boolean;
  label?: Str;
  hint?: Str;
  /** the boxes in the middle */
  center?: boolean;
  style?: Style<ViewStyle>;
  /** the input; a box is `${testID}-box-${i}`, its character `${testID}-char-${i}` */
  testID?: string;
}

/**
 * A code in boxes: <OTP length={6} onComplete={(code) => verify(code)} error={wrong} shake />
 * Typing moves to the next box, deleting back; a pasted code ("123 456", "G-123456") fills all of them.
 */
export const OTP = (p: OtpProps) => {
  const length = Math.max(1, p.length ?? 6);
  const kind = p.kind ?? 'number';
  const [own, setOwn] = createSignal('');
  const code = () => cleanCode(p.value === undefined ? own() : val(p.value), length, kind, p.keepCase);
  const [focused, setFocused] = createSignal(false);
  const off = () => val(p.disabled ?? false);
  const failed = () => !!val(p.error);
  const errorText = () => {
    const e = val(p.error);
    return typeof e === 'string' ? e : '';
  };
  let input: Handle | undefined;

  const change = (raw: string) => {
    const before = untrack(code);
    const next = cleanCode(raw, length, kind, p.keepCase);
    if (next === before) return;
    if (p.value === undefined) setOwn(next);
    p.onChange?.(next);
    if (next.length === length) p.onComplete?.(next);
  };
  const focus = () => !off() && input?.focus();
  const paste = async () => {
    if (off()) return;
    const text = await clipboard.get().catch(() => '');
    if (text) change(text);
    focus();
  };

  // shakes each time an error comes
  const [shakes, setShakes] = createSignal(0);
  if (p.shake) {
    let was = untrack(failed);
    createEffect(() => {
      const now = failed();
      if (now && !was) untrack(() => setShakes(shakes() + 1));
      was = now;
    });
  }

  // the caret of the box that is typed into blinks
  const [blink, setBlink] = createSignal(true);
  createEffect(() => {
    if (!focused()) return;
    setBlink(true);
    const timer = setInterval(() => setBlink(!untrack(blink)), 530);
    onCleanup(() => clearInterval(timer));
  });

  const [w, h, font] = typeof p.size === 'number' ? [p.size, Math.round(p.size * 1.18), Math.round(p.size * 0.5)] : sizes[p.size ?? 'medium'];
  const at = () => Math.min(code().length, length - 1);
  const id = (part: string) => p.testID && `${p.testID}-${part}`;
  const box = (i: number) => {
    const char = () => code()[i] ?? '';
    const current = () => focused() && i === at();
    const border = () => theme().c[failed() ? 'error' : current() ? 'inputBorderFocus' : char() ? 'textTertiary' : 'inputBorder'];
    return (
      <View
        testID={id(`box-${i}`)} feedback={false}
        style={{
          width: w, height: h, flexShrink: 1, minWidth: 24, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
          borderWidth: () => (current() || failed() ? 2 : 1), borderColor: border, backgroundColor: () => (failed() ? theme().c.errorBg : theme().c.inputBg),
        }}
      >
        <Text testID={id(`char-${i}`)} style={{ fontSize: font, fontWeight: '600', color: () => theme().c[failed() ? 'error' : 'inputText'] }}>
          {() => (char() && val(p.secure ?? false) ? '•' : char())}
        </Text>
        {() => (current() && !char() ? <View pointerEvents='none' style={{ position: 'absolute', width: 2, height: font + 4, borderRadius: 1, backgroundColor: col('primary'), opacity: () => (blink() ? 1 : 0) }} /> : null)}
      </View>
    );
  };

  return (
    <Field label={p.label} error={errorText} hint={p.hint} style={[p.center ? { alignItems: 'center' } : {}, p.style ?? {}]} testID={p.testID}>
      <Shake trigger={shakes} style={{ alignSelf: p.center ? 'center' : 'flex-start', maxWidth: '100%', opacity: () => (off() ? 0.5 : 1) }}>
        {/* under the boxes, not seen: where views are windows (Windows) an input in front would show its own text */}
        <TextInput
          ref={(h) => (input = h)} testID={p.testID} bare value={code} onChangeText={change} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          editable={() => !off()} autoFocus={p.autoFocus} keyboardType={kind === 'number' ? 'number' : 'default'} returnKey='done' secureTextEntry={() => !!val(p.secure ?? false)}
          style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: 0, color: 'transparent', backgroundColor: 'transparent' }}
        />
        <View
          testID={id('boxes')} feedback={false} onPress={focus} onLongPress={p.pasteOnLongPress === false ? undefined : paste}
          style={{ flexDirection: 'row', gap: p.gap ?? 8 }}
        >
          {Array.from({ length }, (_, i) => box(i))}
        </View>
      </Shake>
    </Field>
  );
};
