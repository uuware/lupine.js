import { createSignal, Text, View } from 'lupine.native.core';
import {
  AnimatedList,
  Background,
  Button,
  Chips,
  CodeBlock,
  col,
  CompareSlider,
  confetti,
  formatFileSize,
  formatNumber,
  GradientText,
  relativeTime,
  Ripple,
  RollingNumber,
  RollingText,
  Shimmer,
  ShinyText,
  T,
  Time,
  Typewriter,
  WordRotate,
} from '../../index';
import { Markdown } from '../../markdown';
import type { Example } from '../types';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 } as const;
const caption = { fontSize: 12, color: col('textTertiary') } as const;

// ---- animation group

const TypewriterDemo = () => {
  const [effect, setEffect] = createSignal<'slide' | 'fade' | 'zoom' | 'flip' | null>('slide');
  return (
    <>
      <Typewriter testID='fx-typewriter' texts={['Hello, world.', 'Typed letter by letter.', '你好，世界。']} style={{ fontSize: 20, fontWeight: '600' }} />
      <Typewriter testID='fx-typewriter-once' texts='Only once, without a loop.' speed={40} caret='_' style={{ fontSize: 15, color: col('textSecondary') }} />
      <Chips options={(['slide', 'fade', 'zoom', 'flip'] as const).map((value) => ({ value, label: value }))} value={effect} onChange={setEffect} />
      {() => {
        const e = effect() ?? 'slide';
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 34 }}>
            <Text style={{ fontSize: 22, fontWeight: '700', color: col('text') }}>Apps for</Text>
            <WordRotate testID='fx-words' effect={e} interval={1600} words={['iOS', 'Android', 'macOS', 'Windows', 'the web']} />
          </View>
        );
      }}
    </>
  );
};

const GradientDemo = () => (
  <>
    <GradientText testID='fx-gradient' text='Gradient text' size={34} />
    <GradientText text='Colors that flow' size={28} move={3000} colors={['#ff7a18', '#ff2d55', '#7048e8', '#1677ff']} />
    <GradientText text='From the top down' size={26} angle={180} colors={['#34c759', '#0c8599']} />
    <ShinyText testID='fx-shiny' text='Shiny text, a light runs over it' size={20} weight={600} />
  </>
);

const RippleDemo = () => {
  const [pressed, setPressed] = createSignal(0);
  const [loading, setLoading] = createSignal(true);
  const bar = (width: `${number}%`, height = 12) => <View style={{ width, height, borderRadius: 6, backgroundColor: col('border') }} />;
  return (
    <>
      <View style={row}>
        <Ripple testID='fx-ripple' onPress={() => setPressed(pressed() + 1)} style={{ flex: 1, height: 64, borderRadius: 14, backgroundColor: col('primary'), alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '600' }}>Press me</Text>
        </Ripple>
        <Ripple onPress={() => setPressed(pressed() + 1)} style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: col('border'), alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 22 }}>👍</Text>
        </Ripple>
      </View>
      <T kind='caption' testID='fx-ripple-count'>{() => `pressed ${pressed()}`}</T>
      <Shimmer testID='fx-shimmer' on={loading} style={{ borderRadius: 12, padding: 12, gap: 8, backgroundColor: col('bgSecondary') }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: col('border') }} />
          <View style={{ flex: 1, gap: 8 }}>{bar('60%')}{bar('90%', 10)}</View>
        </View>
        {bar('100%', 10)}
      </Shimmer>
      <Button testID='fx-shimmer-toggle' size='small' title={() => (loading() ? 'Stop' : 'Shimmer')} onPress={() => setLoading(!loading())} style={{ alignSelf: 'flex-start' }} />
    </>
  );
};

