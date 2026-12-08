import { createSignal, Handle, ScrollView, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Steps, Wizard } from '../../layout';
import { PopupMenu } from '../../popups';
import { Anchor, AnchorTarget, createAnchor, Divider, ImageList, LazyLoad, lazyLoads, Masonry, OverflowList, ScrollShadow, Sticky, StickyScrollView } from '../../structure';
import { Tag } from '../../display';
import { col } from '../../theme';
import { Avatar, Button, Card, Icon, IconButton, Line, T, TextField } from '../../ui';
import { samples } from '../media';
import type { Example } from '../types';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 } as const;
const frame = { borderRadius: 10, borderWidth: 1, borderColor: col('separator') } as const;
const words = 'Signals change only what depends on them, so a page stays fast while the parts of it are made, measured and moved'.split(' ');
const text = (n: number, from = 0) => Array.from({ length: n }, (_, i) => words[(from + i) % words.length]).join(' ');

/** the scroll views of the demos, for their tests */
export const handles: { [name: string]: Handle } = {};

// ---- layout

const DividerDemo = () => (
  <>
    <T>Above a plain line</T>
    <Divider testID='div-plain' />
    <Divider testID='div-text' text='or' />
    <Divider text='Details' align='left' />
    <Divider text='The end' align='right' dashed />
    <Divider testID='div-dashed' dashed color={col('primary')} />
    <Divider thickness={2} text='Thicker' textStyle={{ fontWeight: '600', color: col('text') }} />
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 24 }}>
      <T href='https://github.com/uuware/lupine.js'>Docs</T>
      <Divider testID='div-vertical' vertical />
      <T href='https://github.com/uuware/lupine.js'>Source</T>
      <Divider vertical dashed />
      <T href='https://github.com/uuware/lupine.js'>Issues</T>
    </View>
    <T kind='caption'>Line: also vertical and dashed</T>
    <Line dashed />
  </>
);

const CardDemo = () => {
  const [liked, setLiked] = createSignal(false);
  return (
    <>
      <Card
        testID='card-a' cover='https://picsum.photos/id/1043/600/300' title='Lisbon in spring' subtitle='3 days · 2 people'
        avatar={<Avatar name='Ada Lovelace' color='auto' />} extra={<IconButton testID='card-a-more' name={icons.ellipsis} size={20} />}
        actions={[
          <Button testID='card-a-like' size='small' kind='ghost' icon={icons.heart} selected={liked} title={() => (liked() ? 'Liked' : 'Like')} onPress={() => setLiked(!liked())} />,
          <Button size='small' kind='primary' title='Book' />,
        ]}
      >
        <T kind='secondary'>Trams up the hills, the river at sunset and a lot of custard tarts.</T>
      </Card>
      <Card testID='card-b' icon={icons.bell} title='Notifications' subtitle='A title, an icon and actions, no body' actions={<Button size='small' title='Settings' />} />
      <Card testID='card-c' title='Only a title' extra={<Tag tone='success' label='New' />}>
        <T>And some text under it.</T>
      </Card>
      <Card testID='card-d'>
        <T>A card as before: only children, with padding.</T>
      </Card>
    </>
  );
};

const StepsDemo = () => {
  const [name, setName] = createSignal('');
  const [done, setDone] = createSignal(false);
  return (
    <>
      <Steps
        testID='vsteps' vertical
        items={[
          { title: 'Order placed', description: 'Monday 10:24', status: 'done' },
          { title: 'Packed', description: 'Tuesday 08:10', status: 'done' },
          { title: 'Payment refused', description: 'The card was declined; try another one.', status: 'error' },
          { title: 'Shipped', description: 'Within 2 days after the payment', status: 'wait', icon: icons.send },
        ]}
      />
      <Line />
      <Steps titles={['Cart', 'Address', 'Payment']} items={[{ title: 'Cart', description: '2 items' }, { title: 'Address', description: 'At home' }, { title: 'Payment', description: 'Card' }]} step={() => 1} />
      <Line />
      <Wizard
        testID='vwiz' vertical onDone={() => setDone(true)}
        steps={[
          { title: 'Your name', description: 'As on your card', content: () => <TextField testID='vwiz-name' placeholder='Name' value={name} onChangeText={setName} />, valid: () => name().length > 1 },
          { title: 'Check', description: 'Is it right?', content: () => <T testID='vwiz-check'>{() => `Hello ${name()}`}</T> },
          { title: 'Finish', content: () => <T testID='vwiz-done'>{() => (done() ? 'Done' : 'Almost there')}</T> },
        ]}
      />
    </>
  );
};

