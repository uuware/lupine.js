// Gradients: editGradient (a sheet to make or change a linear gradient: its colours and where they are, its angle, a
// name) and pickGradient (a sheet with a list of them to choose one, and to add, change or delete them). With
// parseGradient and gradientCss between a CSS linear-gradient and its parts.
import { gesture, Text, View } from 'lupine.native.core';
import { createSignal, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { ColorPicker } from './color-picker';
import { clamp, MarkSlider } from './controls';
import { t, tr } from './i18n';
import { SearchInput } from './inputs';
import { MessageBox, Toast } from './overlay';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { Button, IconButton, Str, TextField } from './ui';

/** a colour of a gradient and where it is, 0..100 % along it */
export interface GradientStop {
  color: string;
  at: number;
}
/** a linear gradient: its angle (deg, 90 = left to right) and its colours, maybe with a name */
export interface GradientValue {
  name?: string;
  angle: number;
  stops: GradientStop[];
}
/** a gradient of a list (pickGradient): `css` is its linear-gradient(…) */
export interface GradientItem {
  id: string | number;
  name: string;
  css: string;
}
/** a colour that isn't a colour yet: one of a theme, var(--…), that `resolve` turns into the colour of light or dark */
export interface GradientPreset {
  label: Str;
  value: string;
}
/** what a colour of the gradient is in the light or the dark theme (var(--…) of the app's theme, ...). Default: itself */
export type GradientResolve = (color: string, mode: 'light' | 'dark') => string;

const sides: { [side: string]: number } = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270, 'to top right': 45, 'to bottom right': 135, 'to bottom left': 225, 'to top left': 315 };

