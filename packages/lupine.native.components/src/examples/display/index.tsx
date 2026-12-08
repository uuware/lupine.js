import { createSignal, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Alert, Avatar, AvatarGroup, Badge, Button, col, Icon, T, Tag, Toast } from '../../index';
import type { Example } from '../types';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 18 } as const;
const photo = 'https://picsum.photos/id/64/200/200';

const BadgeDemo = () => {
  const [count, setCount] = createSignal(5);
  const [dot, setDot] = createSignal(true);
  return (
    <>
      <View style={row}>
        <Badge testID='badge-bell' count={count}><Icon name={icons.bell} size={28} /></Badge>
        <Badge testID='badge-max' count={120}><Icon name={icons.mail} size={28} /></Badge>
        <Badge dot><Icon name={icons.messageCircle} size={28} /></Badge>
        <Badge testID='badge-new' text='new' color={col('success')}><Icon name={icons.gift} size={28} /></Badge>
        <Badge testID='badge-dot' dot={dot} count={3}><Icon name={icons.bell} size={28} /></Badge>
        <Badge status='online'><Avatar name='Ada Lovelace' /></Badge>
        <Badge testID='badge-zero' count={0} />
        <Badge count={8} />
      </View>
      <View style={row}>
        <Button testID='badge-more' size='small' title='+ 1' onPress={() => setCount(count() + 1)} />
        <Button testID='badge-clear' size='small' title='Read all' onPress={() => setCount(0)} />
        <Button testID='badge-dot-toggle' size='small' title={() => (dot() ? 'Dot: on' : 'Dot: off, the count')} onPress={() => setDot(!dot())} />
      </View>
    </>
  );
};

const people = ['Ada Lovelace', 'Alan Turing', 'Grace Hopper', 'Linus Torvalds', 'Margaret Hamilton', 'Dennis Ritchie', 'Barbara Liskov'];
const AvatarDemo = () => (
  <>
    <View style={row}>
      <Avatar name='Ada Lovelace' size='sm' />
      <Avatar testID='avatar-auto' name='Grace Hopper' color='auto' />
      <Avatar name='Alan Turing' color='auto' size='lg' status='busy' />
      <Avatar testID='avatar-photo' name='Ada Lovelace' src={photo} size='lg' status='online' />
      <Avatar icon={icons.user} size='lg' shape='square' />
      <Avatar name='Linus Torvalds' color='auto' size='xl' shape='square' status='away' />
    </View>
    <AvatarGroup testID='avatars' items={people.map((name) => ({ name, color: 'auto' as const }))} max={5} onMore={() => Toast.info(`${people.length} people`)} />
    <AvatarGroup items={people.slice(0, 3).map((name) => ({ name, color: 'auto' as const }))} size='sm' />
  </>
);

const TagDemo = () => {
  const [tags, setTags] = createSignal(['design', 'web', 'mobile']);
  return (
    <>
      <View style={{ ...row, gap: 8 }}>
        <Tag label='Default' />
        <Tag label='Primary' tone='primary' />
        <Tag label='Paid' tone='success' icon={icons.circleCheck} />
        <Tag label='Pending' tone='warning' />
        <Tag label='Failed' tone='error' />
        <Tag label='Beta' tone='#7048e8' />
      </View>
      <View style={{ ...row, gap: 8 }}>
        <Tag label='Solid' tone='primary' kind='solid' />
        <Tag label='Outline' tone='success' kind='outline' />
        <Tag label='Round' tone='info' round />
        <Tag label='small' tone='error' size='small' />
        <Tag label='HOT' tone='error' kind='solid' size='small' round />
      </View>
      <View testID='tags' style={{ ...row, gap: 8 }}>
        {() => tags().map((name) => <Tag testID={`tag-${name}`} label={name} tone='primary' onClose={() => setTags(tags().filter((x) => x !== name))} />)}
      </View>
      <T kind='caption' testID='tags-value'>{() => tags().join(' ')}</T>
    </>
  );
};

const AlertDemo = () => {
  const [again, setAgain] = createSignal(0);
  return (
    <>
      <Alert kind='info' text='A new version is ready.' action={{ label: 'Update', onPress: () => Toast.info('Update') }} />
      <Alert kind='success' title='Saved' text='Your changes are saved.' />
      <Alert kind='warning' title='No connection' text='Changes are kept and sent later.' bar />
      {() => (again(), <Alert testID='alert-error' kind='error' title='Payment failed' text='The card was declined.' closable />)}
      <Button testID='alert-again' size='small' title='Show again' onPress={() => setAgain(again() + 1)} style={{ alignSelf: 'flex-start' }} />
    </>
  );
};

export const display: Example[] = [
  { id: 'badge', title: 'Badge: count, max, dot, text, status, on anything', render: BadgeDemo },
  { id: 'avatar', title: 'Avatar, AvatarGroup', render: AvatarDemo },
  { id: 'tag', title: 'Tag', render: TagDemo },
  { id: 'alert', title: 'Alert', render: AlertDemo },
];
