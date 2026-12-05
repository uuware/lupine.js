import { Child, For, gesture, List, MaybeSignal, ScrollView, Show, Spinner, Style, Text, TextInput, View, ViewStyle } from 'lupine.native.core';
import { Accessor, createMemo, createSignal, untrack } from 'lupine.core';
import { ActionSheet, CheckMark, col, Icon, isWide, Line, Paging, Str, t, theme, val } from '../index';
import { cellText, cellValue, ColumnLogic, columnWidths, filterRows, nextSort, pageOf, Sort, sortRows } from './logic';

export * from './logic';
import * as icons from 'lupine.core/icons';

export interface Column<R> extends ColumnLogic<R> {
  title: Str;
  width?: number;
  /** share of the width that is left, default 1 */
  flex?: number;
  minWidth?: number;
  align?: 'left' | 'center' | 'right';
  sortable?: boolean;
  /** values to choose from; true: those that occur */
  filter?: true | string[];
  format?: (value: any, row: R) => string;
  render?: (row: R) => Child;
}

export interface TableState {
  sort: Sort;
  query: string;
  filters: { [key: string]: string };
  page: number;
}

export interface DataTableProps<R> {
  columns: Column<R>[];
  rows: MaybeSignal<readonly R[]>;
  rowKey?: (row: R) => string | number;
  sort?: Sort;
  search?: boolean;
  pageSize?: number;
  /** The rows are one page that the app has loaded; onChange says which is wanted. */
  remote?: { total: MaybeSignal<number>; onChange: (state: TableState) => void };
  selection?: 'single' | 'multi';
  selected?: Accessor<ReadonlySet<string | number>>;
  onSelect?: (keys: Set<string | number>) => void;
  onRowPress?: (row: R) => void;
  loading?: MaybeSignal<boolean>;
  empty?: Str;
  striped?: boolean;
  dense?: boolean;
  /** height of the rows' area: it scrolls below the header, and only the visible rows exist */
  height?: MaybeSignal<number>;
  resizable?: boolean;
  toolbar?: Child;
  style?: Style<ViewStyle>;
  testID?: string;
}

const checkWidth = 44;

