import { createSignal, media, onCleanup, Text, View } from 'lupine.native.core';
import { Button, Calendar, Card, col, ColorPicker, CopyButton, formatDate, Header, Icon, IconName, router, Screen, T, t, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { MenuButton } from '../shell/menu';

const back = () => void router.back();

const TOOLS: { id: string; icon: IconName; title: () => string; text: () => string }[] = [
  { id: 'stopwatch', icon: icons.clock, title: tr('tools.stopwatch', 'Stopwatch'), text: tr('tools.stopwatchText', 'Start, pause, reset') },
  { id: 'calendar', icon: icons.calendar, title: tr('tools.calendar', 'Calendar'), text: tr('tools.calendarText', 'Days from today') },
  { id: 'colors', icon: icons.palette, title: tr('tools.colors', 'Colors'), text: tr('tools.colorsText', 'Pick and copy a color') },
];

/** Small tools, each a page of its own: add yours here. */
export const Tools = () => {
  // 2 or 3 in a row, by css on the web: the page of the server is right at once
  const width = media<`${number}%`>({ base: '47%', mobileAbove: '31%' });
  return (
    <Screen header={<Header title={tr('nav.tools', 'Tools')} left={<MenuButton />} />} grouped testID='page-tools'>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16 }}>
        {TOOLS.map((tool) => (
          <Card onPress={() => router.push(`/tools/${tool.id}`)} style={{ width, flexGrow: 1, gap: 8, paddingVertical: 18 }} testID={`tool-${tool.id}`}>
            <View style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg') }}>
              <Icon name={tool.icon} color={col('primary')} />
            </View>
            <T kind='subtitle' numberOfLines={1}>{tool.title}</T>
            <T kind='caption' numberOfLines={2}>{tool.text}</T>
          </Card>
        ))}
      </View>
    </Screen>
  );
};

const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
const clock = (ms: number) => `${two(ms / 60000)}:${two((ms / 1000) % 60)}.${Math.floor((ms % 1000) / 100)}`;

export const Stopwatch = () => {
  const [elapsed, setElapsed] = createSignal(0);
  const [running, setRunning] = createSignal(false);
  let since = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const toggle = () => {
    if (running()) {
      stop();
      setElapsed(Date.now() - since);
      setRunning(false);
    } else {
      since = Date.now() - elapsed();
      timer = setInterval(() => setElapsed(Date.now() - since), 100);
      setRunning(true);
    }
  };
  const reset = () => {
    stop();
    setRunning(false);
    setElapsed(0);
  };
  onCleanup(stop);
  return (
    <Screen title={tr('tools.stopwatch', 'Stopwatch')} onBack={back} padded testID='page-stopwatch'>
      <View style={{ alignItems: 'center', gap: 28, paddingTop: 48 }}>
        <Text testID='stopwatch-time' style={{ fontSize: 56, fontWeight: '300', color: col('text') }}>{() => clock(elapsed())}</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button title={() => (running() ? t('tools.pause', 'Pause') : t('tools.start', 'Start'))} kind='primary' size='large' onPress={toggle} style={{ minWidth: 120 }} testID='stopwatch-start' />
          <Button title={tr('tools.reset', 'Reset')} size='large' onPress={reset} style={{ minWidth: 120 }} testID='stopwatch-reset' />
        </View>
      </View>
    </Screen>
  );
};

const day = 24 * 3600 * 1000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export const CalendarTool = () => {
  const [date, setDate] = createSignal(new Date());
  const from = () => Math.round((midnight(date()) - midnight(new Date())) / day);
  return (
    <Screen title={tr('tools.calendar', 'Calendar')} onBack={back} padded testID='page-calendar'>
      <View style={{ gap: 16, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
        <Card>
          <Calendar value={date} onChange={setDate} testID='calendar' />
        </Card>
        <T kind='subtitle' style={{ textAlign: 'center' }} testID='calendar-date'>{() => formatDate(date())}</T>
        <T kind='secondary' style={{ textAlign: 'center' }} testID='calendar-days'>
          {() => (from() === 0 ? t('tools.today', 'Today') : from() > 0 ? t('tools.inDays', 'In {n} days', { n: from() }) : t('tools.daysAgo', '{n} days ago', { n: -from() }))}
        </T>
      </View>
    </Screen>
  );
};

export const ColorsTool = () => {
  const [color, setColor] = createSignal('#1e88e5');
  return (
    <Screen title={tr('tools.colors', 'Colors')} onBack={back} padded testID='page-colors'>
      <View style={{ gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <View style={{ height: 96, borderRadius: 16, backgroundColor: color, borderWidth: 1, borderColor: col('border') }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <T kind='subtitle' testID='colors-value'>{color}</T>
          <CopyButton text={color} testID='colors-copy' />
        </View>
        <ColorPicker value={color} onChange={setColor} testID='colors-picker' />
      </View>
    </Screen>
  );
};
