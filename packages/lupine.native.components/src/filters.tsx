// Conditions to filter data by: Filters (a chip for each condition, field · operator · value; a press changes it in a
// sheet, the x removes it, + Filter adds one) and filterItems (the rows of a list that match all conditions).
// operatorsOf, matchFilter, filterItems and filterText are pure, for the component and its tests.
import { MaybeSignal, ScrollView, Style, Switch, Text, View, ViewStyle } from 'lupine.native.core';
import { createSignal } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { Chips, Options, toOptions, CheckboxGroup } from './controls';
import { t, tr } from './i18n';
import { Icon, IconName } from './icons';
import { DatePicker, formatDate } from './pickers';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { Str, TextField, val } from './ui';

export type FilterType = 'text' | 'number' | 'select' | 'multiselect' | 'date' | 'boolean';
export type FilterOperator =
  | 'contains' | 'notContains' | 'is' | 'isNot' | 'startsWith' | 'endsWith' | 'empty' | 'notEmpty'
  | 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'anyOf' | 'noneOf' | 'before' | 'after';
export interface FilterField {
  key: string;
  label: Str;
  type: FilterType;
  /** select and multiselect */
  options?: Options<string>;
  icon?: IconName;
}
export interface Filter {
  id: string;
  field: string;
  operator: FilterOperator;
  /** text: string; number: number or [from, to]; select: string; multiselect: string[]; date: 'YYYY-MM-DD' or [from, to]; boolean: boolean */
  value?: unknown;
}

const operators: Record<FilterType, FilterOperator[]> = {
  text: ['contains', 'notContains', 'is', 'isNot', 'startsWith', 'endsWith', 'empty', 'notEmpty'],
  number: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'empty', 'notEmpty'],
  select: ['is', 'isNot', 'anyOf', 'noneOf', 'empty', 'notEmpty'],
  multiselect: ['anyOf', 'noneOf', 'empty', 'notEmpty'],
  date: ['is', 'before', 'after', 'between', 'empty', 'notEmpty'],
  boolean: ['is'],
};
/** the operators of a type of field, the first is the default */
export const operatorsOf = (type: FilterType) => operators[type];
const opWords: Record<FilterOperator, [string, string]> = {
  contains: ['opContains', 'contains'], notContains: ['opNotContains', 'does not contain'], is: ['opIs', 'is'], isNot: ['opIsNot', 'is not'],
  startsWith: ['opStartsWith', 'starts with'], endsWith: ['opEndsWith', 'ends with'], empty: ['opEmpty', 'is empty'], notEmpty: ['opNotEmpty', 'is not empty'],
  eq: ['', '='], ne: ['', '≠'], gt: ['', '>'], gte: ['', '≥'], lt: ['', '<'], lte: ['', '≤'], between: ['opBetween', 'between'],
  anyOf: ['opAnyOf', 'is any of'], noneOf: ['opNoneOf', 'is none of'], before: ['opBefore', 'before'], after: ['opAfter', 'after'],
};
export const operatorText = (op: FilterOperator) => (opWords[op][0] ? t(`ln.${opWords[op][0]}`, opWords[op][1]) : opWords[op][1]);
const needsNoValue = (op: FilterOperator) => op === 'empty' || op === 'notEmpty';

const toNumber = (v: unknown) => (v === undefined || v === null || String(v).trim() === '' || isNaN(Number(v)) ? undefined : Number(v));
const isEmptyValue = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').slice(0, 10));