const colors = ['#ffe3e3', '#e7f5ff', '#ebfbee', '#fff4e6', '#f3f0ff', '#e3fafc'];
const MasonryDemo = () => {
  const [items, setItems] = createSignal([1, 4, 2, 6, 3, 1, 5, 2]);
  return (
    <>
      <Masonry
        testID='masonry' items={items} columns={2} gap={8}
        render={(n, i) => (
          <View style={{ padding: 10, borderRadius: 8, backgroundColor: colors[n % colors.length] }}>
            <T style={{ fontWeight: '600', color: '#222222' }}>{() => `#${i() + 1}`}</T>
            <T style={{ fontSize: 13, color: '#444444' }}>{text(n * 4, n)}</T>
          </View>
        )}
      />
      <View style={row}>
        <Button testID='masonry-add' size='small' title='Add one' onPress={() => setItems([...items(), (items().length % 6) + 1])} />
      </View>
      <T kind='caption'>Columns by the width (minWidth 100), children</T>
      <Masonry minWidth={100} gap={6}>
        {[60, 100, 40, 80, 120, 50, 70].map((h, i) => (
          <View style={{ height: h, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: colors[i % colors.length] }}>
            <T style={{ color: '#333333' }}>{String(h)}</T>
          </View>
        ))}
      </Masonry>
    </>
  );
};

const ShadowDemo = () => (
  <>
    <ScrollShadow testID='shadow' ref={(h) => (handles.shadow = h)} style={{ height: 180, ...frame }} color={col('bgElevated')}>
      {Array.from({ length: 14 }, (_, i) => <T style={{ paddingHorizontal: 12, paddingVertical: 8 }}>{`Row ${i + 1}: ${text(5, i)}`}</T>)}
    </ScrollShadow>
    <ScrollShadow horizontal testID='shadow-h' color={col('bgElevated')} size={36}>
      <View style={{ flexDirection: 'row', gap: 6, paddingVertical: 4 }}>
        {words.slice(0, 14).map((w) => <Tag label={w} round />)}
      </View>
    </ScrollShadow>
  </>
);

const StickyDemo = () => (
  <StickyScrollView testID='sticky' ref={(h) => (handles.sticky = h)} style={{ height: 300, ...frame }}>
    <View style={{ padding: 12 }}>
      <T kind='secondary'>Scroll: each header stays at the top until the next one pushes it away.</T>
    </View>
    {['Fruit', 'Vegetables', 'Bread'].map((title, n) => [
      <Sticky testID={`sticky-${n}`} style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: col('primaryBg') }}>
        {/* (the one stuck at the top is made again: its handle is the newest) */}
        <View ref={(h) => (handles.stuck = h)}><T style={{ fontWeight: '600', color: col('primary') }}>{title}</T></View>
      </Sticky>,
      ...Array.from({ length: 8 }, (_, i) => <T style={{ paddingHorizontal: 12, paddingVertical: 9 }}>{`${title} ${i + 1}`}</T>),
    ])}
  </StickyScrollView>
);

