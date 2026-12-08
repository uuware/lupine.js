import { createSignal, Handle, Text, View } from 'lupine.native.core';
import { Button, col, Descriptions, T, Tag } from '../../index';
import { DataTable } from '../../table';
import type { Example } from '../types';
import { people } from './index';

/** wider than a phone: the name stays at the left while the rest scrolls sideways */
const FrozenTable = () => {
  let scroll: Handle | undefined;
  return (
    <>
      <DataTable<(typeof people)[number]>
        testID='frozen' rows={people.slice(0, 8)} frozen={1} selection='multi' scrollRef={(h) => (scroll = h)}
        columns={[
          { key: 'name', title: 'Name', sortable: true, width: 140 },
          { key: 'city', title: 'City', width: 120 },
          { key: 'age', title: 'Age', align: 'right', width: 80 },
          { key: 'score', title: 'Score', align: 'right', width: 100, format: (v) => v.toFixed(1) },
          { key: 'mail', title: 'Email', width: 220, value: (r) => `${r.name.split(' ')[0].toLowerCase()}@example.com` },
          { key: 'id', title: 'Number', align: 'right', width: 100 },
        ]}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button testID='frozen-right' size='small' title='Scroll to the right' onPress={() => scroll?.scrollTo({ x: 400, animated: true })} />
        <Button testID='frozen-left' size='small' title='Back' onPress={() => scroll?.scrollTo({ x: 0, animated: true })} />
      </View>
    </>
  );
};

interface Order {
  id: number;
  customer: string;
  total: number;
  status: 'paid' | 'open' | 'sent';
  items: string[];
}
const orders: Order[] = [
  { id: 1041, customer: 'Ada Lovelace', total: 129.5, status: 'paid', items: ['Strings, a set', 'Rosin'] },
  { id: 1042, customer: 'Alan Turing', total: 54, status: 'open', items: ['Shoulder rest'] },
  { id: 1043, customer: 'Grace Hopper', total: 860, status: 'sent', items: ['Bow', 'Case', 'Mute'] },
  { id: 1044, customer: 'Linus Torvalds', total: 12.9, status: 'paid', items: [] },
];
const tones = { paid: 'success', open: 'warning', sent: 'info' } as const;

const ExpandTable = () => {
  const [pressed, setPressed] = createSignal('');
  return (
    <>
      <DataTable<Order>
        testID='orders' rows={orders} expanded={[1043]} expandable={(o) => o.items.length > 0} onRowPress={(o) => setPressed(String(o.id))}
        expand={(o) => (
          <View style={{ gap: 8 }}>
            <Descriptions columns={2} labelWidth={70} items={[{ label: 'Order', value: `#${o.id}` }, { label: 'Items', value: String(o.items.length) }]} />
            {o.items.map((item) => <Text style={{ fontSize: 14, color: col('textSecondary') }}>{`· ${item}`}</Text>)}
          </View>
        )}
        columns={[
          { key: 'customer', title: 'Customer', sortable: true, minWidth: 110 },
          { key: 'total', title: 'Total', align: 'right', width: 90, sortable: true, format: (v) => `$${v.toFixed(2)}` },
          { key: 'status', title: 'State', width: 90, render: (o) => <Tag size='small' label={o.status} tone={tones[o.status]} /> },
        ]}
      />
      <T kind='caption' testID='orders-value'>{pressed}</T>
    </>
  );
};

interface Item {
  id: string;
  name: string;
  size: number;
  kind: string;
  items?: Item[];
}
const files: Item[] = [
  {
    id: 'src', name: 'src', size: 0, kind: 'folder',
    items: [
      { id: 'app', name: 'app.tsx', size: 12, kind: 'code' },
      { id: 'ui', name: 'ui', size: 0, kind: 'folder', items: [{ id: 'button', name: 'button.tsx', size: 4, kind: 'code' }, { id: 'card', name: 'card.tsx', size: 3, kind: 'code' }] },
    ],
  },
  { id: 'docs', name: 'docs', size: 0, kind: 'folder', items: [{ id: 'guide', name: 'guide.md', size: 20, kind: 'text' }] },
  { id: 'readme', name: 'README.md', size: 2, kind: 'text' },
];
const total = (i: Item): number => i.size + (i.items || []).reduce((sum, x) => sum + total(x), 0);

const TreeTable = () => (
  <DataTable<Item>
    testID='files' rows={files} open={['src']} childRows={(i) => i.items} search dense
    columns={[
      { key: 'name', title: 'Name', sortable: true, flex: 2, minWidth: 160 },
      { key: 'kind', title: 'Kind', width: 80, searchable: false },
      { key: 'size', title: 'Size', align: 'right', width: 80, sortable: true, searchable: false, value: total, format: (v) => `${v} kB` },
    ]}
  />
);

export const tableMore: Example[] = [
  { id: 'table-frozen', title: 'DataTable: a frozen column', render: FrozenTable },
  { id: 'table-expand', title: 'DataTable: rows that open', render: ExpandTable },
  { id: 'table-tree', title: 'DataTable: a tree', render: TreeTable },
];
