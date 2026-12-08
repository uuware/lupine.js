import { Button as NativeButton, createSignal, Slider, Switch, TextInput, View } from 'lupine.native.core';
import { ActionSheet, Avatar, Badge, Button, Card, col, Header, Icon, MessageBox, Row, Screen, Section, T, t, TextField, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';

const line = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 } as const;

/** What exists so far: the platform's own controls, and what is built from View, Text and Icon. */
export const Components = () => {
  const [on, setOn] = createSignal(true);
  const [level, setLevel] = createSignal(0.4);
  const [text, setText] = createSignal('');
  const [taps, setTaps] = createSignal(0);
  return (
    <Screen header={<Header title={tr('nav.components', 'Components')} />} testID='page-components'>
      <View style={{ padding: 16, gap: 16 }}>
        <T kind='subtitle'>Platform controls</T>
        <Card style={{ gap: 12 }}>
          <View style={line}>
            <NativeButton title='Button' onPress={() => setTaps((n) => n + 1)} testID='native-button' />
            <T testID='native-taps'>{() => `${taps()} taps`}</T>
          </View>
          <View style={line}>
            <Switch value={on} onValueChange={setOn} testID='c-switch' />
            <T>{() => (on() ? 'on' : 'off')}</T>
          </View>
          <Slider value={level} onValueChange={setLevel} testID='c-slider' />
          <T testID='c-level'>{() => `${Math.round(level() * 100)}%`}</T>
          <TextInput value={text} onChangeText={setText} placeholder='TextInput' />
        </Card>
        <T kind='subtitle'>Buttons</T>
        <View style={line}>
          {(['primary', 'secondary', 'outline', 'ghost', 'destructive'] as const).map((kind) => <Button title={kind} kind={kind} onPress={() => Toast.info(kind)} />)}
        </View>
        <View style={line}>
          <Button title='small' size='small' />
          <Button title='large' size='large' icon={icons.check} kind='primary' />
          <Button title='disabled' disabled />
        </View>
        <T kind='subtitle'>Text field</T>
        <TextField label='Label' value={text} onChangeText={setText} placeholder='Type here' />
        <T kind='caption'>{() => `${text().length} characters`}</T>
        <T kind='subtitle'>Avatar, badge, icons</T>
        <View style={line}>
          <Avatar name='Ada Lovelace' />
          <Avatar name='Grace' size={56} />
          <Badge count={3} />
          <Badge count={120} />
        </View>
        <View style={line}>
          {/* the icons themselves, not their names: a name alone is only there after another place used the icon */}
          {[icons.home, icons.grid, icons.bell, icons.user, icons.settings, icons.camera, icons.image, icons.heart, icons.clock, icons.lock, icons.palette, icons.languages, icons.sun, icons.moon, icons.trash, icons.search].map((icon) => (
            <Icon name={icon} color={col('primary')} />
          ))}
        </View>
      </View>
      <Section title='Overlays'>
        <Row label='Toast' onPress={() => Toast.success('Saved')} />
        <Row label='ActionSheet' onPress={async () => Toast.info(String(await ActionSheet.select({ title: 'Choose', options: ['a', 'b', 'c'].map((v) => ({ label: v.toUpperCase(), value: v })) })))} />
        <Row label='MessageBox alert' onPress={() => MessageBox.alert({ message: 'Saved to this device' })} />
        <Row label='MessageBox confirm' onPress={async () => Toast.info(String(await MessageBox.confirm({ message: t('ln.ok', 'OK') + '?' })))} />
      </Section>
      <View style={{ height: 24 }} />
    </Screen>
  );
};