export const DataTable = <R,>(p: DataTableProps<R>) => {
  const id = p.testID || 'table';
  const rowHeight = p.dense ? 34 : 44;
  const keyOf = p.rowKey ?? ((row: any) => row.id ?? row);
  const [state, setState] = createSignal<TableState>({ sort: p.sort ?? null, query: '', filters: {}, page: 1 });
  const change = (part: Partial<TableState>) => {
    setState({ ...state(), page: 1, ...part });
    p.remote?.onChange(state());
  };
  const all = () => val(p.rows);
  const found = createMemo(() => (p.remote ? all() : sortRows(filterRows(all(), p.columns, state().query, state().filters), p.columns, state().sort)));
  const total = () => (p.remote ? val(p.remote.total) : found().length);
  const paging = createMemo(() => pageOf(total(), state().page, p.pageSize ?? 0));
  const shown = createMemo(() => (p.remote ? found() : found().slice(paging().from, paging().to)));

  const [ownSelected, setOwnSelected] = createSignal<ReadonlySet<string | number>>(new Set());
  const selected = p.selected ?? ownSelected;
  const select = (keys: Set<string | number>) => {
    setOwnSelected(keys);
    p.onSelect?.(keys);
  };
  const toggle = (key: string | number) => {
    const next = new Set(p.selection === 'multi' ? selected() : []);
    selected().has(key) ? next.delete(key) : next.add(key);
    select(next);
  };
  const selectedOfPage = () => shown().filter((r) => selected().has(keyOf(r))).length;
  const toggleAll = () => {
    const on = selectedOfPage() < shown().length;
    const next = new Set(selected());
    for (const r of shown()) on ? next.add(keyOf(r)) : next.delete(keyOf(r));
    select(next);
  };

  // widths: shared out, or as the user has dragged them
  const [width, setWidth] = createSignal(0);
  const [dragged, setDragged] = createSignal<{ [key: string]: number }>({});
  const space = p.selection ? checkWidth : 0;
  const widths = createMemo(() => columnWidths(p.columns.map((c) => ({ ...c, width: dragged()[c.key] ?? c.width })), width() - space));
  const contentWidth = () => Math.max(width(), space + widths().reduce((a, b) => a + b, 0));

  const pickFilter = async (c: Column<R>) => {
    const values = c.filter === true ? [...new Set(all().map((r) => cellText(cellValue(r, c))))].filter(Boolean).sort() : c.filter!;
    const value = await ActionSheet.select({ title: val(c.title), selected: state().filters[c.key] ?? '', options: [{ label: '—', value: '' }, ...values.map((v) => ({ label: v, value: v }))] });
    if (value === null) return;
    const { [c.key]: _, ...others } = state().filters;
    change({ filters: value ? { ...others, [c.key]: value } : others });
  };

  const head = (c: Column<R>, i: number) => {
    const dir = () => (state().sort?.key === c.key ? state().sort!.dir : null);
    let from = 0;
    return (
      <View style={{ width: () => widths()[i], flexDirection: 'row', alignItems: 'center' }}>
        <View
          testID={`${id}-sort-${c.key}`} feedback={!!c.sortable} onPress={() => c.sortable && change({ sort: nextSort(state().sort, c.key) })}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 3, height: 38, paddingLeft: 12, paddingRight: c.filter ? 2 : 10, justifyContent: c.align === 'right' ? 'flex-end' : c.align === 'center' ? 'center' : 'flex-start' }}
        >
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, fontWeight: '600', color: () => theme().c[dir() ? 'text' : 'textSecondary'] }}>{c.title}</Text>
          {c.sortable && <Icon name={() => (dir() === 'asc' ? icons.chevronUp : dir() === 'desc' ? icons.chevronDown : icons.sort)} size={13} color={() => theme().c[dir() ? 'primary' : 'textDisabled']} />}
        </View>
        {c.filter && (
          <View testID={`${id}-filter-${c.key}`} onPress={() => pickFilter(c)} style={{ width: 26, height: 38, marginRight: 6, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icons.filter} size={14} color={() => theme().c[c.key in state().filters ? 'primary' : 'textDisabled']} />
          </View>
        )}
        {p.resizable !== false && (
          <View
            testID={`${id}-resize-${c.key}`} grabTouches
            onTouch={gesture({ slop: 0, onStart: () => (from = widths()[i]), onPan: (g) => setDragged((d) => ({ ...d, [c.key]: Math.max(48, Math.round(from + g.dx)) })) })}
            style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 14, alignItems: 'flex-end', justifyContent: 'center' }}
          >
            <View style={{ width: 1, height: 18, backgroundColor: col('border') }} />
          </View>
        )}
      </View>
    );
  };

  const cell = (row: R, c: Column<R>, i: number) => (
    <View style={{ width: () => widths()[i], height: rowHeight, paddingHorizontal: 12, justifyContent: 'center', overflow: 'hidden', alignItems: c.align === 'right' ? 'flex-end' : c.align === 'center' ? 'center' : 'stretch' }}>
      {c.render ? c.render(row) : <Text numberOfLines={1} style={{ fontSize: 14, color: col('text') }}>{c.format ? c.format(cellValue(row, c), row) : cellText(cellValue(row, c))}</Text>}
    </View>
  );

  const rowView = (row: R, index: Accessor<number>) => {
    const key = keyOf(row);
    const on = () => selected().has(key);
    return (
      <View
        testID={`${id}-row-${key}`}
        onPress={p.selection || p.onRowPress ? () => ((p.selection && !p.onRowPress) || p.selection === 'single' ? (toggle(key), p.onRowPress?.(row)) : p.onRowPress?.(row)) : undefined}
        style={{ flexDirection: 'row', height: rowHeight, backgroundColor: () => (on() ? theme().c.selected : p.striped !== false && index() % 2 ? theme().c.rowAlt : theme().c.bgElevated) }}
      >
        {p.selection && (
          <View testID={`${id}-check-${key}`} feedback={false} onPress={() => toggle(key)} style={{ width: checkWidth, alignItems: 'center', justifyContent: 'center' }}>
            <CheckMark state={() => (on() ? 'on' : 'off')} round={p.selection === 'single'} />
          </View>
        )}
        {p.columns.map((c, i) => cell(row, c, i))}
        <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: col('separator') }} />
      </View>
    );
  };

  const nothing = (
    <View testID={`${id}-empty`} style={{ paddingVertical: 34, width: () => width(), alignItems: 'center' }}>
      {() => (val(p.loading) ? <Spinner /> : <Text style={{ fontSize: 14, color: col('textTertiary') }}>{p.empty ?? (() => (state().query ? t('ln.noMatch', 'Nothing found') : t('ln.empty', 'Nothing here')))}</Text>)}
    </View>
  );

  return (
    <View testID={p.testID} style={{ gap: 10, ...p.style }}>
      {(p.search || p.toolbar) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {p.search && (
            <View style={{ flex: 1, height: 36, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: col('inputBorder'), backgroundColor: col('inputBg') }}>
              <Icon name={icons.search} size={16} color={col('textTertiary')} />
              <TextInput bare value={() => state().query} onChangeText={(query) => change({ query })} placeholder={() => t('ln.search', 'Search')} placeholderColor={col('textTertiary')} testID={`${id}-search`} style={{ flex: 1, fontSize: 15, color: col('inputText'), backgroundColor: col('inputBg') }} />
            </View>
          )}
          {p.toolbar}
        </View>
      )}
      <View onLayout={(l) => setWidth(Math.max(0, l.width - 2))} style={{ borderRadius: 10, borderWidth: 1, borderColor: col('separator'), overflow: 'hidden', backgroundColor: col('bgElevated') }}>
        <ScrollView horizontal testID={`${id}-scroll`}>
          <View style={{ width: contentWidth }}>
            <View style={{ flexDirection: 'row', height: 38, backgroundColor: col('hover') }}>
              {p.selection && (
                <View testID={`${id}-check-all`} feedback={false} onPress={() => p.selection === 'multi' && toggleAll()} style={{ width: checkWidth, alignItems: 'center', justifyContent: 'center' }}>
                  {p.selection === 'multi' && <CheckMark state={() => (selectedOfPage() === 0 ? 'off' : selectedOfPage() === shown().length ? 'on' : 'part')} />}
                </View>
              )}
              {p.columns.map(head)}
            </View>
            <Line />
            {p.height === undefined ? (
              <>
                <For each={shown}>{rowView}</For>
                <Show when={() => !shown().length}>{nothing}</Show>
              </>
            ) : (
              <List items={shown} itemHeight={rowHeight} empty={nothing} style={{ height: p.height }} testID={`${id}-body`}>{rowView}</List>
            )}
          </View>
        </ScrollView>
        {() => val(p.loading) && shown().length > 0 && (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: theme().mode === 'dark' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.55)' }}><Spinner /></View>
        )}
      </View>
      {p.pageSize !== undefined && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text testID={`${id}-count`} style={{ fontSize: 13, color: col('textSecondary') }}>{() => (total() ? `${paging().from + 1}–${paging().to} / ${total()}` : '0')}</Text>
          {() => {
            const wide = isWide();
            return untrack(() => <Paging page={() => paging().page} pages={() => paging().pages} onChange={(page) => change({ page })} compact={!wide} testID={`${id}-page`} />);
          }}
        </View>
      )}
    </View>
  );
};
