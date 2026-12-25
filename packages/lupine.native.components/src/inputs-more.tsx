// More inputs: an on-screen number pad, a field with a mask, a select of a tree, a knob.
import { Canvas, gesture, haptics, MaybeSignal, Platform, Text, View } from 'lupine.native.core';
import { createSignal, untrack } from 'lupine.core';
import { clamp, snapTo } from './controls';
import { Tree } from './data';
import { tr } from './i18n';
import { SelectBox } from './inputs';
import { checkState, toggleChecked, TreeNode } from './nav-logic';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { Color, ErrorText, Icon, Str, TextField, val } from './ui';
import * as icons from 'lupine.core/icons';

// ---- number keyboard

export interface KeypadOptions {
  /** a decimal point key (a leading 0 is replaced by the next digit) */
  decimal?: boolean;
  /** digits after the point */
  decimals?: number;
  maxLength?: number;
  /** another key at the bottom left instead of the point ('X' of an ID) */
  extraKey?: string;
}

/** What a key does to a value: 'delete', a digit, '.', or the extra key. */
export const pressKey = (value: string, key: string, o: KeypadOptions = {}): string => {
  if (key === 'delete') return value.slice(0, -1);
  if (o.maxLength !== undefined && value.length >= o.maxLength) return value;
  if (key === '.') {
    if (!o.decimal || value.includes('.') || o.decimals === 0) return value;
    return (value || '0') + '.';
  }
  if (/^\d$/.test(key) && o.decimal) {
    if (value === '0') return key;
    const dot = value.indexOf('.');
    if (dot >= 0 && o.decimals !== undefined && value.length - dot - 1 >= o.decimals) return value;
  }
  return value + key;
};

/** The digits in the order of the keys (the last one is at the bottom); random: another order each time (a PIN). */
export const keypadDigits = (random = false, rnd = Math.random) => {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  if (random)
    for (let i = digits.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [digits[i], digits[j]] = [digits[j], digits[i]];
    }
  return digits;
};

/**
 * Keys for numbers. value and onChange: a value it changes (see pressKey); onKey: every key ('0'..'9', '.', 'delete').
 * onDone: a Done key on the right. random: the digits in another order (a PIN).
 */
export const NumberKeyboard = (p: KeypadOptions & {
  value?: MaybeSignal<string>; onChange?: (value: string) => void; onKey?: (key: string) => void; onDone?: () => void; doneText?: Str; random?: boolean; testID?: string;
}) => {
  const digits = keypadDigits(p.random);
  const press = (key: string) => {
    haptics('selection');
    p.onKey?.(key);
    if (p.onChange) p.onChange(pressKey(val(p.value ?? ''), key, p));
  };
  const left = p.extraKey ?? (p.decimal ? '.' : '');
  const shadow = () => (theme().mode === 'dark' ? 'none' : '0 1px 0 rgba(0,0,0,0.18)');
  const key = (k: string, content = <Text style={{ fontSize: 24, color: col('text') }}>{k}</Text>) =>
    k ? (
      <View testID={p.testID && `${p.testID}-${k === '.' ? 'dot' : k}`} onPress={() => press(k)} style={{ flex: 1, height: 50, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: () => theme().c[theme().mode === 'dark' ? 'textDisabled' : 'bgElevated'], boxShadow: shadow }}>
        {content}
      </View>
    ) : (
      <View style={{ flex: 1, height: 50 }} />
    );
  const rows = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 9)];
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', gap: 6, padding: 6, backgroundColor: () => theme().c[theme().mode === 'dark' ? 'bgElevated' : 'border'] }}>
      <View style={{ flex: 3, gap: 6 }}>
        {rows.map((r) => <View style={{ flexDirection: 'row', gap: 6 }}>{r.map((k) => key(k))}</View>)}
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {key(left)}
          {key(digits[9])}
          {key('delete', <Icon name={icons.backspace} size={24} color={col('text')} />)}
        </View>
      </View>
      {p.onDone && (
        <View testID={p.testID && `${p.testID}-done`} onPress={p.onDone} style={{ flex: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primary') }}>
          <Text style={{ fontSize: 17, fontWeight: '600', color: col('onPrimary') }}>{p.doneText ?? tr('ln.done', 'Done')}</Text>
        </View>
      )}
    </View>
  );
};