/** The parts of a CSS linear-gradient (a colour alone is two stops of it); null if it is neither. */
export const parseGradient = (css?: string): GradientValue | null => {
  const s = (css || '').trim().replace(/;$/, '');
  if (!s) return null;
  const m = s.match(/^linear-gradient\((.*)\)$/i);
  if (!m) return /^(#|rgb|hsl|var\(|[a-z]+$)/i.test(s) ? { angle: 90, stops: [{ color: s, at: 0 }, { color: s, at: 100 }] } : null;
  const parts = m[1].split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
  let angle = 180;
  if (/deg$/.test(parts[0])) angle = parseFloat(parts.shift()!);
  else if (/^to /.test(parts[0])) angle = sides[parts.shift()!.replace(/\s+/g, ' ')] ?? 180;
  const found = parts.map((p) => {
    const at = p.match(/\s(-?[\d.]+)%$/);
    return { color: at ? p.slice(0, at.index).trim() : p, at: at ? parseFloat(at[1]) : NaN };
  });
  if (!found.length) return null;
  // a colour without a place: evenly between its neighbours, as in CSS
  return { angle, stops: found.map((x, i) => ({ color: x.color, at: Number.isNaN(x.at) ? (found.length > 1 ? (i * 100) / (found.length - 1) : 0) : x.at })) };
};

/** The CSS linear-gradient of a gradient (its stops in order). */
export const gradientCss = (g: GradientValue, resolve?: (color: string) => string) =>
  `linear-gradient(${Math.round(g.angle)}deg, ${[...g.stops].sort((a, b) => a.at - b.at).map((s) => `${resolve ? resolve(s.color) : s.color} ${Math.round(s.at)}%`).join(', ')})`;

const mode = () => (theme().mode === 'dark' ? 'dark' : 'light');
const THUMB = 26;
const isHex = (c: string) => /^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(c);

interface EditorProps {
  value: GradientValue;
  onChange: (value: GradientValue) => void;
  /** a field for its name */
  named?: boolean;
  presets?: GradientPreset[];
  resolve?: GradientResolve;
  /** how many colours it may have, default 8 */
  maxStops?: number;
  testID?: string;
}

/** The editor of editGradient: its name, how it looks in light and dark, its colours on a bar (drag one, tap one to change
 *  it), the colour of the chosen one, its angle. */
export const GradientEditor = (p: EditorProps) => {
  type Stop = { key: number; color: () => string; setColor: (c: string) => void; at: () => number; setAt: (n: number) => void };
  let keys = 0;
  const make = (s: GradientStop): Stop => {
    const [color, setColor] = createSignal(s.color);
    const [at, setAt] = createSignal(clamp(s.at, 0, 100));
    return { key: keys++, color, setColor, at, setAt };
  };
  const start = untrack(() => p.value);
  const [name, setName] = createSignal(start.name ?? '');
  const [angle, setAngle] = createSignal(Math.round(start.angle));
  const [stops, setStops] = createSignal<Stop[]>((start.stops.length > 1 ? start.stops : [{ color: '#ff5f8f', at: 0 }, { color: '#ffb03a', at: 50 }, { color: '#3fa9ff', at: 100 }]).map(make));
  const [chosen, setChosen] = createSignal<Stop>(stops()[0]);
  const value = (): GradientValue => ({ ...(p.named ? { name: name().trim() } : null), angle: angle(), stops: stops().map((s) => ({ color: s.color(), at: s.at() })) });
  const changed = () => p.onChange(value());
  const resolve = (m: 'light' | 'dark') => (c: string) => (p.resolve ? p.resolve(c, m) : c);
  const css = (m: 'light' | 'dark') => gradientCss(value(), resolve(m));
  const id = (part: string) => p.testID && `${p.testID}-${part}`;
  const sorted = () => [...stops()].sort((a, b) => a.at() - b.at());
  const isEnd = (s: Stop) => s === sorted()[0] || s === sorted()[sorted().length - 1];

  const add = () => {
    if (stops().length >= (p.maxStops ?? 8)) return Toast.warning(t('ln.maxStops', 'At most {n} colors', { n: p.maxStops ?? 8 }));
    // in the widest gap, in the colour of its left side
    const s = sorted();
    let best = 0;
    for (let i = 1; i < s.length - 1; i++) if (s[i + 1].at() - s[i].at() > s[best + 1].at() - s[best].at()) best = i;
    const stop = make({ color: s[best].color(), at: Math.round((s[best].at() + s[best + 1].at()) / 2) });
    setStops([...stops(), stop]);
    setChosen(stop);
    changed();
  };
  const remove = () => {
    const s = chosen();
    if (isEnd(s)) return Toast.warning(t('ln.endStopsStay', 'The first and the last color stay'));
    setStops(stops().filter((x) => x !== s));
    setChosen(sorted()[0]);
    changed();
  };

  // the bar: a finger on a colour moves it (not the first and the last), a tap chooses the nearest
  const [width, setWidth] = createSignal(0);
  const atOf = (x: number) => clamp(Math.round(((x - THUMB / 2) / Math.max(1, width() - THUMB)) * 100), 0, 100);
  const nearest = (x: number) => {
    const at = atOf(x);
    return stops().reduce((a, b) => (Math.abs(b.at() - at) < Math.abs(a.at() - at) ? b : a));
  };
  let moving: Stop | null = null;
  const touch = gesture({
    axis: 'x',
    onStart: (f) => {
      moving = nearest(f.x);
      setChosen(moving);
    },
    onPan: (f) => {
      if (!moving || isEnd(moving)) return;
      moving.setAt(clamp(atOf(f.x), 1, 99));
      changed();
    },
    onTap: (f) => setChosen(nearest(f.x)),
    onEnd: () => (moving = null),
  });

  const sample = (m: 'light' | 'dark') => (
    <View style={{ flex: 1, gap: 4 }}>
      <View testID={id(`sample-${m}`)} style={{ height: 64, borderRadius: 10, borderWidth: 1, borderColor: col('border'), backgroundColor: m === 'dark' ? '#000000' : '#ffffff', overflow: 'hidden' }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundImage: () => css(m) }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: m === 'dark' ? '#ffffff' : '#1c1c1e' }}>{tr('ln.sample', 'Sample')}</Text>
        </View>
      </View>
      <Text style={{ fontSize: 12, textAlign: 'center', color: col('textSecondary') }}>{m === 'dark' ? tr('ln.themeDark', 'Dark') : tr('ln.themeLight', 'Light')}</Text>
    </View>
  );
  const label = (text: Str) => <Text style={{ fontSize: 13, fontWeight: '600', color: col('textSecondary') }}>{text}</Text>;

  return (
    <View testID={p.testID} style={{ gap: 14 }}>
      {p.named && <TextField testID={id('name')} label={tr('ln.name', 'Name')} value={name} onChangeText={(v) => (setName(v), changed())} />}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {sample('light')}
        {sample('dark')}
      </View>

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {label(tr('ln.colors', 'Colors'))}
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <IconButton testID={id('add')} name={icons.plus} size={18} onPress={add} />
            <IconButton testID={id('remove')} name={icons.trash} size={18} color={col('error')} onPress={remove} />
          </View>
        </View>
        <View testID={id('bar')} grabTouches='x' onLayout={(l) => setWidth(l.width)} onTouch={touch} style={{ height: 40, justifyContent: 'center' }}>
          <View pointerEvents='none' style={{ height: 18, borderRadius: 9, borderWidth: 1, borderColor: col('border'), backgroundImage: () => gradientCss({ angle: 90, stops: value().stops }, resolve(mode())) }} />
          {() =>
            stops().map((s) => (
              <View
                pointerEvents='none'
                style={{
                  position: 'absolute', top: 7, left: 0, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 1px 5px rgba(0,0,0,0.35)', borderWidth: () => (chosen() === s ? 2 : 0), borderColor: col('primary'),
                  translateX: () => (s.at() / 100) * Math.max(0, width() - THUMB),
                }}
              >
                <View style={{ width: THUMB - 10, height: THUMB - 10, borderRadius: THUMB, backgroundColor: () => resolve(mode())(s.color()) }} />
              </View>
            ))
          }
        </View>
        <Text testID={id('at')} style={{ fontSize: 12, color: col('textTertiary') }}>{() => `${chosen().at()}%`}</Text>
      </View>

      {p.presets?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {p.presets.map((preset, i) => (
            <Button
              testID={id(`preset-${i}`)} size='small' title={preset.label} selected={() => chosen().color() === preset.value}
              onPress={() => (chosen().setColor(preset.value), changed())}
            />
          ))}
        </View>
      ) : null}
      {() => {
        // a new picker for the chosen colour (a colour of a theme shows as what it is now)
        const s = chosen();
        return untrack(() => (
          <ColorPicker
            testID={id('color')} value={() => (isHex(s.color()) ? s.color() : resolve(mode())(s.color()))}
            onChange={(c) => (s.setColor(c), changed())}
          />
        ));
      }}

      <View style={{ gap: 2 }}>
        {label(() => `${t('ln.angle', 'Angle')} ${angle()}°`)}
        <MarkSlider testID={id('angle')} value={angle} min={0} max={359} step={1} marks={[0, 90, 180, 270]} onChange={(v) => (setAngle(Math.round(v)), changed())} />
      </View>
    </View>
  );
};