/** Does a value match a condition? (Text is compared without case.) A condition without its value matches everything. */
export const matchFilter = (value: unknown, f: Filter, type: FilterType): boolean => {
  const op = f.operator;
  if (op === 'empty') return isEmptyValue(value);
  if (op === 'notEmpty') return !isEmptyValue(value);
  if (isEmptyValue(f.value) && type !== 'boolean') return true;
  switch (type) {
    case 'text': {
      const a = String(value ?? '').toLowerCase();
      const b = String(f.value).toLowerCase();
      return op === 'contains' ? a.includes(b) : op === 'notContains' ? !a.includes(b) : op === 'is' ? a === b : op === 'isNot' ? a !== b : op === 'startsWith' ? a.startsWith(b) : op === 'endsWith' ? a.endsWith(b) : true;
    }
    case 'number': {
      const a = Number(value);
      if (op === 'between') {
        // a side left open: no limit there
        const [lo = -Infinity, hi = Infinity] = (f.value as (number | undefined)[]).map((x) => (x === undefined || x === null ? undefined : Number(x)));
        return a >= Math.min(lo, hi) && a <= Math.max(lo, hi);
      }
      const b = Number(f.value);
      return op === 'eq' ? a === b : op === 'ne' ? a !== b : op === 'gt' ? a > b : op === 'gte' ? a >= b : op === 'lt' ? a < b : op === 'lte' ? a <= b : true;
    }
    case 'select': {
      const list = Array.isArray(f.value) ? (f.value as unknown[]).map(String) : [String(f.value)];
      const has = list.includes(String(value));
      return op === 'is' || op === 'anyOf' ? has : !has;
    }
    case 'multiselect': {
      const own = (Array.isArray(value) ? value : [value]).map(String);
      const any = (f.value as unknown[]).map(String).some((v) => own.includes(v));
      return op === 'anyOf' ? any : !any;
    }
    case 'date': {
      const a = day(value);
      if (!a) return false;
      if (op === 'between') {
        const [lo, hi] = (f.value as unknown[]).map(day).sort();
        return a >= lo && a <= hi;
      }
      const b = day(f.value);
      return op === 'is' ? a === b : op === 'before' ? a < b : op === 'after' ? a > b : true;
    }
    case 'boolean':
      return !!value === !!f.value;
  }
};

/** The items that match all conditions; get reads a field of an item (default item[key]). */
export const filterItems = <T,>(items: readonly T[], filters: readonly Filter[], fields: readonly FilterField[], get: (item: T, key: string) => unknown = (item, key) => (item as any)?.[key]): T[] => {
  const known = filters.map((f) => ({ f, field: fields.find((x) => x.key === f.field) })).filter((x) => x.field);
  return items.filter((item) => known.every(({ f, field }) => matchFilter(get(item, field!.key), f, field!.type)));
};

/** what a chip says of its value: 'Done', '10 – 50', 'a, b +2' */
export const filterText = (f: Filter, field: FilterField | undefined): string => {
  if (!field || needsNoValue(f.operator)) return '';
  const label = (v: unknown) => {
    const o = field.options ? toOptions(field.options).find((x) => x.value === String(v)) : undefined;
    return o ? val(o.label) : field.type === 'date' && v ? formatDate(new Date(`${day(v)}T00:00:00`)) : String(v);
  };
  const v = f.value;
  if (field.type === 'boolean') return v ? t('ln.yes', 'Yes') : t('ln.no', 'No');
  if (isEmptyValue(v)) return '…';
  if (f.operator === 'between' && Array.isArray(v)) return `${v[0] == null ? '…' : label(v[0])} – ${v[1] == null ? '…' : label(v[1])}`;
  if (Array.isArray(v)) return v.length > 2 ? `${v.slice(0, 2).map(label).join(', ')} +${v.length - 2}` : v.map(label).join(', ');
  return field.type === 'text' ? `“${v}”` : label(v);
};

/** a new condition of a field, with its first operator and an empty value */
export const newFilter = (field: FilterField): Filter => ({
  id: `${field.key}-${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`,
  field: field.key,
  operator: operatorsOf(field.type)[0],
  value: field.type === 'boolean' ? true : field.type === 'multiselect' ? [] : undefined,
});