const sections = [
  { id: 'intro', title: 'Intro' },
  { id: 'install', title: 'Install' },
  { id: 'usage', title: 'Usage' },
  { id: 'props', title: 'Props', level: 1 },
  { id: 'faq', title: 'FAQ' },
];
const AnchorDemo = () => {
  const anchor = createAnchor();
  return (
    <>
      <Anchor testID='toc-h' anchor={anchor} items={sections} horizontal />
      <View style={{ flexDirection: 'row', gap: 8, height: 300 }}>
        <Anchor testID='toc' anchor={anchor} items={sections} style={{ width: 92 }} />
        <View style={{ flex: 1, overflow: 'hidden', ...frame }}>
          <ScrollView {...anchor.scroll} testID='toc-scroll' ref={(h) => (anchor.scroll.ref(h), (handles.anchor = h))} style={{ flex: 1 }}>
            {sections.map((s, i) => (
              <AnchorTarget anchor={anchor} id={s.id} testID={`toc-part-${s.id}`} style={{ padding: 12, gap: 6 }}>
                <View ref={(h) => (handles[`toc-${s.id}`] = h)}><T kind='subtitle'>{s.title}</T></View>
                <T kind='secondary'>{text(i === sections.length - 1 ? 12 : 40, i * 3)}</T>
              </AnchorTarget>
            ))}
          </ScrollView>
        </View>
      </View>
      <T kind='caption' testID='toc-active'>{() => `active: ${anchor.active() ?? '-'}`}</T>
    </>
  );
};

const people = ['Ada Lovelace', 'Alan Turing', 'Grace Hopper', 'Linus Torvalds', 'Margaret Hamilton', 'Dennis Ritchie', 'Barbara Liskov', 'Ken Thompson', 'Donald Knuth', 'Frances Allen', 'John Backus', 'Edsger Dijkstra'];
const tags = ['design', 'web', 'mobile', 'native', 'signals', 'themes', 'charts', 'games', 'i18n', 'tests'];
const OverflowDemo = () => {
  const [hidden, setHidden] = createSignal('');
  const [wide, setWide] = createSignal(true);
  return (
    <>
      <View style={{ width: () => (wide() ? '100%' : '60%') }}>
        <OverflowList testID='ovf' items={tags} render={(t) => <Tag label={t} />} onMore={(rest) => setHidden(rest.join(', '))} />
      </View>
      <T kind='caption' testID='ovf-hidden'>{hidden}</T>
      <OverflowList
        testID='ovf-people' items={people} gap={4} render={(name) => <Avatar name={name} color='auto' size='sm' ring />}
        more={(n) => <Avatar name={`+ ${n}`} size='sm' ring color={col('separator')} textColor={col('textSecondary')} />}
      />
      <View style={row}>
        <Button testID='ovf-width' size='small' title={() => (wide() ? 'Narrower' : 'Wider')} onPress={() => setWide(!wide())} />
      </View>
    </>
  );
};

export const structureLayout: Example[] = [
  { id: 'divider', title: 'Divider, Line: a text, left or right, dashed, vertical', render: DividerDemo },
  { id: 'card-parts', title: 'Card: cover, title, avatar, extra, actions', render: CardDemo },
  { id: 'steps-vertical', title: 'Steps vertical, descriptions, status; Wizard vertical', render: StepsDemo },
  { id: 'masonry', title: 'Masonry: columns of different heights', render: MasonryDemo },
  { id: 'scroll-shadow', title: 'ScrollShadow: edges that fade', render: ShadowDemo },
  { id: 'sticky', title: 'StickyScrollView, Sticky: headers that stay at the top', render: StickyDemo },
  { id: 'anchor', title: 'Anchor, createAnchor: a table of contents', render: AnchorDemo },
  { id: 'overflow-list', title: 'OverflowList: what fits, and +N', render: OverflowDemo },
];

// ---- forms