/** Asks for a gradient: a sheet with GradientEditor; null: cancelled. `named`: with its name (a name it was given
 *  makes it named too) */
export const editGradient = (p: { value?: GradientValue; title?: Str; named?: boolean; presets?: GradientPreset[]; resolve?: GradientResolve; maxStops?: number; testID?: string } = {}) => {
  const first: GradientValue = p.value ?? { angle: 90, stops: [] };
  const [value, setValue] = createSignal(first);
  return openSheet<GradientValue>({
    title: p.title ?? tr('ln.editGradient', 'Edit gradient'),
    testID: p.testID && `${p.testID}-sheet`,
    scroll: true,
    done: value,
    render: () => (
      <View style={{ paddingHorizontal: 18 }}>
        <GradientEditor value={first} onChange={setValue} named={p.named ?? first.name !== undefined} presets={p.presets} resolve={p.resolve} maxStops={p.maxStops} testID={p.testID} />
      </View>
    ),
  });
};

export interface PickGradientOptions {
  /** the gradients that match a search ('' = all) */
  load: (search: string) => Promise<GradientItem[]>;
  /** with it, gradients can be added and changed: save one (no id: a new one) and answer what was saved, or null if it
   *  wasn't (say why yourself) */
  onSave?: (item: Omit<GradientItem, 'id'> & { id?: GradientItem['id']; value: GradientValue }) => Promise<GradientItem | null>;
  /** with it, gradients can be deleted (after a question): true when it was */
  onRemove?: (item: GradientItem) => Promise<boolean>;
  title?: Str;
  /** the one chosen now: marked */
  selected?: GradientItem['id'];
  presets?: GradientPreset[];
  resolve?: GradientResolve;
  maxStops?: number;
  testID?: string;
}