type KeypadSheet = KeypadOptions & { value?: string; title?: Str; random?: boolean; secure?: boolean; placeholder?: Str; testID?: string };

/** A NumberKeyboard in a sheet, with what is typed above it; secure: dots (a PIN). The value, or null: cancelled. */
export const openNumberKeyboard = (o: KeypadSheet = {}) => {
  const [value, setValue] = createSignal(o.value ?? '');
  return openSheet<string>({
    title: o.title,
    testID: o.testID,
    render: (close) => (
      <View style={{ gap: 12 }}>
        <View style={{ height: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }}>
          <Text testID={o.testID && `${o.testID}-value`} numberOfLines={1} style={{ fontSize: o.secure ? 30 : 32, fontWeight: '600', letterSpacing: o.secure ? 6 : 0, color: () => theme().c[value() ? 'text' : 'textTertiary'] }}>
            {() => (value() ? (o.secure ? '•'.repeat(value().length) : value()) : val(o.placeholder ?? '0'))}
          </Text>
        </View>
        <NumberKeyboard {...o} value={value} onChange={setValue} onDone={() => close(value())} testID={o.testID && `${o.testID}-keys`} />
      </View>
    ),
  });
};

/** A field that opens a NumberKeyboard in a sheet; secure: its value as dots. */
export const KeypadField = (p: KeypadOptions & {
  value: MaybeSignal<string>; onChange: (value: string) => void; label?: Str; error?: ErrorText; hint?: Str; placeholder?: Str; title?: Str; random?: boolean; secure?: boolean; disabled?: MaybeSignal<boolean>; testID?: string;
}) => {
  const open = async () => {
    const v = await openNumberKeyboard({ ...p, value: val(p.value), title: p.title ?? p.label, testID: p.testID && `${p.testID}-sheet` });
    if (v !== null) p.onChange(v);
  };
  const text = () => (p.secure ? '•'.repeat(val(p.value).length) : val(p.value));
  return <SelectBox label={p.label} error={p.error} hint={p.hint} placeholder={p.placeholder} disabled={p.disabled} icon={icons.keyboard} text={text} onPress={open} testID={p.testID} />;
};

// ---- mask

/** what a character of a mask stands for: 9 a digit, a a letter, * a digit or a letter; the rest are themselves */
const slot = (m: string) => (m === '9' ? /\d/ : m === 'a' ? /[A-Za-z]/ : m === '*' ? /[A-Za-z0-9]/ : null);

