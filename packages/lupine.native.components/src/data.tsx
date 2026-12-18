import { Child, createTween, Easing, For, MaybeSignal, Text, TextInput, View } from 'lupine.native.core';
import { createMemo, createSignal, untrack } from 'lupine.core';
import { t } from './i18n';
import { ActionSheet } from './overlay';
import { checkState, flattenTree, pageNumbers, toggleChecked, toggleOpen, TreeNode } from './nav-logic';
import { col, theme } from './theme';
import { Color, Icon, Str, val } from './ui';
import * as icons from 'lupine.core/icons';
import type { IconDef, IconName } from './icons';

/**
 * Page numbers with arrows; narrow: 3 / 20.
 * size, sizes and onSize: how many on a page can be chosen (20 / page; a sheet with sizes).
 * jump: a box for the number of a page to go to (Go to page [ ]), default false.
 */
export const Paging = (p: {
  page: () => number; pages: () => number; onChange: (page: number) => void; compact?: boolean;
  size?: () => number; sizes?: number[]; onSize?: (size: number) => void; jump?: boolean; testID?: string;
}) => {
  const id = p.testID || 'page';
  const arrow = (icon: IconDef, step: number, testID: string) => {
    const off = () => p.page() + step < 1 || p.page() + step > p.pages();
    return (
      <View testID={testID} onPress={() => !off() && p.onChange(p.page() + step)} style={{ width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', opacity: () => (off() ? 0.3 : 1) }}>
        <Icon name={icon} size={18} color={col('textSecondary')} />
      </View>
    );
  };
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      {arrow(icons.chevronLeft, -1, `${id}-previous`)}
      {p.compact ? (
        <Text style={{ fontSize: 14, color: col('text'), paddingHorizontal: 6 }}>{() => `${p.page()} / ${p.pages()}`}</Text>
      ) : (
        () =>
          pageNumbers(p.page(), p.pages()).map((n) =>
            n === 0 ? (
              <Text style={{ width: 20, textAlign: 'center', fontSize: 14, color: col('textTertiary') }}>…</Text>
            ) : (
              <View
                testID={`${id}-${n}`} onPress={() => p.onChange(n)}
                style={{ minWidth: 32, height: 32, paddingHorizontal: 6, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: n === p.page() ? col('primary') : 'transparent' }}
              >
                <Text style={{ fontSize: 14, fontWeight: n === p.page() ? '600' : 'normal', color: col(n === p.page() ? 'onPrimary' : 'text') }}>{n}</Text>
              </View>
            )
          )
      )}
      {arrow(icons.chevronRight, 1, `${id}-next`)}
      {p.size && p.sizes && p.onSize && (
        <View
          testID={`${id}-size`}
          onPress={() => {
            const sizes = p.sizes!;
            void ActionSheet.select({ options: sizes.map(perPage), selected: sizes.indexOf(p.size!()) }).then((i) => i >= 0 && p.onSize!(sizes[i]));
          }}
          style={{ height: 32, paddingHorizontal: 8, marginLeft: 6, borderRadius: 8, borderWidth: 1, borderColor: col('border'), justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 14, color: col('text') }}>{() => perPage(p.size!())}</Text>
        </View>
      )}
      {p.jump && <Jump pages={p.pages} onChange={p.onChange} testID={`${id}-jump`} />}
    </View>
  );
};
// Go to page [ ]: a number of a page; another one goes to the nearest page
const Jump = (p: { pages: () => number; onChange: (page: number) => void; testID: string }) => {
  const [text, setText] = createSignal('');
  const go = () => {
    const typed = untrack(text).trim();
    if (!typed) return;
    setText('');
    const n = Math.round(Number(typed));
    if (Number.isFinite(n)) p.onChange(Math.min(Math.max(1, n), p.pages()));
  };
  const words = (key: string, english: string) => {
    const s = t(key, english);
    return s ? <Text style={{ fontSize: 14, color: col('textSecondary') }}>{s}</Text> : null;
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 8 }}>
      {words('ln.goTo', 'Go to page')}
      <TextInput
        bare testID={p.testID} keyboardType='number' returnKey='go' value={text} onChangeText={setText} onSubmit={go} onBlur={go}
        style={{ width: 48, height: 32, paddingHorizontal: 6, borderRadius: 8, borderWidth: 1, borderColor: col('border'), fontSize: 14, textAlign: 'center', color: col('inputText'), backgroundColor: col('inputBg') }}
      />
      {words('ln.goToEnd', '')}
    </View>
  );
};
const perPage = (n: number) => t('ln.perPage', '{n} / page', { n });

