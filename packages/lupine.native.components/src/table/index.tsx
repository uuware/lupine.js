import { Child, For, gesture, Handle, List, MaybeSignal, ScrollView, Show, Spinner, Style, Text, TextInput, View, ViewStyle } from 'lupine.native.core';
import { Accessor, createMemo, createSignal, untrack } from 'lupine.core';
import { ActionSheet, CheckMark, col, Icon, isWide, Line, Paging, Str, t, theme, val } from '../index';
import { cellText, cellValue, ColumnLogic, columnWidths, filterRows, nextSort, pageOf, RowKey, Sort, sortRows, TreeEntry, treeRows } from './logic';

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
  /** rows on a page (pageSize, or the one chosen of pageSizes) */
  pageSize: number;
}

export interface DataTableProps<R> {
  columns: Column<R>[];
  rows: MaybeSignal<readonly R[]>;
  rowKey?: (row: R) => string | number;
  sort?: Sort;
  search?: boolean;
  pageSize?: number;
  /** how many rows a page may have, to choose under the table (20 / page); pageSize is the first one */
  pageSizes?: number[];
  /** a box under the table to go to a page by its number */
  jump?: boolean;
  /** the paging under the table as 3 / 20 (a narrow place), whatever the width of the window */
  compactPaging?: boolean;
  /** The rows are one page that the app has loaded; onChange says which is wanted. */
  remote?: { total: MaybeSignal<number>; onChange: (state: TableState) => void };
  /** the sort, search, filters, page or page size changed (also without remote: to keep them) */
  onChange?: (state: TableState) => void;
  /** the row that is open elsewhere (shown as selected, without check boxes) */
  active?: Accessor<RowKey | null | undefined>;
  selection?: 'single' | 'multi';
  selected?: Accessor<ReadonlySet<string | number>>;
  onSelect?: (keys: Set<string | number>) => void;
  onRowPress?: (row: R) => void;
  loading?: MaybeSignal<boolean>;
  empty?: Str;
  striped?: boolean;
  dense?: boolean;
  /** height of the rows' area: it scrolls below the header, and only the visible rows exist (rows of one height);
   * without it, a row is as high as its cells need (at least the usual height) */
  height?: MaybeSignal<number>;
  resizable?: boolean;
  toolbar?: Child;
  /** the first n columns (and the check boxes) stay while the others scroll sideways */
  frozen?: number;
  /** a part under a row, opened with the arrow at its start (rows of one height: with height, they are all made) */
  expand?: (row: R) => Child;
  /** the rows that can be opened, default all */
  expandable?: (row: R) => boolean;
  /** the keys of the rows that are opened at the start */
  expanded?: RowKey[];
  /** the rows below a row: a tree; the first column shows the level and a toggle. Sorting is within each level, a search shows the rows that match and those above them */
  childRows?: (row: R) => readonly R[] | undefined;
  /** the keys of the rows of the tree that are open at the start */
  open?: RowKey[];
  /** the view that scrolls sideways (scrollTo({ x })) */
  scrollRef?: (h: Handle) => void;
  style?: Style<ViewStyle>;
  testID?: string;
}

const checkWidth = 44;
const expandWidth = 36;
const indent = 18;
const flip = (set: ReadonlySet<RowKey>, key: RowKey) => {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
};