/** Asks for one of a list of gradients (null: cancelled); with onSave and onRemove they can be added, changed and
 *  deleted there too. */
export const pickGradient = (p: PickGradientOptions) => {
  const [items, setItems] = createSignal<GradientItem[]>([]);
  const [search, setSearch] = createSignal('');
  const reload = async () => setItems(await p.load(search().trim()));
  const id = (part: string) => p.testID && `${p.testID}-${part}`;
  const resolveNow = (c: string) => (p.resolve ? p.resolve(c, mode()) : c);
  const swatch = (css: string) => {
    const g = parseGradient(css);
    return g ? gradientCss(g, resolveNow) : css;
  };

  // edit until it has a name and is saved (or is cancelled)
  const edit = async (item?: GradientItem) => {
    let value: GradientValue = { name: item?.name ?? '', ...(parseGradient(item?.css) ?? { angle: 90, stops: [] }) };
    for (;;) {
      const got = await editGradient({ value, named: true, title: item ? tr('ln.editGradient', 'Edit gradient') : tr('ln.newGradient', 'New gradient'), presets: p.presets, resolve: p.resolve, maxStops: p.maxStops, testID: id('edit') });
      if (!got) return;
      value = got;
      if (!got.name) {
        Toast.warning(t('ln.nameNeeded', 'Give it a name'));
        continue;
      }
      const saved = await p.onSave!({ id: item?.id, name: got.name, css: gradientCss(got), value: got });
      if (saved) return reload();
    }
  };
  const remove = (item: GradientItem) =>
    MessageBox.confirm({
      message: t('ln.deleteGradient', 'Delete “{name}”?', { name: item.name }),
      okText: t('ln.delete', 'Delete'),
      destructive: true,
      onOk: async () => (await p.onRemove!(item)) && reload(),
    });

  void reload();
  return openSheet<GradientItem>({
    title: p.title ?? tr('ln.chooseGradient', 'Choose a gradient'),
    testID: p.testID && `${p.testID}-sheet`,
    scroll: true,
    render: (close) => (
      <View style={{ paddingHorizontal: 18, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <SearchInput testID={id('search')} value={search} placeholder={tr('ln.search', 'Search')} onChangeText={(v) => (setSearch(v), void reload())} />
          </View>
          {p.onSave && <Button testID={id('new')} size='small' icon={icons.plus} title={tr('ln.new', 'New')} onPress={() => void edit()} />}
        </View>
        {() =>
          items().length ? (
            items().map((item) => (
              <View
                testID={id(`item-${item.id}`)} onPress={() => close(item)}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 10,
                  backgroundColor: item.id === p.selected ? col('selected') : 'transparent',
                }}
              >
                <View style={{ width: 96, height: 40, borderRadius: 8, borderWidth: 1, borderColor: col('border'), backgroundImage: swatch(item.css) }} />
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, color: col('text') }}>{item.name}</Text>
                {p.onSave && <IconButton testID={id(`edit-${item.id}`)} name={icons.pencil} size={18} onPress={() => void edit(item)} />}
                {p.onRemove && <IconButton testID={id(`remove-${item.id}`)} name={icons.trash} size={18} color={col('error')} onPress={() => void remove(item)} />}
              </View>
            ))
          ) : (
            <Text style={{ paddingVertical: 24, textAlign: 'center', color: col('textTertiary') }}>{tr('ln.empty', 'Nothing here')}</Text>
          )
        }
      </View>
    ),
  });
};