const units = [{ label: 'kg', value: 'kg' }, { label: 'lb', value: 'lb' }];
const AffixDemo = () => {
  const [site, setSite] = createSignal('');
  const [unit, setUnit] = createSignal('kg');
  return (
    <>
      <TextField testID='affix-site' label='Website' prefix='https://' suffix='.com' value={site} onChangeText={setSite} placeholder='example' />
      <TextField testID='affix-weight' label='Weight' keyboardType='decimal' suffix='kg' placeholder='0' />
      <TextField
        testID='affix-unit' label='With a little menu' keyboardType='decimal' placeholder='0'
        suffix={
          <PopupMenu testID='affix-unit-menu' items={units} onSelect={setUnit} width={120}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 8, borderLeftWidth: 1, borderLeftColor: col('separator') }}>
              <T testID='affix-unit-value' style={{ color: col('primary') }}>{unit}</T>
              <Icon name={icons.chevronDown} size={14} color={col('primary')} />
            </View>
          </PopupMenu>
        }
      />
    </>
  );
};

const GrowDemo = () => {
  const [note, setNote] = createSignal('');
  return (
    <>
      <TextField testID='grow' label='A note (2 to 5 lines)' multiline minRows={2} maxRows={5} value={note} onChangeText={setNote} placeholder='Type, the field grows' />
      <View style={row}>
        <Button testID='grow-long' size='small' title='A long text' onPress={() => setNote(text(60))} />
        <Button testID='grow-clear' size='small' title='Clear' onPress={() => setNote('')} />
      </View>
      <TextField label='Uncontrolled, 1 to 8 lines' multiline minRows={1} placeholder='Grows by itself' />
    </>
  );
};

export const structureForms: Example[] = [
  { id: 'field-affix', title: 'TextField: prefix, suffix', render: AffixDemo },
  { id: 'field-grow', title: 'TextField multiline: grows with its text (minRows, maxRows)', render: GrowDemo },
];

// ---- media

const photo = (id: number) => `https://picsum.photos/id/${id}/400/400`;
const ImageListDemo = () => (
  <>
    <ImageList testID='imgs' images={[...samples, ...samples]} columns={3} gap={4} radius={6} />
    <T kind='caption'>Captions, 4:3, as many columns as fit</T>
    <ImageList
      testID='imgs-captions' minWidth={110} gap={8} aspectRatio={4 / 3} radius={8} captions='over'
      images={[{ src: photo(1015), caption: 'River' }, { src: photo(1016), caption: 'Canyon' }, { src: photo(1018), caption: 'Mountains' }, { src: photo(1019), caption: 'Sea' }]}
    />
    <ImageList images={[{ src: photo(1020), caption: 'Below the picture' }, { src: photo(1021), caption: 'A longer caption on two lines' }]} columns={2} gap={10} radius={8} />
  </>
);

const LazyDemo = () => {
  const [made, setMade] = createSignal(0);
  return (
    <>
      <T kind='caption' testID='lazy-made'>{() => `made: ${made()}`}</T>
      <View style={{ height: 260, overflow: 'hidden', ...frame }}>
        <ScrollView ref={(h) => (handles.lazy = h)} onScroll={lazyLoads} style={{ flex: 1 }}>
          <View style={{ padding: 12, gap: 12 }}>
            {Array.from({ length: 8 }, (_, i) => (
              <LazyLoad testID={`lazy-${i}`} height={110} margin={0} root={() => handles.lazy} onShow={() => setMade(made() + 1)} placeholder={<View style={{ flex: 1, borderRadius: 8, backgroundColor: col('separator') }} />}>
                <View testID={`lazy-${i}-content`} style={{ height: 110, borderRadius: 8, padding: 12, backgroundColor: colors[i % colors.length] }}>
                  <T style={{ fontWeight: '600', color: '#222222' }}>{`Part ${i + 1}`}</T>
                  <T style={{ fontSize: 13, color: '#444444' }}>Made when it came near what is visible of the scroll view.</T>
                </View>
              </LazyLoad>
            ))}
          </View>
        </ScrollView>
      </View>
    </>
  );
};

export const structureMedia: Example[] = [
  { id: 'image-list', title: 'ImageList: a grid of pictures, captions, preview', render: ImageListDemo },
  { id: 'lazy-load', title: 'LazyLoad: made when it comes near', render: LazyDemo },
];
