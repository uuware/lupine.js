/** @jsxImportSource lupine.native.core */
// Chart: the rows of a data source (an aggregate: sums by month, counts by category) as columns, bars, lines, areas,
// a pie, a donut or a list of bars. A field of each row is its label, one or more fields its values (a series each);
// or rows in long form ({ month, kind, total }: an aggregate by two fields) with a series field (kind).

import { serverRequest, Text, untrack, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';
import { AreaChart, BarChart, BarsList, ColumnChart, DonutChart, LineChart, PieChart } from 'lupine.native.components/charts';
import * as icons from 'lupine.core/icons';
import { defineBlock } from './registry';
import { num } from './common';
import { isObject, langText } from '../shared/model';
import { L } from '../shared/i18n';
import { colorValue } from '../render/style';

type Rec = { [k: string]: unknown };
const rowsOf = (v: unknown): Rec[] => {
  const list = Array.isArray(v) ? v : isObject(v) && Array.isArray((v as any).items) ? (v as any).items : [];
  return list.filter((r: unknown) => isObject(r)) as Rec[];
};
/** a label: a text, a text in languages, or a record of a reference ({ id, title }; its title may be in languages) */
const textOf = (v: unknown, lang: string): string => {
  if (!isObject(v)) return v == null ? '' : String(v);
  const title = (v as any).title;
  if (typeof title === 'string') return title;
  if (isObject(title)) return langText(title as any, lang) || String((v as any).id ?? '');
  return langText(v as any, lang) || String((v as any).id ?? '');
};
const list = (v: unknown) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/**
 * Rows in long form ({ date: '2026-12', kind: 'out', total: 30 }) as one row for each label with a value for each
 * series ({ date: '2026-12', out: 30, in: 80 }). The series: those of `order` first (names: 'out: Spending'), then the
 * others as they come.
 */
export const pivotRows = (rows: Rec[], label: string, series: string, value: string, order: string[] = []) => {
  const keyOf = (v: unknown) => (isObject(v) ? String((v as any).id ?? '') : v == null ? '' : String(v));
  const keys = [...order];
  const byLabel = new Map<string, Rec>();
  for (const r of rows) {
    const k = keyOf(r[series]);
    if (!keys.includes(k)) keys.push(k);
    const l = keyOf(r[label]);
    let row = byLabel.get(l);
    if (!row) byLabel.set(l, (row = { [label]: r[label] }));
    const n = Number(r[value]);
    row[k] = (Number(row[k]) || 0) + (Number.isFinite(n) ? n : 0);
  }
  return { rows: [...byLabel.values()], keys };
};

export const CHART_KINDS = ['column', 'bar', 'line', 'area', 'pie', 'donut', 'bars'] as const;

defineBlock({
  type: 'Chart',
  label: L('blocks.chart', 'Chart'),
  category: 'data',
  icon: icons.chartColumn,
  fields: [
    { name: 'data', type: 'json', label: L('blocks.data', 'Data'), default: [], bindable: true, hint: L('blocks.chartDataHint', 'Rows: {{ byMonth }} (counts and sums of a collection, by a field)') },
    {
      name: 'kind', type: 'select', label: L('blocks.chartKind', 'Kind'), default: 'column', bindable: true,
      options: [
        { value: 'column', label: L('blocks.chartColumn', 'Columns') },
        { value: 'bar', label: L('blocks.chartBar', 'Bars') },
        { value: 'line', label: L('blocks.chartLine', 'Lines') },
        { value: 'area', label: L('blocks.chartArea', 'Areas') },
        { value: 'pie', label: L('blocks.chartPie', 'Pie') },
        { value: 'donut', label: L('blocks.chartDonut', 'Donut') },
        { value: 'bars', label: L('blocks.chartBars', 'A list of bars') },
      ],
    },
    { name: 'label', type: 'plain', label: L('blocks.chartLabel', 'Label field'), default: 'label', hint: L('blocks.chartLabelHint', 'What each row is called: a group of the data (created_at, category)') },
    { name: 'values', type: 'plain', label: L('blocks.chartValues', 'Value fields'), default: 'value', hint: L('blocks.chartValuesHint', 'One or more: income, spending (a series each; a pie: the first)') },
    { name: 'series', type: 'plain', label: L('blocks.chartSeries', 'Series field'), default: '', hint: L('blocks.chartSeriesHint', 'Rows of an aggregate by two fields (month and kind): a series for each kind; the value field: the sum') },
    { name: 'names', type: 'text', label: L('blocks.chartNames', 'Names of the series'), default: '', hint: L('blocks.chartNamesHint', 'Income, Spending (default: the fields); with a series field: in: Income, out: Spending') },
    { name: 'colors', type: 'plain', label: L('blocks.chartColors', 'Colors'), default: '', hint: L('blocks.chartColorsHint', '#16a34a, $brand (default: those of the charts)') },
    { name: 'prefix', type: 'text', label: L('blocks.chartPrefix', 'Before the numbers'), default: '', hint: '¥' },
    { name: 'decimals', type: 'number', label: L('blocks.chartDecimals', 'Decimals'), default: 0, min: 0 },
    { name: 'height', type: 'number', label: L('blocks.height', 'Height'), default: 220, min: 80 },
    { name: 'stacked', type: 'switch', label: L('blocks.chartStacked', 'Stacked'), default: false },
    { name: 'showValues', type: 'switch', label: L('blocks.chartShowValues', 'Numbers on it'), default: false },
    { name: 'empty', type: 'text', label: L('blocks.chartEmpty', 'Without data'), default: L('blocks.chartNoData', 'Nothing yet') },
  ],
  render: (b) => {
    const lang = b.ctx.lang;
    const t = b.testID || 'chart';
    const height = num(untrack(() => b.get('height')), 220);
    const labelF = () => String(b.get('label') || 'label');
    const seriesF = () => String(b.get('series') || '').trim();
    // names: 'Income, Spending', or with a series field 'in: Income, out: Spending' (their order too)
    const named = () => list(b.get('names')).map((x) => (seriesF() && x.includes(':') ? [x.slice(0, x.indexOf(':')).trim(), x.slice(x.indexOf(':') + 1).trim()] : ['', x]));
    const pivot = () => {
      const rs = rowsOf(b.get('data'));
      const first = list(b.get('values') || 'value')[0] || 'value';
      return seriesF() ? pivotRows(rs, labelF(), seriesF(), first, named().map(([k]) => k).filter(Boolean)) : { rows: rs, keys: list(b.get('values') || 'value') };
    };
    const rows = () => pivot().rows;
    const valueFs = () => pivot().keys;
    const names = () => {
      const n = named();
      return seriesF() && n.some(([k]) => k) ? valueFs().map((k) => n.find(([x]) => x === k)?.[1] || k) : n.map(([, x]) => x);
    };
    // a color of the site ($spend) as it is in this mode
    const colors = () => list(b.get('colors')).map((c) => {
      const v = colorValue(c, b.ctx.site);
      return String(typeof v === 'function' ? v() : v);
    });
    const decimals = () => Math.max(0, Math.min(4, Math.floor(num(b.get('decimals'), 0))));
    const format = (v: number) => `${String(b.get('prefix') ?? '')}${v.toLocaleString(lang, { minimumFractionDigits: decimals(), maximumFractionDigits: decimals() })}`;
    const value = (r: Rec, f: string) => {
      const n = Number(r[f]);
      return Number.isFinite(n) ? n : 0;
    };
    return (
      <View testID={t} style={{ ...(b.view as object) }}>
        {() => {
          const rs = rows();
          const kind = String(b.get('kind') || 'column');
          // drawn on a canvas: the page of the server keeps its place
          if (serverRequest() || typeof (globalThis as any).requestAnimationFrame !== 'function') return <View style={{ height: rs.length || b.ctx.editing ? height : Math.min(height, 120) }} />;
          if (!rs.length && !b.ctx.editing)
            return (
              <View style={{ height: Math.min(height, 120), alignItems: 'center', justifyContent: 'center' }}>
                <Text testID={`${t}-empty`} style={{ fontSize: 14, color: col('textTertiary') }}>{String(b.get('empty') ?? '')}</Text>
              </View>
            );
          // the designer without data: a few made-up rows to see the look
          const shown = rs.length ? rs : [3, 5, 2, 6].map((n, i) => ({ [labelF()]: String.fromCharCode(65 + i), ...Object.fromEntries(valueFs().map((f, k) => [f, n + k * 2])) }));
          const cs = colors();
          const common = { height, formatValue: format, ...(cs.length ? { colors: cs } : {}), showValues: !!b.get('showValues') };
          const first = valueFs()[0] || 'value';
          const slices = shown.map((r, i) => ({ label: textOf(r[labelF()], lang) || `#${i + 1}`, value: value(r, first), ...(cs[i] ? { color: cs[i] } : {}) }));
          if (kind === 'pie' || kind === 'donut') {
            const C = kind === 'pie' ? PieChart : DonutChart;
            return <C data={slices.filter((s) => s.value > 0)} {...common} colors={cs.length ? cs : undefined} />;
          }
          if (kind === 'bars') return <BarsList data={slices} formatValue={format} {...(cs[0] ? { color: cs[0] } : {})} />;
          const data = {
            categories: shown.map((r, i) => textOf(r[labelF()], lang) || `#${i + 1}`),
            series: valueFs().map((f, k) => ({ name: names()[k] || f, values: shown.map((r) => value(r, f)), ...(cs[k] ? { color: cs[k] } : {}) })),
          };
          const C = kind === 'bar' ? BarChart : kind === 'line' ? LineChart : kind === 'area' ? AreaChart : ColumnChart;
          return <C data={data} stacked={!!b.get('stacked')} {...common} />;
        }}
      </View>
    );
  },
});

