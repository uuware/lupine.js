import { createSignal, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Countdown, CountdownControl, createCountdown, Highlight, Marquee, NoticeBar, TextEllipsis } from '../../text-display';
import { Button, col, Icon, T, TextField, Toast } from '../../index';
import type { Example } from '../types';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 } as const;

const CountdownDemo = () => {
  const [ended, setEnded] = createSignal(0);
  const [paused, setPaused] = createSignal(false);
  let short: CountdownControl;
  // a button that can be pressed again after a while
  const code = createCountdown({ ms: 10000, paused: true });
  return (
    <>
      <T kind='caption'>To the new year</T>
      <Countdown testID='cd-year' to={new Date(new Date().getFullYear() + 1, 0, 1)} format='D [days] HH:mm:ss' blocks />
      <T kind='caption'>3 seconds, onEnd</T>
      <View style={row}>
        <Countdown testID='cd-short' ms={3000} format='mm:ss' style={{ fontSize: 22, fontWeight: '600' }} onEnd={() => setEnded(ended() + 1)} ref={(c) => (short = c)} />
        <T kind='caption' testID='cd-ended'>{() => `ended ${ended()}`}</T>
      </View>
      <View style={row}>
        <Button testID='cd-start' size='small' title='Start' onPress={() => short.start()} />
        <Button testID='cd-pause' size='small' title='Pause' onPress={() => short.pause()} />
        <Button testID='cd-reset' size='small' title='Reset' onPress={() => short.reset()} />
      </View>
      <T kind='caption'>millisecond, paused</T>
      <View style={row}>
        <Countdown testID='cd-ms' ms={60000} millisecond format='ss.SS' paused={paused} style={{ fontSize: 22, color: col('error') }} />
        <Button testID='cd-ms-toggle' size='small' title={() => (paused() ? 'Go on' : 'Pause')} onPress={() => setPaused(!paused())} />
      </View>
      <T kind='caption'>a function as format</T>
      <Countdown ms={2 * 3600000} format={(x) => `${x.hours} h ${x.minutes} min ${x.seconds} s left`} />
      <Countdown ms={90 * 60000} format='HH:mm:ss' blocks blockColor={col('success')} style={{ fontSize: 14 }} />
      <T kind='caption'>createCountdown</T>
      <Button
        testID='cd-code' size='small' style={{ alignSelf: 'flex-start' }} disabled={code.running}
        title={() => (code.running() ? `Send again in ${code.parts().seconds} s` : 'Send code')}
        onPress={() => {
          code.reset();
          code.start();
        }}
      />
    </>
  );
};

const long =
  'Lupine native draws its views with the controls of each platform: the same code runs on iOS, Android, macOS, Windows and in a browser. ' +
  'Signals change only what depends on them, so a list of thousands of rows stays fast, and the controls follow the theme and the language of the app.';

const EllipsisDemo = () => (
  <>
    <TextEllipsis testID='ellipsis' text={long} />
    <TextEllipsis text={long} lines={3} expandText='Read more' collapseText='Show less' toggleAlign='left' style={{ color: col('textSecondary'), fontSize: 14 }} />
    <TextEllipsis testID='ellipsis-short' text='A short text has no toggle.' />
  </>
);

const HighlightDemo = () => {
  const [query, setQuery] = createSignal('signal fast');
  return (
    <>
      <Highlight testID='hl' text='Signals make it fast: only what changes is drawn again.' words={['signal', 'fast']} />
      <Highlight text='Case matters here: Native, native, NATIVE.' words='native' caseSensitive backgroundColor={col('warningBg')} color={col('warning')} />
      <Highlight
        text='Press a marked word: React, Vue, Svelte and Lupine.' words={['react', 'vue', 'svelte', 'lupine']} markStyle={{ textDecorationLine: 'underline' }}
        onPressMark={(word) => Toast.info(word)}
      />
      <TextField testID='hl-search' label='Words' value={query} onChangeText={setQuery} clearable />
      <Highlight testID='hl-live' text={long} words={() => query().split(/\s+/)} style={{ fontSize: 14 }} />
    </>
  );
};

const NoticeBarDemo = () => {
  const [again, setAgain] = createSignal(0);
  const [closed, setClosed] = createSignal(0);
  return (
    <>
      {() => (
        again(),
        (
          <NoticeBar
            testID='notice' closable onClose={() => setClosed(closed() + 1)}
            text='The shop is closed from December 30 to January 3. Orders made in that time are sent on January 4. Happy new year!'
          />
        )
      )}
      <T kind='caption' testID='notice-closed'>{() => `closed ${closed()}`}</T>
      <Button testID='notice-again' size='small' title='Show again' onPress={() => setAgain(again() + 1)} style={{ alignSelf: 'flex-start' }} />
      <NoticeBar testID='notice-short' tone='info' text='A short notice does not move.' link onPress={() => Toast.info('Notice pressed')} />
      <NoticeBar testID='notice-items' tone='primary' icon={icons.bell} interval={1500} items={['Ada ordered 2 books', 'Alan left a review', 'Grace joined the team']} onPress={(i) => Toast.info(`Item ${i}`)} />
      <NoticeBar tone='success' wrap text='wrap: a long notice is shown on several lines and doesn’t scroll. Everything of it can be read at once.' style={{ borderRadius: 8 }} />
      <NoticeBar tone='error' scrollable={false} text='scrollable={false}: a long notice is cut at the end of the line, like this one is.' />
      <NoticeBar color='#ffffff' background='#7048e8' speed={90} delay={0} text='Your own colors, faster, at once: speed={90} delay={0} and a text that is long enough to scroll.' style={{ borderRadius: 20 }} />
    </>
  );
};

const MarqueeDemo = () => {
  const [running, setRunning] = createSignal(true);
  const [long, setLong] = createSignal(true);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#16243a' }}>
        <Icon name={icons.musicNote} size={18} color='#f3c56b' />
        <Marquee
          testID='marquee' running={running} fade='#16243a' style={{ flex: 1 }}
          text={() => (long() ? 'Wedding March, from A Midsummer Night’s Dream, Op. 61 (Felix Mendelssohn)' : 'Wedding March')}
          textStyle={{ fontSize: 15, fontWeight: '600', color: '#f6f8fc' }}
        />
        <T style={{ color: '#e5eaf2', fontSize: 14 }}>♩ 96</T>
      </View>
      <Marquee text='Without fade, in a column: the box is as wide as the column, and this line is longer than that.' />
      <View style={row}>
        <Button testID='marquee-run' size='small' title={() => (running() ? 'Hold' : 'Go on')} onPress={() => setRunning(!running())} />
        <Button testID='marquee-text' size='small' title={() => (long() ? 'Short title' : 'Long title')} onPress={() => setLong(!long())} />
      </View>
    </>
  );
};

export const displayMore: Example[] = [
  { id: 'countdown', title: 'Countdown, createCountdown', render: CountdownDemo },
  { id: 'ellipsis', title: 'TextEllipsis', render: EllipsisDemo },
  { id: 'highlight', title: 'Highlight', render: HighlightDemo },
  { id: 'noticebar', title: 'NoticeBar (marquee)', render: NoticeBarDemo },
  { id: 'marquee', title: 'Marquee: moves only when it doesn’t fit', render: MarqueeDemo },
];
