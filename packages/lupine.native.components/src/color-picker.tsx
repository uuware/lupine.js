import { MaybeSignal, Style, Text, TextInput, View, ViewStyle } from 'lupine.native.core';
import { Accessor, createEffect, createSignal, untrack } from 'lupine.core';
import { contrastText, hexToRgb, rgbToHex } from './color';
import { clamp, trackGesture, trackThumb } from './controls';
import { tr } from './i18n';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { ErrorText, Field, Icon, InputBox, Str, val } from './ui';
import * as icons from 'lupine.core/icons';

export const swatches = [
  '#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff',
  '#e53935', '#d81b60', '#8e24aa', '#5e35b1', '#3949ab', '#1e88e5',
  '#039be5', '#00acc1', '#00897b', '#43a047', '#7cb342', '#c0ca33',
  '#fdd835', '#ffb300', '#fb8c00', '#f4511e', '#6d4c41', '#546e7a',
];

/** h 0..360, the others 0..1 */
export interface HSLA {
  h: number;
  s: number;
  l: number;
  a: number;
}
export const hexToHsl = (hex: string): HSLA => {
  const { r, g, b, a } = hexToRgb(hex);
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l, a };
  const h = max === r / 255 ? ((g - b) / 255 / d + 6) % 6 : max === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4;
  return { h: h * 60, s: d / (1 - Math.abs(2 * l - 1)), l, a };
};
export const hslToHex = ({ h, s, l, a }: HSLA) => {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return rgbToHex({ r: f(0), g: f(8), b: f(4), a });
};

export const ColorGrid = (p: { value: MaybeSignal<string>; onChange: (color: string) => void; colors?: string[]; size?: number; style?: Style<ViewStyle>; testID?: string }) => {
  const size = p.size ?? 38;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, ...p.style }}>
      {(p.colors ?? swatches).map((c) => {
        const on = () => val(p.value).toLowerCase() === c.toLowerCase();
        return (
          <View
            testID={p.testID && `${p.testID}-${c.slice(1)}`} onPress={() => p.onChange(c)}
            style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c, borderWidth: () => (on() ? 3 : 1), borderColor: () => theme().c[on() ? 'primary' : 'border'] }}
          >
            {() => (on() ? <Icon name={icons.check} size={size / 2} color={contrastText(c)} /> : null)}
          </View>
        );
      })}
    </View>
  );
};

const ColorTrack = (p: { label: Str; at: Accessor<number>; gradient: Accessor<string>; color: Accessor<string>; onChange: (at: number) => void; testID?: string }) => {
  const [width, setWidth] = createSignal(0);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text numberOfLines={1} style={{ width: 80, fontSize: 13, color: col('textSecondary') }}>{p.label}</Text>
      <View testID={p.testID} grabTouches='x' onLayout={(l) => setWidth(l.width)} onTouch={trackGesture({ width, onMove: p.onChange })} style={{ flex: 1, height: 40, justifyContent: 'center' }}>
        <View pointerEvents='none' style={{ height: 18, borderRadius: 9, backgroundImage: p.gradient, borderWidth: 1, borderColor: col('border') }} />
        {trackThumb({ at: p.at, width, color: p.color })}
      </View>
    </View>
  );
};

/** Colors to choose from, and one of your own. */
export const ColorPicker = (p: { value: MaybeSignal<string>; onChange: (color: string) => void; colors?: string[]; alpha?: boolean; testID?: string }) => {
  const [c, setC] = createSignal(hexToHsl(untrack(() => val(p.value))));
  const hex = () => hslToHex(c());
  createEffect(() => {
    // grey has no hue and black no saturation: what the sliders say is kept as long as the color is the same
    const value = val(p.value);
    if (value.toLowerCase() !== untrack(hex)) setC(hexToHsl(value));
  });
  const change = (part: Partial<HSLA>) => {
    setC({ ...c(), ...part });
    p.onChange(hex());
  };
  const id = (name: string) => p.testID && `${p.testID}-${name}`;
  const at = (part: Partial<HSLA>) => hslToHex({ ...c(), a: 1, ...part });
  const line = (...colors: string[]) => `linear-gradient(90deg, ${colors.join(', ')})`;
  return (
    <View style={{ gap: 12 }}>
      <ColorGrid value={p.value} onChange={p.onChange} colors={p.colors} testID={p.testID} />
      <View>
        <ColorTrack label={tr('ln.hue', 'Hue')} at={() => c().h / 360} color={() => at({ s: 1, l: 0.5 })} gradient={() => line('#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ff0000')} onChange={(v) => change({ h: v * 359.99 })} testID={id('hue')} />
        <ColorTrack label={tr('ln.saturation', 'Saturation')} at={() => c().s} color={() => at({})} gradient={() => line(at({ s: 0 }), at({ s: 1 }))} onChange={(s) => change({ s })} testID={id('saturation')} />
        <ColorTrack label={tr('ln.lightness', 'Lightness')} at={() => c().l} color={() => at({})} gradient={() => line('#000000', at({ l: 0.5 }), '#ffffff')} onChange={(l) => change({ l })} testID={id('lightness')} />
        {p.alpha && <ColorTrack label={tr('ln.opacity', 'Opacity')} at={() => c().a} color={hex} gradient={() => line(hslToHex({ ...c(), a: 0 }), at({}))} onChange={(a) => change({ a: clamp(a, 0, 1) })} testID={id('alpha')} />}
      </View>
      <InputBox style={{ alignSelf: 'flex-start' }}>
        <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: col('border'), backgroundColor: hex }} />
        <TextInput
          testID={id('hex')} bare maxLength={9} value={hex} onSubmit={(v) => /^#?([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(v) && p.onChange(rgbToHex(hexToRgb(v)))}
          style={{ width: 110, fontSize: 15, fontFamily: 'monospace', color: col('inputText'), backgroundColor: col('inputBg') }}
        />
      </InputBox>
    </View>
  );
};

/** Asks for a color; null: cancelled. */
export const pickColor = (p: { value?: string; title?: Str; colors?: string[]; alpha?: boolean; testID?: string } = {}) => {
  const [value, setValue] = createSignal(p.value || swatches[11]);
  return openSheet<string>({
    title: p.title,
    testID: p.testID && `${p.testID}-sheet`,
    done: value,
    render: () => <View style={{ paddingHorizontal: 18 }}><ColorPicker {...p} value={value} onChange={setValue} /></View>,
  });
};

export const ColorField = (p: { label?: Str; error?: ErrorText; hint?: Str; value: MaybeSignal<string>; onChange: (color: string) => void; colors?: string[]; alpha?: boolean; testID?: string }) => {
  const open = async () => {
    const c = await pickColor({ ...p, value: val(p.value), title: p.label });
    if (c) p.onChange(c);
  };
  return (
    <Field label={p.label} error={p.error} hint={p.hint} testID={p.testID}>
      <InputBox onPress={open} testID={p.testID}>
        <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: col('border'), backgroundColor: p.value }} />
        <Text style={{ flex: 1, fontSize: 16, color: col('inputText') }}>{p.value}</Text>
        <Icon name={icons.palette} size={18} color={col('textTertiary')} />
      </InputBox>
    </Field>
  );
};