/** What was typed into a mask, without what the mask adds: unmask('(999) 999-9999', '(555) 12') is '55512'. */
export const unmask = (mask: string, text: string) => {
  let raw = '';
  let i = 0;
  for (const c of text) {
    if (i >= mask.length) break;
    // a character of the mask itself where it belongs
    if (!slot(mask[i]) && c === mask[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < mask.length && !slot(mask[j])) j++;
    if (j < mask.length && slot(mask[j])!.test(c)) {
      raw += c;
      i = j + 1;
    }
  }
  return raw;
};

/** The raw characters in a mask, up to the last one typed: applyMask('(999) 999-9999', '5551') is '(555) 1'. */
export const applyMask = (mask: string, raw: string) => {
  let out = '';
  let j = 0;
  for (let i = 0; i < mask.length && j < raw.length; i++) {
    const s = slot(mask[i]);
    if (!s) out += mask[i];
    else {
      while (j < raw.length && !s.test(raw[j])) j++;
      if (j >= raw.length) break;
      out += raw[j++];
    }
  }
  return out;
};

type FieldProps = Parameters<typeof TextField>[0];

/**
 * A text field that formats what is typed: 9 a digit, a a letter, * either; the rest is added ('(999) 999-9999',
 * '9999 9999 9999 9999', '99/99/9999'). HarmonyOS: a keyboard for numbers lets nothing else through, also not what the
 * mask adds: the one for phone numbers or the usual one then. value: the raw characters; onChange gets them and the formatted text.
 */
export const MaskInput = (p: Omit<FieldProps, 'value' | 'onChangeText' | 'maxLength'> & { mask: string; value: MaybeSignal<string>; onChange: (raw: string, text: string) => void }) => {
  const { mask, value, onChange, ...field } = p;
  // read again after every change, also when the raw value stays (a character that doesn't fit is taken away)
  const [tick, setTick] = createSignal(0, { equals: false });
  const text = () => (tick(), applyMask(mask, val(value)));
  return (
    <TextField
      keyboardType={!/^[^a*]*$/.test(mask) ? 'default' : Platform.OS !== 'harmony' || /^9*$/.test(mask) ? 'number' : /^[9 +*#()-]*$/.test(mask) ? ('phone' as 'number') : 'default'} placeholder={mask.replace(/[9a*]/g, '_')} {...field}
      value={text}
      onChangeText={(typed) => {
        const raw = unmask(mask, typed);
        if (raw !== untrack(() => val(value))) onChange(raw, applyMask(mask, raw));
        setTick(0);
      }}
    />
  );
};

// ---- tree select

/** the labels of what is checked: a node with all its leaves checked by its own label */
export const checkedLabels = (items: readonly TreeNode[], checked: ReadonlySet<string>): { key: string; label: string }[] =>
  items.flatMap((n) => {
    const state = checkState(n, checked);
    return state === 'on' ? [{ key: n.key, label: n.label }] : state === 'part' ? checkedLabels(n.items!, checked) : [];
  });

/** the nodes from the top to the one with the key, or null */
export const treePath = (items: readonly TreeNode[], key: string): TreeNode[] | null => {
  for (const n of items) {
    if (n.key === key) return [n];
    const below = n.items && treePath(n.items, key);
    if (below) return [n, ...below];
  }
  return null;
};

type TreeSelectProps = {
  items: TreeNode[]; label?: Str; error?: ErrorText; hint?: Str; placeholder?: Str; title?: Str; disabled?: MaybeSignal<boolean>;
  /** multiple: the chosen ones as tags (a node whose leaves are all chosen as one) */
  tags?: boolean; testID?: string;
} & (
  | { multiple?: false; value: MaybeSignal<string | null>; onChange: (key: string, node: TreeNode) => void; leafOnly?: boolean }
  | { multiple: true; value: MaybeSignal<readonly string[]>; onChange: (keys: string[]) => void }
);

/**
 * A select of nodes of a tree, in a sheet. One node (leafOnly: only one without children), or several with check
 * boxes: value holds the keys of the checked leaves (checking a node checks its children).
 */
export const TreeSelect = (p: TreeSelectProps) => {
  const id = p.testID && `${p.testID}-tree`;
  const open = async () => {
    if (p.multiple) {
      const [checked, setChecked] = createSignal<ReadonlySet<string>>(new Set(val(p.value)));
      const opened = p.items.filter((n) => n.items?.length && checkState(n, checked()) !== 'off').map((n) => n.key);
      const result = await openSheet<ReadonlySet<string>>({
        title: p.title ?? p.label, testID: p.testID && `${p.testID}-sheet`, scroll: true, done: checked,
        render: () => <View style={{ paddingHorizontal: 12 }}><Tree items={p.items} open={opened} checked={checked} onCheck={setChecked} testID={id} /></View>,
      });
      if (result) p.onChange([...result]);
      return;
    }
    const chosen = val(p.value);
    const path = chosen ? treePath(p.items, chosen) : null;
    const node = await openSheet<TreeNode>({
      title: p.title ?? p.label, testID: p.testID && `${p.testID}-sheet`, scroll: true,
      render: (close) => (
        <View style={{ paddingHorizontal: 12 }}>
          <Tree
            items={p.items} open={path?.slice(0, -1).map((n) => n.key)} selected={() => chosen} testID={id}
            onSelect={(n) => (!p.leafOnly || !n.items?.length) && close(n)}
          />
        </View>
      ),
    });
    if (node) p.onChange(node.key, node);
  };
  const labels = () => (p.multiple ? checkedLabels(p.items, new Set(val(p.value))) : []);
  const text = () => (p.multiple ? labels().map((l) => l.label).join(', ') : treePath(p.items, val(p.value) ?? '')?.slice(-1)[0]?.label ?? '');
  const tags =
    p.multiple && p.tags
      ? () => {
          const change = p.onChange;
          return labels().map((l) => ({
            key: l.key,
            label: l.label,
            onRemove: () => change([...toggleChecked(treePath(p.items, l.key)!.slice(-1)[0], new Set(val(p.value)))]),
          }));
        }
      : undefined;
  return <SelectBox label={p.label} error={p.error} hint={p.hint} placeholder={p.placeholder} disabled={p.disabled} text={text} tags={tags} onPress={open} testID={p.testID} />;
};

// ---- knob

/** The angle of a value on a knob in degrees: 0 is at the top, min at -135, max at 135. */
export const knobAngle = (value: number, min: number, max: number) => -135 + 270 * clamp((value - min) / (max - min || 1), 0, 1);
/** The value at a point of a knob of this size (the gap at the bottom goes to the nearer end). */
export const knobValueAt = (x: number, y: number, size: number, min: number, max: number, step = 0) => {
  const angle = (Math.atan2(x - size / 2, size / 2 - y) * 180) / Math.PI; // -180..180, 0 at the top
  return snapTo(min + ((clamp(angle, -135, 135) + 135) / 270) * (max - min), min, max, step);
};

/**
 * A rotary control. drag (the default): up or right makes it more (travel: pixels for all of it); turn: the value is
 * where the finger is around it. An arc shows the value, the text is in the middle.
 */
export const Knob = (p: {
  value: MaybeSignal<number>; onChange: (value: number) => void; min?: number; max?: number; step?: number; size?: number; mode?: 'drag' | 'turn'; travel?: number;
  format?: (value: number) => string; label?: Str; color?: Color; disabled?: MaybeSignal<boolean>; onEnd?: () => void; testID?: string;
}) => {
  const { min = 0, max = 100, step = 1, size = 96, travel = 200 } = p;
  const line = Math.max(4, Math.round(size / 14));
  const set = (v: number) => v !== val(p.value) && p.onChange(v);
  let from = 0;
  const touch = gesture({
    slop: 2,
    onStart: (f) => {
      from = val(p.value);
      if (p.mode === 'turn') set(knobValueAt(f.x, f.y, size, min, max, step));
    },
    onPan: (f) => set(p.mode === 'turn' ? knobValueAt(f.x, f.y, size, min, max, step) : snapTo(from + ((f.dx - f.dy) / travel) * (max - min), min, max, step)),
    onEnd: () => p.onEnd?.(),
  });
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
  return (
    <View testID={p.testID} grabTouches onTouch={(e) => !val(p.disabled) && touch(e)} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', opacity: () => (val(p.disabled) ? 0.5 : 1) }}>
      <Canvas
        style={{ position: 'absolute', top: 0, left: 0, width: size, height: size }}
        draw={(ctx) => {
          const c = size / 2;
          const r = c - line / 2 - 1;
          ctx.lineCap = 'round';
          ctx.lineWidth = line;
          ctx.strokeStyle = theme().c.separator;
          ctx.beginPath();
          ctx.arc(c, c, r, rad(-135), rad(135));
          ctx.stroke();
          const angle = knobAngle(val(p.value), min, max);
          const color = val(p.color ?? theme().c.primary);
          if (angle > -135) {
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.arc(c, c, r, rad(-135), rad(angle));
            ctx.stroke();
          }
          // the knob itself, with a mark where it points
          const inner = r - line * 1.6;
          ctx.fillStyle = theme().c.bgElevated;
          ctx.beginPath();
          ctx.arc(c, c, inner, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = theme().c.border;
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(c + Math.cos(rad(angle)) * (inner - line * 1.2), c + Math.sin(rad(angle)) * (inner - line * 1.2), Math.max(2.5, line / 2), 0, Math.PI * 2);
          ctx.fill();
        }}
      />
      <Text testID={p.testID && `${p.testID}-value`} numberOfLines={1} style={{ fontSize: Math.round(size * 0.2), fontWeight: '600', color: col('text') }}>{() => (p.format || String)(val(p.value))}</Text>
      {p.label && <Text numberOfLines={1} style={{ fontSize: Math.max(10, Math.round(size * 0.11)), color: col('textSecondary') }}>{p.label}</Text>}
    </View>
  );
};