/** Names and values in one or more columns. */
export const Descriptions = (p: { items: { label: Str; value: Str | Child; span?: number }[]; columns?: MaybeSignal<number>; title?: Str; labelWidth?: number; bordered?: boolean; testID?: string }) => {
  const columns = () => (p.columns === undefined ? 1 : val(p.columns));
  const line = () => (p.bordered ? 1 : 0);
  return (
    <View testID={p.testID}>
      {p.title && <Text style={{ fontSize: 16, fontWeight: '600', color: col('text'), marginBottom: 10 }}>{p.title}</Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: line(), borderLeftWidth: line(), borderColor: col('separator') }}>
        {p.items.map(({ label, value, span = 1 }) => (
          <View style={{ width: () => `${(100 / columns()) * Math.min(span, columns())}%`, flexDirection: 'row', borderRightWidth: line(), borderBottomWidth: line(), borderColor: col('separator') }}>
            <View style={{ width: p.labelWidth ?? 110, paddingVertical: 8, paddingHorizontal: p.bordered ? 10 : 0, backgroundColor: p.bordered ? col('rowAlt') : 'transparent' }}>
              <Text style={{ fontSize: 14, color: col('textSecondary') }}>{label}</Text>
            </View>
            <View style={{ flex: 1, paddingVertical: 8, paddingHorizontal: p.bordered ? 10 : 6 }}>
              {typeof value === 'string' || typeof value === 'function' ? <Text style={{ fontSize: 14, color: col('text') }}>{value as Str}</Text> : value}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

/** 1234567.891 -> 1,234,567.89 */
const fixed = (v: number, decimals = 0) => {
  const [i, d] = Math.abs(v).toFixed(decimals).split('.');
  return (v < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : '');
};

/** A number with its name; trend: up or down in percent. animate: milliseconds to count from the last value. */
export const Statistic = (p: { title: Str; value: MaybeSignal<number>; decimals?: number; prefix?: string; suffix?: string; trend?: MaybeSignal<number>; icon?: IconName; color?: Color; animate?: number; testID?: string }) => {
  const shown = createTween(() => val(p.value), { duration: p.animate ?? 0, easing: Easing.easeOut });
  const trend = () => val(p.trend) ?? 0;
  const trendColor = () => theme().c[trend() < 0 ? 'error' : 'success'];
  return (
    <View testID={p.testID} style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {p.icon && <Icon name={p.icon} size={16} color={col('textSecondary')} />}
        <Text numberOfLines={1} style={{ fontSize: 13, color: col('textSecondary') }}>{p.title}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <Text numberOfLines={1} testID={p.testID && `${p.testID}-value`} style={{ fontSize: 26, fontWeight: '700', color: p.color ?? col('text') }}>{() => (p.prefix || '') + fixed(shown(), p.decimals) + (p.suffix || '')}</Text>
        {p.trend !== undefined && (
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingBottom: 5 }}>
            <Icon name={() => (trend() < 0 ? icons.chevronDown : icons.chevronUp)} size={15} color={trendColor} />
            <Text style={{ fontSize: 13, fontWeight: '600', color: trendColor }}>{() => `${Math.abs(trend())}%`}</Text>
          </View>
        )}
      </View>
    </View>
  );
};

/** Nodes to open and select, or with check boxes (`checked` holds the keys of the leaves). load: the children of a node that has none yet. */
export const Tree = (p: {
  items: MaybeSignal<TreeNode[]>; open?: string[]; selected?: () => string | null; onSelect?: (node: TreeNode) => void; checked?: () => ReadonlySet<string>; onCheck?: (checked: Set<string>) => void; load?: (node: TreeNode) => Promise<TreeNode[]>; canLoad?: (node: TreeNode) => boolean; testID?: string;
}) => {
  const id = p.testID || 'node';
  const [open, setOpen] = createSignal<ReadonlySet<string>>(new Set(p.open));
  const [loaded, setLoaded] = createSignal<{ [key: string]: TreeNode[] | 'loading' }>({});
  const [own, setOwn] = createSignal<string | null>(null);
  const selected = p.selected ?? own;
  const complete = (list: TreeNode[]): TreeNode[] => {
    const more = loaded();
    return list.some((n) => n.items?.length || Array.isArray(more[n.key]))
      ? list.map((n) => (Array.isArray(more[n.key]) || n.items?.length ? { ...n, items: complete(Array.isArray(more[n.key]) ? (more[n.key] as TreeNode[]) : n.items!) } : n))
      : list;
  };
  const rows = createMemo(() => flattenTree(complete(val(p.items)), open()));
  const byKey = createMemo(() => new Map(rows().map((r) => [r.item.key, r])));
  const canOpen = (key: string) => {
    const r = byKey().get(key);
    return !!r && (r.group || (!!p.load && !loaded()[key] && (p.canLoad?.(r.item) ?? true)));
  };
  const toggle = async (key: string) => {
    const r = byKey().get(key);
    setOpen((s) => toggleOpen([], s, key));
    if (!r || r.group || !p.load || loaded()[key]) return;
    setLoaded((l) => ({ ...l, [key]: 'loading' }));
    const items = await p.load(r.item).catch(() => []);
    setLoaded((l) => ({ ...l, [key]: items }));
  };
  return (
    <View testID={p.testID}>
      <For each={() => rows().map((r) => r.item.key)}>
        {(key) => {
          const row = () => byKey().get(key);
          const first = untrack(row)!;
          const check = () => (row() && p.checked ? checkState(row()!.item, p.checked()) : 'off');
          return (
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36, borderRadius: 6, paddingLeft: first.depth * 22, backgroundColor: () => (selected() === key ? theme().c.selected : 'transparent') }}>
              <View testID={`${id}-toggle-${key}`} onPress={() => canOpen(key) && toggle(key)} style={{ width: 28, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                {() => canOpen(key) && <Icon name={() => (row()?.open ? icons.chevronDown : icons.chevronRight)} size={16} color={col('textSecondary')} />}
              </View>
              {p.checked && (
                <View testID={`${id}-check-${key}`} onPress={() => p.onCheck?.(toggleChecked(row()!.item, p.checked!()))} style={{ width: 30, height: 36, justifyContent: 'center' }}>
                  <CheckMark state={check} />
                </View>
              )}
              <View
                testID={`${id}-${key}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}
                onPress={() => {
                  setOwn(key);
                  p.onSelect?.(row()!.item);
                  if (canOpen(key) && !p.onSelect) toggle(key);
                }}
              >
                {first.item.icon && <Icon name={first.item.icon} size={18} color={col('textSecondary')} />}
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: col('text') }}>{first.item.label}</Text>
                {() => loaded()[key] === 'loading' && <Text style={{ fontSize: 13, color: col('textTertiary'), paddingRight: 8 }}>…</Text>}
              </View>
            </View>
          );
        }}
      </For>
    </View>
  );
};

/** The box of a check box, without a label. */
export const CheckMark = (p: { state: () => 'on' | 'off' | 'part'; round?: boolean }) => (
  <View
    style={{
      width: 20, height: 20, borderRadius: p.round ? 10 : 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
      borderColor: () => theme().c[p.state() === 'off' ? 'inputBorder' : 'primary'], backgroundColor: () => theme().c[p.state() === 'off' ? 'inputBg' : 'primary'],
    }}
  >
    {() => (p.state() === 'on' ? <Icon name={icons.check} size={14} color={col('onPrimary')} /> : p.state() === 'part' ? <View style={{ width: 10, height: 2, backgroundColor: col('onPrimary') }} /> : null)}
  </View>
);
