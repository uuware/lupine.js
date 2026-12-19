import { createSignal, Text, View } from 'lupine.native.core';
import {
  Button,
  Chips,
  col,
  DecoLine,
  editGradient,
  GradientEditor,
  gradientCss,
  GradientItem,
  GradientValue,
  neonColors,
  parseGradient,
  pickGradient,
  Toast,
} from '../../index';
import type { Example } from '../types';
import * as icons from 'lupine.core/icons';

// The panel at the top of the page chooses the colours, the height and whether the lines run, for all the examples.
const sets: { [name: string]: string[] | undefined } = {
  default: undefined,
  neon: neonColors.spectrum,
  cool: neonColors.cool,
  warm: neonColors.warm,
  six: ['#ff2e63', '#ff9a00', '#ffe600', '#2ecc71', '#2979ff', '#b14cff'],
  one: ['#1677ff'],
};
const [setName, setSetName] = createSignal('default');
const [custom, setCustom] = createSignal<string[] | undefined>(undefined);
const [height, setHeight] = createSignal(4);
const [running, setRunning] = createSignal(true);
/** the colours chosen at the top */
const colors = () => (setName() === 'custom' ? custom() : sets[setName()]);

// gradients kept while the page is open: pickGradient's list, with adding, changing and deleting
let nextId = 4;
const saved: GradientItem[] = [
  { id: 1, name: 'Sunset', css: 'linear-gradient(90deg, #ff5f6d 0%, #ffc371 100%)' },
  { id: 2, name: 'Ocean', css: 'linear-gradient(90deg, #00c6ff 0%, #0072ff 50%, #7048e8 100%)' },
  { id: 3, name: 'Candy', css: 'linear-gradient(90deg, #ff2e63 0%, #ffb03a 33%, #2ecc71 66%, #3fa9ff 100%)' },
];
const gradients = {
  load: async (search: string) => saved.filter((g) => g.name.toLowerCase().includes(search.toLowerCase())),
  onSave: async (g: { id?: GradientItem['id']; name: string; css: string }) => {
    const old = saved.find((x) => x.id === g.id);
    if (old) Object.assign(old, g);
    else saved.push({ ...g, id: nextId++ });
    return old ?? saved[saved.length - 1];
  },
  onRemove: async (g: GradientItem) => (saved.splice(saved.indexOf(g), 1), true),
};

/** Custom…: a gradient of the list, its colours for the lines */
const chooseCustom = async () => {
  const g = await pickGradient({ ...gradients, title: 'Colors of the lines', testID: 'lines-pick' });
  if (!g) return;
  setCustom(parseGradient(g.css)?.stops.map((s) => s.color));
  setSetName('custom');
};