export const DataTable = <R,>(p: DataTableProps<R>) => {
  const id = p.testID || 'table';
  const rowHeight = p.dense ? 34 : 44;
  const keyOf = p.rowKey ?? ((row: any) => row.id ?? row);
  const [state, setState] = createSignal<TableState>({ sort: p.sort ?? null, query: '', filters: {}, page: 1, pageSize: p.pageSize ?? p.pageSizes?.[0] ?? 0 });
  const change = (part: Partial<TableState>) => {
    setState({ ...state(), page: 1, ...part });
    p.remote?.onChange(state());
    p.onChange?.(state());
  };
  // rows of one height only where the rows are made as they are scrolled to
  const fixed = p.height !== undefined && !p.expand;
  const all = () => val(p.rows);
  const [openKeys, setOpenKeys] = createSignal<ReadonlySet<RowKey>>(new Set(p.open ?? []));
  const [expanded, setExpanded] = createSignal<ReadonlySet<RowKey>>(new Set(p.expanded ?? []));
  // the same entry for a row that stays as it was: For keeps its view
  let made = new Map<RowKey, TreeEntry<R>>();
  const keep = (list: TreeEntry<R>[]) => {
    const next = new Map<RowKey, TreeEntry<R>>();
    const out = list.map((e) => {
      const old = made.get(e.key);
      const same = old && old.row === e.row && old.depth === e.depth && old.kids === e.kids && old.open === e.open ? old : e;
      next.set(e.key, same);
      return same;
    });
    made = next;
    return out;
  };
  const found = createMemo(() => {
    const { query, filters, sort } = state();
    if (p.childRows) {
      const searching = !p.remote && (query.trim() !== '' || Object.keys(filters).length > 0);
      return keep(treeRows(all(), {
        childRows: p.childRows, keyOf, open: openKeys(),
        arrange: p.remote ? undefined : (rows) => sortRows(rows, p.columns, sort),
        match: searching ? (row) => filterRows([row], p.columns, query, filters).length > 0 : undefined,
      }));
    }
    const rows = p.remote ? all() : sortRows(filterRows(all(), p.columns, query, filters), p.columns, sort);
    return keep(rows.map((row) => ({ row, key: keyOf(row), depth: 0, kids: false, open: false })));
  });
  const total = () => (p.remote ? val(p.remote.total) : found().length);
  const paging = createMemo(() => pageOf(total(), state().page, state().pageSize));
  const shown = createMemo(() => (p.remote ? found() : found().slice(paging().from, paging().to)));
  // one page and nothing to choose: no paging (made again only when this changes, not at each page)
  const pagingShown = createMemo(() => paging().pages > 1 || (!!p.pageSizes && total() > Math.min(...p.pageSizes)));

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
  const selectedOfPage = () => shown().filter((e) => selected().has(e.key)).length;
  const toggleAll = () => {
    const on = selectedOfPage() < shown().length;
    const next = new Set(selected());
    for (const e of shown()) on ? next.add(e.key) : next.delete(e.key);
    select(next);
  };

  // widths: shared out, or as the user has dragged them
  const [width, setWidth] = createSignal(0);
  const [dragged, setDragged] = createSignal<{ [key: string]: number }>({});
  const space = (p.selection ? checkWidth : 0) + (p.expand ? expandWidth : 0);
  const widths = createMemo(() => columnWidths(p.columns.map((c) => ({ ...c, width: dragged()[c.key] ?? c.width })), width() - space));
  const contentWidth = () => Math.max(width(), space + widths().reduce((a, b) => a + b, 0));
  // the frozen part: moved along with the scrolling, above the others
  const frozen = Math.min(p.frozen ?? 0, p.columns.length);
  const [scrollX, setScrollX] = createSignal(0);
  const lead = (bg: () => string, children: Child) =>
    frozen > 0 || space > 0 ? (
      <View style={{ flexDirection: 'row', ...(frozen > 0 ? { translateX: scrollX, zIndex: 1, backgroundColor: bg } : null) }}>
        {children}
        {frozen > 0 && <View pointerEvents='none' style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 1, backgroundColor: col('border'), opacity: () => (scrollX() > 0 ? 1 : 0) }} />}
      </View>
    ) : (
      children
    );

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
          {c.sortable && <Icon name={() => (dir() === 'asc' ? icons.chevronUp : dir() === 'desc' ? icons.chevronDown : icons.arrowUpDown)} size={13} color={() => theme().c[dir() ? 'primary' : 'textDisabled']} />}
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

  const content = (row: R, c: Column<R>) => (c.render ? c.render(row) : <Text numberOfLines={1} style={{ fontSize: 14, color: col('text') }}>{c.format ? c.format(cellValue(row, c), row) : cellText(cellValue(row, c))}</Text>);
  const cell = (e: TreeEntry<R>, c: Column<R>, i: number) =>
    p.childRows && i === 0 ? (
      <View style={{ width: () => widths()[i], ...(fixed ? { height: rowHeight } : { minHeight: rowHeight }), paddingLeft: 6 + e.depth * indent, paddingRight: 12, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' }}>
        {e.kids ? (
          <View testID={`${id}-toggle-${e.key}`} feedback={false} onPress={() => setOpenKeys(flip(openKeys(), e.key))} style={{ width: 24, height: rowHeight, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={e.open ? icons.chevronDown : icons.chevronRight} size={15} color={col('textSecondary')} />
          </View>
        ) : (
          <View style={{ width: 24 }} />
        )}
        <View style={{ flex: 1, alignItems: c.align === 'right' ? 'flex-end' : c.align === 'center' ? 'center' : 'stretch' }}>{content(e.row, c)}</View>
      </View>
    ) : (
      <View style={{ width: () => widths()[i], ...(fixed ? { height: rowHeight } : { minHeight: rowHeight, paddingVertical: 4 }), paddingHorizontal: 12, justifyContent: 'center', overflow: 'hidden', alignItems: c.align === 'right' ? 'flex-end' : c.align === 'center' ? 'center' : 'stretch' }}>
        {content(e.row, c)}
      </View>
    );

  const rowView = (e: TreeEntry<R>, index: Accessor<number>) => {
    const { row, key } = e;
    const on = () => selected().has(key);
    const bg = () => (on() || (p.active && p.active() === key) ? theme().c.selected : p.striped !== false && index() % 2 ? theme().c.rowAlt : theme().c.bgElevated);
    const opens = !!p.expand && (p.expandable?.(row) ?? true);
    const open = () => expanded().has(key);
    return (
      <View style={{ backgroundColor: bg }}>
        <View
          testID={`${id}-row-${key}`}
          onPress={
            p.selection || p.onRowPress
              ? () => ((p.selection && !p.onRowPress) || p.selection === 'single' ? (toggle(key), p.onRowPress?.(row)) : p.onRowPress?.(row))
              : opens
                ? () => setExpanded(flip(expanded(), key))
                : undefined
          }
          style={{ flexDirection: 'row', ...(fixed ? { height: rowHeight } : { minHeight: rowHeight }) }}
        >
          {lead(bg, [
            p.selection && (
              <View testID={`${id}-check-${key}`} feedback={false} onPress={() => toggle(key)} style={{ width: checkWidth, alignItems: 'center', justifyContent: 'center' }}>
                <CheckMark state={() => (on() ? 'on' : 'off')} round={p.selection === 'single'} />
              </View>
            ),
            p.expand && (
              <View testID={opens ? `${id}-expand-${key}` : undefined} feedback={false} onPress={opens ? () => setExpanded(flip(expanded(), key)) : undefined} style={{ width: expandWidth, alignItems: 'center', justifyContent: 'center' }}>
                {opens && <Icon name={() => (open() ? icons.chevronDown : icons.chevronRight)} size={16} color={col('textSecondary')} />}
              </View>
            ),
            p.columns.slice(0, frozen).map((c, i) => cell(e, c, i)),
          ])}
          {p.columns.slice(frozen).map((c, i) => cell(e, c, i + frozen))}
        </View>
        {opens && (
          <Show when={open}>
            <View testID={`${id}-detail-${key}`} style={{ width, translateX: scrollX, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: col('separator') }}>{p.expand!(row)}</View>
          </Show>
        )}
        <View pointerEvents='none' style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: col('separator') }} />
      </View>
    );
  };

  const nothing = (
    <View testID={`${id}-empty`} style={{ paddingVertical: 34, width: () => width(), translateX: scrollX, alignItems: 'center' }}>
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
        <ScrollView horizontal ref={p.scrollRef} testID={`${id}-scroll`} onScroll={frozen > 0 || p.expand ? (s) => setScrollX(Math.max(0, s.x)) : undefined}>
          <View style={{ width: contentWidth }}>
            <View style={{ flexDirection: 'row', height: 38, backgroundColor: col('hover') }}>
              {lead(col('hover'), [
                p.selection && (
                  <View testID={`${id}-check-all`} feedback={false} onPress={() => p.selection === 'multi' && toggleAll()} style={{ width: checkWidth, alignItems: 'center', justifyContent: 'center' }}>
                    {p.selection === 'multi' && <CheckMark state={() => (selectedOfPage() === 0 ? 'off' : selectedOfPage() === shown().length ? 'on' : 'part')} />}
                  </View>
                ),
                p.expand && <View style={{ width: expandWidth }} />,
                p.columns.slice(0, frozen).map(head),
              ])}
              {p.columns.slice(frozen).map((c, i) => head(c, i + frozen))}
            </View>
            <Line />
            {p.height === undefined ? (
              <>
                <For each={shown}>{rowView}</For>
                <Show when={() => !shown().length}>{nothing}</Show>
              </>
            ) : p.expand ? (
              <ScrollView style={{ height: p.height }} testID={`${id}-body`}>
                <For each={shown}>{rowView}</For>
                <Show when={() => !shown().length}>{nothing}</Show>
              </ScrollView>
            ) : (
              <List items={shown} itemHeight={rowHeight} empty={nothing} style={{ height: p.height }} testID={`${id}-body`}>{rowView}</List>
            )}
          </View>
        </ScrollView>
        {() => val(p.loading) && shown().length > 0 && (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: theme().mode === 'dark' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.55)' }}><Spinner /></View>
        )}
      </View>
      {(p.pageSize !== undefined || p.pageSizes) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text testID={`${id}-count`} style={{ fontSize: 13, color: col('textSecondary') }}>{() => (total() ? `${paging().from + 1}–${paging().to} / ${total()}` : '0')}</Text>
          {() => {
            const wide = isWide() && !p.compactPaging;
            const shown = pagingShown();
            return untrack(() =>
              shown ? (
                <Paging
                  page={() => paging().page} pages={() => paging().pages} onChange={(page) => change({ page })} compact={!wide} testID={`${id}-page`}
                  {...(p.pageSizes ? { size: () => state().pageSize, sizes: p.pageSizes, onSize: (pageSize: number) => change({ pageSize }) } : null)} jump={p.jump}
                />
              ) : null,
            );
          }}
        </View>
      )}
    </View>
  );
};