const people = ['Ada Lovelace', 'Alan Turing', 'Grace Hopper', 'Edsger Dijkstra', 'Barbara Liskov'];
const ListDemo = () => {
  const [items, setItems] = createSignal<readonly string[]>(people.slice(0, 3));
  const [round, setRound] = createSignal(0);
  return (
    <>
      {() => (
        round(),
        (
          <AnimatedList testID='fx-list' each={items} stagger={90}>
            {(name: string) => (
              <View testID={`fx-list-${name.split(' ')[0]}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, backgroundColor: col('bgSecondary') }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: col('primaryBg'), alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: col('primary') }}>{name[0]}</Text>
                </View>
                <Text style={{ fontSize: 15, color: col('text') }}>{name}</Text>
              </View>
            )}
          </AnimatedList>
        )
      )}
      <View style={row}>
        <Button testID='fx-list-add' size='small' title='Add two' onPress={() => setItems([...items(), ...people.slice(items().length % 5, (items().length % 5) + 2)].slice(-8))} />
        <Button testID='fx-list-again' size='small' title='Again' onPress={() => setRound(round() + 1)} />
      </View>
    </>
  );
};

const ConfettiDemo = () => (
  <View style={row}>
    <Button testID='fx-confetti' size='small' kind='primary' title='confetti()' onPress={() => confetti()} />
    <Button testID='fx-cannons' size='small' title='Cannons' onPress={() => confetti({ kind: 'cannons' })} />
    <Button testID='fx-rain' size='small' title='Rain' onPress={() => confetti({ kind: 'rain', duration: 2000 })} />
    <Button size='small' title='Stars' onPress={() => confetti({ shapes: ['star'], colors: ['#ffcc00', '#ffe680', '#ffb300'], count: 50 })} />
  </View>
);

const kinds = ['dots', 'grid', 'linear', 'radial', 'aurora'] as const;
const BackgroundDemo = () => {
  const [kind, setKind] = createSignal<(typeof kinds)[number] | null>('dots');
  const [fade, setFade] = createSignal(true);
  return (
    <>
      <Chips testID='fx-bg-kind' options={kinds.map((value) => ({ value, label: value }))} value={kind} onChange={setKind} />
      {() => {
        const k = kind() ?? 'dots';
        return (
          <Background testID='fx-background' kind={k} fade={fade()} style={{ height: 150, borderRadius: 12, borderWidth: 1, borderColor: col('separator'), alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 22, fontWeight: '700', color: col('text') }}>{k}</Text>
          </Background>
        );
      }}
      <Button size='small' title={() => (fade() ? 'fade: on' : 'fade: off')} onPress={() => setFade(!fade())} style={{ alignSelf: 'flex-start' }} />
    </>
  );
};

export const effects: Example[] = [
  { id: 'fx-typewriter', title: 'Typewriter, WordRotate', render: TypewriterDemo },
  { id: 'fx-gradient', title: 'GradientText, ShinyText', render: GradientDemo },
  { id: 'fx-ripple', title: 'Ripple, Shimmer', render: RippleDemo },
  { id: 'fx-list', title: 'AnimatedList', render: ListDemo },
  { id: 'fx-confetti', title: 'confetti()', render: ConfettiDemo },
  { id: 'fx-background', title: 'Background: dots, grid, gradients, aurora', render: BackgroundDemo },
];

// ---- display group

const RollingDemo = () => {
  const [n, setN] = createSignal(1234);
  const words = ['DEPARTURE', 'BOARDING', 'ON TIME', 'DELAYED'];
  const [w, setW] = createSignal(0);
  return (
    <>
      <View style={{ ...row, justifyContent: 'space-between' }}>
        <RollingNumber testID='fx-rolling' value={n} style={{ fontSize: 34, fontWeight: '700' }} />
        <View style={row}>
          <Button testID='fx-rolling-more' size='small' title='+ 987' onPress={() => setN(n() + 987)} />
          <Button testID='fx-rolling-less' size='small' title='− 1000' onPress={() => setN(n() - 1000)} />
        </View>
      </View>
      <RollingNumber value={() => n() * 1.5} format={(v) => `$${formatNumber(v, { decimals: 2 })}`} style={{ fontSize: 20, color: col('success') }} />
      <View style={{ ...row, justifyContent: 'space-between' }}>
        <RollingText testID='fx-rolling-text' text={() => words[w() % words.length]} style={{ fontSize: 22, fontWeight: '700', fontFamily: 'monospace', color: col('warning') }} />
        <Button testID='fx-rolling-text-next' size='small' title='Next' onPress={() => setW(w() + 1)} />
      </View>
    </>
  );
};

const samples: { [language: string]: string } = {
  tsx: `// a counter
import { createSignal } from 'lupine.native.core';

export const Counter = (p: { start?: number }) => {
  const [count, setCount] = createSignal(p.start ?? 0);
  return <Button title={() => \`Count: \${count()}\`} onPress={() => setCount(count() + 1)} />;
};`,
  json: `{
  "name": "my-app",
  "version": "1.0.0",
  "private": true,
  "dependencies": { "lupine.native.core": "^1.1.0" }
}`,
  css: `.card > .title:hover {
  color: #1677ff;
  margin: 0 auto 12px;
  transition: color 0.2s ease-in;
}
@media (max-width: 600px) { .card { padding: 8px !important; } }`,
  html: `<!DOCTYPE html>
<div class="card" hidden>
  <!-- a comment -->
  <a href="https://example.com/">Tom &amp; Jerry</a>
</div>`,
  bash: `# build and test
$ npm install --save-dev lupine.native.core
NAME=demo npx lupine-native test macos --app="$NAME" | grep -v DEBUG && echo done`,
  python: `@dataclass
class Circle(Shape):
    """A circle."""
    radius: float = 1.0

    def area(self) -> float:
        return math.pi * self.radius ** 2  # πr²`,
};
const CodeDemo = () => {
  const [language, setLanguage] = createSignal<string | null>('tsx');
  return (
    <>
      <Chips testID='fx-code-lang' options={Object.keys(samples).map((value) => ({ value, label: value }))} value={language} onChange={setLanguage} />
      <CodeBlock testID='fx-code' language={() => language() ?? 'tsx'} code={() => samples[language() ?? 'tsx']} lineNumbers />
      <T kind='caption'>In Markdown, fenced code uses it:</T>
      <Markdown text={'```json\n{ "colors": true, "lines": 2 }\n```'} />
    </>
  );
};

const CompareDemo = () => {
  const [at, setAt] = createSignal(0.5);
  return (
    <>
      <CompareSlider testID='fx-compare' before='https://picsum.photos/id/1015/600/450?grayscale' after='https://picsum.photos/id/1015/600/450' onChange={setAt} />
      <T kind='caption' testID='fx-compare-value'>{() => `${Math.round(at() * 100)}%`}</T>
      <CompareSlider
        vertical labels={['grid', 'aurora']} value={0.4} style={{ height: 160 }}
        before={<Background kind='grid' style={{ flex: 1 }} />} after={<Background kind='aurora' style={{ flex: 1 }} />}
      />
    </>
  );
};

const FormatDemo = () => {
  const [opened] = createSignal(Date.now());
  const line = (label: string, value: string, testID?: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ fontSize: 13, fontFamily: 'monospace', color: col('textSecondary'), flexShrink: 1 }}>{label}</Text>
      <Text testID={testID} style={{ fontSize: 14, color: col('text') }}>{value}</Text>
    </View>
  );
  const ago = (ms: number) => relativeTime(Date.now() + ms);
  return (
    <>
      {line('formatNumber(1234567.891)', formatNumber(1234567.891), 'fx-format-number')}
      {line('formatNumber(1234, { compact })', formatNumber(1234, { compact: true }), 'fx-format-compact')}
      {line('formatNumber(-2.5e6, { compact })', formatNumber(-2.5e6, { compact: true }))}
      {line('formatFileSize(1572864)', formatFileSize(1572864), 'fx-format-size')}
      {line('formatFileSize(1500000, { si })', formatFileSize(1500000, { si: true }))}
      {line('relativeTime(-3 minutes)', ago(-3 * 60000), 'fx-format-ago')}
      {line('relativeTime(+2 days)', ago(2 * 86400000))}
      {line('relativeTime(-400 days)', ago(-400 * 86400000))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 13, fontFamily: 'monospace', color: col('textSecondary') }}>{'<Time date={opened} />'}</Text>
        <Time testID='fx-time' date={opened} />
      </View>
      <Text style={caption}>It says "just now", then "1 minute ago" …, by itself.</Text>
    </>
  );
};

export const effectsDisplay: Example[] = [
  { id: 'fx-rolling', title: 'RollingNumber, RollingText', render: RollingDemo },
  { id: 'fx-code', title: 'CodeBlock (syntax highlighting)', render: CodeDemo },
  { id: 'fx-compare', title: 'CompareSlider (before and after)', render: CompareDemo },
  { id: 'fx-format', title: 'formatNumber, formatFileSize, relativeTime, Time', render: FormatDemo },
];