export const LinesPanel = () => (
  <View testID='lines-panel' style={{ gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: col('border'), backgroundColor: col('bgElevated') }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <Chips
        testID='lines-colors' value={setName} onChange={setSetName}
        options={['default', 'neon', 'cool', 'warm', 'six', 'one'].map((value) => ({ value, label: value }))}
      />
      <Button testID='lines-custom' size='small' kind='outline' icon={icons.palette} title='Custom…' selected={() => setName() === 'custom'} onPress={() => void chooseCustom()} />
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <Text style={{ fontSize: 13, color: col('textSecondary') }}>height</Text>
      <Chips testID='lines-height' value={height} onChange={setHeight} options={[1, 2, 3, 4, 6, 8].map((value) => ({ value, label: String(value) }))} />
      <Button testID='lines-run' size='small' kind='ghost' icon={() => (running() ? icons.pause : icons.play)} title={() => (running() ? 'Pause' : 'Run')} onPress={() => setRunning(!running())} />
    </View>
  </View>
);

/** a title as on a page; the line goes under it */
const title = { fontSize: 17, fontWeight: '700', marginTop: 8, marginBottom: 6, color: col('text') } as const;

// colors, height and running: what the panel at the top chose (a line is made again when they change)
const NeonLines = () => (
  <>
    <Text style={title}>neon</Text>
    {() => <DecoLine testID='line-neon' kind='neon' colors={colors()} height={height()} running={running} />}
    <Text style={title}>neon-dash</Text>
    {() => <DecoLine testID='line-neon-dash' kind='neon-dash' colors={colors()} height={height()} running={running} />}
    <Text style={title}>neon-dash-short</Text>
    {() => <DecoLine testID='line-neon-dash-short' kind='neon-dash-short' colors={colors()} height={height()} running={running} />}
    <Text style={title}>dots-glow</Text>
    {() => <DecoLine testID='line-dots-glow' kind='dots-glow' colors={colors()} height={height()} running={running} />}
    <Text style={title}>dots-symbol</Text>
    {() => <DecoLine testID='line-dots-symbol' kind='dots-symbol' colors={colors()} height={height()} running={running} />}
    <Text style={title}>dots-symbol, symbol='♥'</Text>
    {() => <DecoLine testID='line-dots-heart' kind='dots-symbol' symbol='♥' colors={colors()} height={height()} running={running} />}
    <Text style={title}>dots-symbol, symbol='★'</Text>
    {() => <DecoLine testID='line-dots-star' kind='dots-symbol' symbol='★' colors={colors()} height={height()} running={running} />}
  </>
);
const LightLines = () => (
  <>
    <Text style={title}>laser</Text>
    {() => <DecoLine testID='line-laser' kind='laser' colors={colors()} height={height()} running={running} />}
    <Text style={title}>heartbeat</Text>
    {() => <DecoLine testID='line-heartbeat' kind='heartbeat' colors={colors()} height={height()} running={running} />}
    <Text style={title}>notes</Text>
    {() => <DecoLine testID='line-notes' kind='notes' colors={colors()} height={height()} running={running} />}
    <Text style={title}>lights</Text>
    {() => <DecoLine testID='line-lights' kind='lights' colors={colors()} height={height()} running={running} />}
  </>
);
const BandLines = () => (
  <>
    <Text style={title}>stripes</Text>
    {() => <DecoLine testID='line-stripes' kind='stripes' colors={colors()} height={height()} running={running} />}
    <Text style={title}>bands</Text>
    {() => <DecoLine testID='line-bands' kind='bands' colors={colors()} height={height()} running={running} />}
    <Text style={title}>ribbon</Text>
    {() => <DecoLine testID='line-ribbon' kind='ribbon' colors={colors()} height={height()} running={running} />}
    <Text style={title}>drift</Text>
    {() => <DecoLine testID='line-drift' kind='drift' colors={colors()} height={height()} running={running} />}
  </>
);
const TwistLines = () => (
  <>
    <Text style={title}>twist</Text>
    {() => <DecoLine testID='line-twist' kind='twist' colors={colors()} height={height()} running={running} />}
    <Text style={title}>twist-short</Text>
    {() => <DecoLine testID='line-twist-short' kind='twist-short' colors={colors()} height={height()} running={running} />}
    <Text style={title}>rope</Text>
    {() => <DecoLine testID='line-rope' kind='rope' colors={colors()} height={height()} running={running} />}
  </>
);
const DotLines = () => (
  <>
    <Text style={title}>dots-scroll</Text>
    {() => <DecoLine testID='line-dots-scroll' kind='dots-scroll' colors={colors()} height={height()} running={running} />}
    <Text style={title}>dots-comet</Text>
    {() => <DecoLine testID='line-dots-comet' kind='dots-comet' colors={colors()} height={height()} running={running} />}
    <Text style={title}>dots-wave</Text>
    {() => <DecoLine testID='line-dots-wave' kind='dots-wave' colors={colors()} height={height()} running={running} />}
  </>
);

const EditorDemo = () => {
  const [value, setValue] = createSignal<GradientValue>({ name: 'Sunrise', angle: 90, stops: [{ color: '#ff5f6d', at: 0 }, { color: '#ffc371', at: 60 }, { color: '#3fa9ff', at: 100 }] });
  return (
    <>
      <GradientEditor testID='ge' named value={value()} onChange={setValue} />
      <Text testID='ge-css' selectable style={{ fontSize: 12, fontFamily: 'monospace', color: col('textSecondary') }}>{() => gradientCss(value())}</Text>
    </>
  );
};

const PickDemo = () => {
  const [chosen, setChosen] = createSignal<GradientItem | null>(null);
  const [made, setMade] = createSignal('');
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Button
          testID='gp-open' size='small' title='pickGradient'
          onPress={async () => {
            const g = await pickGradient({ ...gradients, selected: chosen()?.id, testID: 'gp' });
            if (g) setChosen(g);
          }}
        />
        <Button
          testID='gp-make' size='small' title='editGradient'
          onPress={async () => {
            const g = await editGradient({ value: parseGradient(chosen()?.css) ?? undefined, testID: 'gpe' });
            if (g) (setMade(gradientCss(g)), Toast.success('done'));
          }}
        />
      </View>
      {() => {
        const css = made() || chosen()?.css;
        return css ? <View testID='gp-chosen' style={{ height: 40, borderRadius: 10, backgroundImage: css }} /> : null;
      }}
      <Text testID='gp-name' style={{ color: col('textSecondary') }}>{() => chosen()?.name ?? 'nothing chosen'}</Text>
    </>
  );
};

export const lines: Example[] = [
  { id: 'deco-neon', title: 'DecoLine: neon, neon-dash, neon-dash-short, dots-glow, dots-symbol', render: NeonLines },
  { id: 'deco-lights', title: 'DecoLine: laser, heartbeat, notes, lights', render: LightLines },
  { id: 'deco-bands', title: 'DecoLine: stripes, bands, ribbon, drift', render: BandLines },
  { id: 'deco-twist', title: 'DecoLine: twist, twist-short, rope', render: TwistLines },
  { id: 'deco-dots', title: 'DecoLine: dots-scroll, dots-comet, dots-wave', render: DotLines },
  { id: 'gradient-editor', title: 'GradientEditor, gradientCss', render: EditorDemo },
  { id: 'gradient-pick', title: 'pickGradient, editGradient', render: PickDemo },
];