/** The sheet that changes one condition; answers with the new one, or null. */
const editFilter = (field: FilterField, filter: Filter, testID: string) => {
  const [op, setOp] = createSignal(filter.operator);
  const [value, setValue] = createSignal<unknown>(filter.value);
  const options = field.options ? toOptions(field.options) : [];
  const many = () => op() === 'anyOf' || op() === 'noneOf';
  const date = (v: unknown) => (v ? new Date(`${day(v)}T00:00:00`) : null);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
  const pair = (fallback: unknown): [any, any] => (Array.isArray(value()) ? (value() as [any, any]) : [fallback, fallback]);
  const editor = () => {
    const o = op();
    if (needsNoValue(o)) return null;
    switch (field.type) {
      case 'text':
        return <TextField testID={`${testID}-value`} autoFocus value={() => String(value() ?? '')} onChangeText={setValue} />;
      case 'number':
        // the text as typed ('1.' too); numbers when done
        return o === 'between' ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TextField testID={`${testID}-from`} containerStyle={{ flex: 1 }} label={tr('ln.from', 'From')} keyboardType='number' value={() => str(pair('')[0])} onChangeText={(v) => setValue([v, pair('')[1]])} />
            <TextField testID={`${testID}-to`} containerStyle={{ flex: 1 }} label={tr('ln.to', 'To')} keyboardType='number' value={() => str(pair('')[1])} onChangeText={(v) => setValue([pair('')[0], v])} />
          </View>
        ) : (
          <TextField testID={`${testID}-value`} autoFocus keyboardType='number' value={() => str(Array.isArray(value()) ? (value() as unknown[])[0] : value())} onChangeText={setValue} />
        );
      case 'select':
      case 'multiselect':
        return many() || field.type === 'multiselect' ? (
          <CheckboxGroup testID={`${testID}-value`} options={options} value={() => (Array.isArray(value()) ? (value() as string[]) : value() !== undefined ? [String(value())] : [])} onChange={setValue} />
        ) : (
          <Chips testID={`${testID}-value`} options={options} value={() => (Array.isArray(value()) ? (value() as string[])[0] ?? null : ((value() as string) ?? null))} onChange={setValue} />
        );
      case 'date':
        return o === 'between' ? (
          <View style={{ gap: 10 }}>
            <DatePicker testID={`${testID}-from`} label={tr('ln.from', 'From')} value={() => date(pair(null)[0])} onChange={(d) => setValue([iso(d), pair(iso(d))[1] ?? iso(d)])} />
            <DatePicker testID={`${testID}-to`} label={tr('ln.to', 'To')} value={() => date(pair(null)[1])} onChange={(d) => setValue([pair(iso(d))[0] ?? iso(d), iso(d)])} />
          </View>
        ) : (
          <DatePicker testID={`${testID}-value`} value={() => date(Array.isArray(value()) ? (value() as unknown[])[0] : value())} onChange={(d) => setValue(iso(d))} />
        );
      case 'boolean':
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 16, color: col('text') }}>{() => (value() ? t('ln.yes', 'Yes') : t('ln.no', 'No'))}</Text>
            <Switch testID={`${testID}-value`} value={() => !!value()} onValueChange={setValue} />
          </View>
        );
    }
  };
  return openSheet<Filter>({
    title: field.label,
    testID: `${testID}-sheet`,
    done: () => {
      let v = value();
      // a single value where a list is wanted and the other way round
      if ((op() === 'anyOf' || op() === 'noneOf') && v !== undefined && !Array.isArray(v)) v = [v];
      if ((op() === 'is' || op() === 'isNot') && field.type === 'select' && Array.isArray(v)) v = v[0];
      if (op() !== 'between' && Array.isArray(v) && field.type !== 'select' && field.type !== 'multiselect') v = v[0];
      if (field.type === 'number') v = Array.isArray(v) ? v.map(toNumber) : toNumber(v);
      if (op() === 'between' && Array.isArray(v) && v.every((x) => x === undefined)) v = undefined;
      return { ...filter, operator: op(), value: needsNoValue(op()) ? undefined : v };
    },
    render: () => (
      <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 14 }}>
        <ScrollView horizontal style={{ flexGrow: 0 }}>
          <Chips testID={`${testID}-op`} options={operatorsOf(field.type).map((o) => ({ value: o, label: operatorText(o) }))} value={op} onChange={setOp} style={{ flexWrap: 'nowrap' }} />
        </ScrollView>
        {editor}
      </View>
    ),
  });
};

export interface FiltersProps {
  fields: readonly FilterField[];
  value: MaybeSignal<readonly Filter[]>;
  onChange: (filters: Filter[]) => void;
  /** the text of the button that adds one */
  addText?: Str;
  style?: Style<ViewStyle>;
  testID?: string;
}

