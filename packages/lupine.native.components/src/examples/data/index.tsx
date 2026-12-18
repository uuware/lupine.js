import { createSignal, Show, View } from 'lupine.native.core';
import { Button, col, Descriptions, Icon, MapView, Paging, Statistic, T, Toast, Tree, TreeNode, YouTubePlayer } from '../../index';
import { Barcode, QRCode } from '../../qrcode';
import { DataTable } from '../../table';
import type { Example } from '../types';
import { documents } from './markdown';
import * as icons from 'lupine.core/icons';

const PagingDemo = () => {
  const [page, setPage] = createSignal(4);
  const [size, setSize] = createSignal(10);
  return (
    <>
      <Paging testID='paging' page={page} pages={() => 20} onChange={setPage} />
      <Paging compact page={page} pages={() => 20} onChange={setPage} />
      <Paging testID='paged' page={page} pages={() => Math.ceil(200 / size())} onChange={setPage} size={size} sizes={[10, 20, 50]} jump onSize={(n) => (setSize(n), setPage(1))} />
      <T kind='caption' testID='paging-value'>{() => `${page()} (${size()})`}</T>
    </>
  );
};

const DescriptionsDemo = () => (
  <>
    <Descriptions title='Order 1042' items={[{ label: 'Customer', value: 'Ada Lovelace' }, { label: 'Date', value: '2026-11-30' }, { label: 'Status', value: <View style={{ flexDirection: 'row', gap: 6 }}><Icon name={icons.circleCheck} size={18} color={col('success')} /><T>Paid</T></View> }]} />
    <Descriptions bordered columns={2} labelWidth={72} items={[{ label: 'Width', value: '20 cm' }, { label: 'Height', value: '35 cm' }, { label: 'Material', value: 'Spruce and maple', span: 2 }]} />
  </>
);

const StatisticDemo = () => {
  const [visits, setVisits] = createSignal(12840);
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24 }}>
        <Statistic testID='stat' title='Visits' icon={icons.eye} value={visits} trend={8.2} animate={500} />
        <Statistic title='Revenue' prefix='$' decimals={2} value={5231.5} trend={-2.4} />
        <Statistic title='Free' value={73} suffix=' %' color={col('success')} />
      </View>
      <Button testID='stat-more' title='+ 1000' size='small' style={{ alignSelf: 'flex-start' }} onPress={() => setVisits(visits() + 1000)} />
    </>
  );
};

const nodes: TreeNode[] = [
  { key: 'src', label: 'src', icon: icons.folder, items: [{ key: 'app', label: 'app.tsx', icon: icons.file }, { key: 'ui', label: 'ui', icon: icons.folder, items: [{ key: 'button', label: 'button.tsx', icon: icons.file }, { key: 'card', label: 'card.tsx', icon: icons.file }] }] },
  { key: 'remote', label: 'loaded when opened', icon: icons.folder },
  { key: 'readme', label: 'README.md', icon: icons.file },
];
const TreeDemo = () => {
  const [checked, setChecked] = createSignal<ReadonlySet<string>>(new Set(['card']));
  return (
    <>
      <Tree
        testID='tree' items={nodes} open={['src', 'ui']} checked={checked} onCheck={setChecked} onSelect={(n) => Toast.info(n.label)}
        canLoad={(n) => n.key === 'remote'} load={async () => (await new Promise((done) => setTimeout(() => done(0), 300)), [{ key: 'late', label: 'late.txt', icon: icons.file }])}
      />
      <T kind='caption' testID='tree-value'>{() => [...checked()].sort().join(' ')}</T>
    </>
  );
};

interface Person {
  id: number;
  name: string;
  city: string;
  age: number;
  score: number;
}
const first = ['Ada', 'Alan', 'Grace', 'Linus', 'Barbara', 'Ken', 'Margaret', 'Dennis', 'Radia', 'Tim'];
const last = ['Lovelace', 'Turing', 'Hopper', 'Liskov', 'Thompson', 'Hamilton', 'Ritchie', 'Perlman'];
const cities = ['London', 'Paris', 'Tokyo', 'New York', 'Berlin'];
export const people: Person[] = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, name: `${first[(i * 7) % 10]} ${last[(i * 3) % 8]}`, city: cities[(i * 11 + Math.floor(i / 10)) % 5], age: 20 + ((i * 13) % 50), score: ((i * 37) % 1000) / 10 }));

const TableDemo = () => {
  const [selected, setSelected] = createSignal('');
  return (
    <>
      <DataTable<Person>
        testID='people' rows={people} search pageSize={6} selection='multi' onSelect={(s) => setSelected([...s].join(' '))}
        columns={[
          { key: 'name', title: 'Name', sortable: true, flex: 2, minWidth: 130 },
          { key: 'city', title: 'City', sortable: true, filter: true, minWidth: 110 },
          { key: 'age', title: 'Age', sortable: true, align: 'right', width: 70, searchable: false },
          { key: 'score', title: 'Score', sortable: true, align: 'right', width: 90, searchable: false, format: (v) => v.toFixed(1) },
        ]}
      />
      <T kind='caption' testID='people-value'>{selected}</T>
    </>
  );
};
const LongTable = () => (
  <DataTable<Person>
    testID='long' rows={people} height={220} dense
    columns={[
      { key: 'id', title: '#', sortable: true, width: 60, align: 'right' },
      { key: 'name', title: 'Name', sortable: true, width: 170 },
      { key: 'city', title: 'City', sortable: true, width: 110 },
      { key: 'age', title: 'Age', sortable: true, width: 80, align: 'right' },
      { key: 'score', title: 'Score', width: 180, render: (r) => <View style={{ height: 8, borderRadius: 4, backgroundColor: col('separator') }}><View style={{ height: 8, borderRadius: 4, width: `${r.score}%`, backgroundColor: col('primary') }} /></View> },
    ]}
  />
);

const CodesDemo = () => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
    <QRCode testID='qr' value='https://uuware.com/' size={150} />
    <QRCode value='Grüße aus Zürich, 你好' size={120} color='#16294a' radius={0.5} ecLevel='H' />
    <Barcode testID='barcode' value='LUPINE-2026' module={1.5} />
  </View>
);

/** pages of other sites: shown when they are asked for (the tests don't open them) */
const Embeds = () => {
  const [video, setVideo] = createSignal(false);
  const [map, setMap] = createSignal(false);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Button testID='show-video' size='small' title='YouTubePlayer' selected={video} onPress={() => setVideo(!video())} />
        <Button testID='show-map' size='small' title='MapView' selected={map} onPress={() => setMap(!map())} />
      </View>
      <Show when={video}>
        <YouTubePlayer src='https://www.youtube.com/watch?v=aqz-KE-bpKQ' />
      </Show>
      <Show when={map}>
        <MapView lat={-36.8485} lng={174.7633} zoom={12} height={260} />
      </Show>
    </>
  );
};

export const data: Example[] = [
  { id: 'paging', title: 'Paging', render: PagingDemo },
  { id: 'statistic', title: 'Statistic', render: StatisticDemo },
  { id: 'descriptions', title: 'Descriptions', render: DescriptionsDemo },
  { id: 'nodes', title: 'Tree', render: TreeDemo },
  { id: 'people', title: 'DataTable: 1000 rows, search, filter, pages', render: TableDemo },
  { id: 'long', title: 'DataTable: 1000 rows to scroll', render: LongTable },
  { id: 'codes', title: 'QRCode, Barcode', render: CodesDemo },
  { id: 'embeds', title: 'YouTubePlayer, MapView', render: Embeds },
  ...documents,
];