/**
 * The conditions of a list as chips: <Filters fields={fields} value={filters} onChange={setFilters} />, and the rows
 * that match: filterItems(rows, filters(), fields). testIDs: <testID>-add, -field-<key> (the list of the fields),
 * -<filter id> (a chip), -<filter id>-remove, -clear; the sheet of one: <testID>-edit-sheet, -edit-op-<operator>,
 * -edit-value (-from, -to), the done button <testID>-edit-sheet-done.
 */
export const Filters = (p: FiltersProps) => {
  const id = p.testID ?? 'filters';
  const list = () => val(p.value);
  const fieldOf = (key: string) => p.fields.find((f) => f.key === key);
  const change = async (f: Filter) => {
    const field = fieldOf(f.field);
    if (!field) return;
    const next = await editFilter(field, f, `${id}-edit`);
    if (!next) return;
    const now = list();
    p.onChange(now.some((x) => x.id === f.id) ? now.map((x) => (x.id === f.id ? next : x)) : [...now, next]);
  };
  const add = async () => {
    const key = await openSheet<string>({
      title: p.addText ?? tr('ln.addFilter', 'Add a filter'),
      testID: `${id}-fields`,
      render: (close) => (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
          <View style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: col('buttonBg') }}>
            {p.fields.map((f, i) => (
              <View testID={`${id}-field-${f.key}`} onPress={() => close(f.key)} style={{ height: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderTopWidth: i ? 1 : 0, borderTopColor: col('separator') }}>
                <Icon name={f.icon ?? typeIcons[f.type]} size={18} color={col('textSecondary')} />
                <Text style={{ flex: 1, fontSize: 16, color: col('text') }}>{f.label}</Text>
              </View>
            ))}
          </View>
        </View>
      ),
    });
    const field = key ? fieldOf(key) : undefined;
    if (field) await change(newFilter(field));
  };
  return (
    <View testID={id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, ...p.style }}>
      {() =>
        list().map((f) => {
          const field = fieldOf(f.field);
          return (
            <View
              testID={`${id}-${f.id}`} onPress={() => change(f)}
              style={{ flexDirection: 'row', alignItems: 'center', height: 32, borderRadius: 8, borderWidth: 1, borderColor: () => theme().c.border, backgroundColor: () => theme().c.bgElevated, paddingLeft: 10, gap: 5, maxWidth: 320 }}
            >
              <Icon name={field?.icon ?? typeIcons[field?.type ?? 'text']} size={14} color={col('textSecondary')} />
              <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: col('text') }}>{field ? field.label : f.field}</Text>
              <Text numberOfLines={1} style={{ fontSize: 13, color: col('textSecondary') }}>{operatorText(f.operator)}</Text>
              <Text testID={`${id}-${f.id}-value`} numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, fontWeight: '500', color: col('primary') }}>{filterText(f, field)}</Text>
              <View testID={`${id}-${f.id}-remove`} onPress={() => p.onChange(list().filter((x) => x.id !== f.id))} style={{ paddingHorizontal: 6, height: 30, justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: () => theme().c.separator, marginLeft: 2 }}>
                <Icon name={icons.x} size={13} color={col('textTertiary')} />
              </View>
            </View>
          );
        })
      }
      <View testID={`${id}-add`} onPress={add} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: () => theme().c.border }}>
        <Icon name={icons.listFilter} size={14} color={col('textSecondary')} />
        <Text style={{ fontSize: 13, color: col('textSecondary') }}>{p.addText ?? tr('ln.filter', 'Filter')}</Text>
      </View>
      {() =>
        list().length ? (
          <View testID={`${id}-clear`} onPress={() => p.onChange([])} style={{ height: 32, justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 13, color: col('primary') }}>{tr('ln.clearAll', 'Clear all')}</Text>
          </View>
        ) : null
      }
    </View>
  );
};
const typeIcons: Record<FilterType, IconName> = { text: icons.type, number: icons.hash, select: icons.circleDot, multiselect: icons.listChecks, date: icons.calendar, boolean: icons.toggleLeft };
