/** @jsxImportSource lupine.native.core */
// Schedule: one day as a timetable, a column for each resource (the staff of a shop, the rooms of a clinic), the
// records at their times in the column of their resource; the day before and after (?day= of the address); a press on
// a record goes to its link, on a free time to the add link with the resource and the time. Its records come from a
// data source (items) of that day; the resources from another (resources) or, without them, one column.

import { Child, ScrollView, Text, untrack, View } from 'lupine.native.core';
import { col } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { defineBlock } from './registry';
import { num } from './common';
import { isObject, langText } from '../shared/model';
import { navigator, pathIn } from '../render/nav';
import { cmsText, L } from '../shared/i18n';
import type { BlockArgs } from '../render/args';

type Rec = { [k: string]: unknown };
const say = (b: BlockArgs, key: string, english: string, params?: { [name: string]: unknown }) => cmsText(key, english, b.ctx.lang, params);
const recordsOf = (v: unknown): Rec[] => {
  const list = Array.isArray(v) ? v : isObject(v) && Array.isArray((v as any).items) ? (v as any).items : [];
  return list.filter((r: unknown) => isObject(r)) as Rec[];
};
const textOf = (v: unknown, lang: string): string => (isObject(v) ? langText(v as any, lang) || (v as any).title || '' : v == null ? '' : String(v));
const two = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** the day of a value ('YYYY-MM-DD'), else today */
const dayOf = (v: unknown): Date => {
  const s = typeof v === 'string' ? v.trim().slice(0, 10) : '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const now = new Date();
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
};
/** a ref value ({ id, title } or the id) as its id */
const idOf = (v: unknown) => (isObject(v) ? (v as any).id : v);
/** '/book?staff={resource}&start={start}' with the values */
const fill = (path: string, values: { [k: string]: unknown }) => path.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(String(values[k] ?? '')));

defineBlock({
  type: 'Schedule',
  label: L('blocks.schedule', 'Schedule of a day'),
  category: 'data',
  icon: icons.calendarClock,
  fields: [
    { name: 'items', type: 'json', label: L('blocks.data', 'Data'), default: [], bindable: true, hint: L('blocks.scheduleItemsHint', 'The records of the day: {{ bookings }} (a data source of the page)') },
    { name: 'resources', type: 'json', label: L('blocks.scheduleResources', 'Columns'), default: [], bindable: true, hint: L('blocks.scheduleResourcesHint', 'The staff, the rooms …: {{ staff }}; none: one column') },
    { name: 'resourceField', type: 'plain', label: L('blocks.scheduleResourceField', 'Field of the column'), default: 'staff', hint: L('blocks.scheduleResourceFieldHint', 'The field of a record that names its column (a ref)') },
    { name: 'resourceTitle', type: 'plain', label: L('blocks.scheduleResourceTitle', 'Title of a column'), default: 'name' },
    { name: 'day', type: 'text', label: L('blocks.scheduleDay', 'Day'), default: '{{ params.day }}', hint: L('blocks.scheduleDayHint', 'YYYY-MM-DD (the address: ?day=); empty: today') },
    { name: 'start', type: 'plain', label: L('blocks.calendarStart', 'Start field'), default: 'start' },
    { name: 'end', type: 'plain', label: L('blocks.calendarEnd', 'End field'), default: 'end' },
    { name: 'titleField', type: 'plain', label: L('blocks.titleField', 'Title field'), default: 'title' },
    { name: 'subField', type: 'plain', label: L('blocks.scheduleSub', 'Second line field'), default: '' },
    { name: 'colorField', type: 'plain', label: L('blocks.calendarColor', 'Color field'), default: '' },
    { name: 'from', type: 'number', label: L('blocks.scheduleFrom', 'From (hour)'), default: 8, min: 0 },
    { name: 'to', type: 'number', label: L('blocks.scheduleTo', 'To (hour)'), default: 20, min: 1 },
    { name: 'hourHeight', type: 'number', label: L('blocks.scheduleHourHeight', 'Height of an hour'), default: 64, min: 24 },
    { name: 'step', type: 'number', label: L('blocks.scheduleStep', 'A free time every … minutes'), default: 30, min: 5 },
    { name: 'link', type: 'plain', label: L('blocks.calendarLink', 'An event goes to'), default: '', hint: L('blocks.boardLinkHint', '/tasks/{id} (the values of the record in { })') },
    { name: 'add', type: 'plain', label: L('blocks.scheduleAdd', 'A free time goes to'), default: '', hint: L('blocks.scheduleAddHint', '/book?staff={resource}&start={start} ({date}, {time} too; none: nothing)') },
    { name: 'days', type: 'switch', label: L('blocks.scheduleDays', 'The day before and after'), default: true },
  ],
  render: (b) => {
    const lang = b.ctx.lang;
    const t = b.testID || 'schedule';
    const from = Math.max(0, Math.min(23, Math.floor(num(untrack(() => b.get('from')), 8))));
    const to = Math.max(from + 1, Math.min(24, Math.ceil(num(untrack(() => b.get('to')), 20))));
    const hh = Math.max(24, num(untrack(() => b.get('hourHeight')), 64));
    const step = Math.max(5, num(untrack(() => b.get('step')), 30));
    const startF = String(untrack(() => b.get('start')) || 'start');
    const endF = String(untrack(() => b.get('end')) || 'end');
    const titleF = String(untrack(() => b.get('titleField')) || 'title');
    const subF = String(untrack(() => b.get('subField')) || '');
    const colorF = String(untrack(() => b.get('colorField')) || '');
    const resF = String(untrack(() => b.get('resourceField')) || 'staff');
    const resT = String(untrack(() => b.get('resourceTitle')) || 'name');
    const link = String(untrack(() => b.get('link')) || '');
    const add = String(untrack(() => b.get('add')) || '');
    const editing = !!b.ctx.editing;
    const height = (to - from) * hh;
    const day = () => dayOf(b.get('day'));
    const y = (d: Date) => ((d.getHours() + d.getMinutes() / 60 - from) * hh);
    const columns = (): { id: unknown; title: string }[] => {
      const rs = recordsOf(b.get('resources'));
      return rs.length ? rs.map((r) => ({ id: r.id, title: textOf(r[resT], lang) || `#${r.id}` })) : [{ id: null, title: '' }];
    };
    const goDay = (d: Date) => {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(b.ctx.params || {})) if (k !== 'day' && v != null && !b.ctx.path.includes(`/${v}`)) q.set(k, String(v));
      q.set('day', ymd(d));
      navigator.go(pathIn(`${b.ctx.path}?${q.toString()}`, b.ctx.lang, b.ctx.site));
    };
    const line = col('separator');
    const muted = col('textSecondary');
    /** the records of a column on the day, in lanes when they meet */
    const placed = (resource: unknown, one: boolean) => {
      const d0 = day().getTime();
      const d1 = d0 + 86400000;
      const list = recordsOf(b.get('items'))
        .map((r) => ({ r, s: new Date(String(r[startF] ?? '')), e: new Date(String(r[endF] ?? '')) }))
        .filter((x) => !Number.isNaN(x.s.getTime()) && x.s.getTime() < d1 && (Number.isNaN(x.e.getTime()) ? x.s.getTime() >= d0 : x.e.getTime() > d0))
        .filter((x) => one || String(idOf(x.r[resF])) === String(resource))
        .map((x) => ({ ...x, e: Number.isNaN(x.e.getTime()) || x.e <= x.s ? new Date(x.s.getTime() + 1800000) : x.e }))
        .sort((a, z) => a.s.getTime() - z.s.getTime());
      const ends: number[] = [];
      const lanes = list.map((x) => {
        let lane = ends.findIndex((end) => end <= x.s.getTime());
        if (lane < 0) lane = ends.length;
        ends[lane] = x.e.getTime();
        return lane;
      });
      const n = Math.max(1, ends.length);
      return list.map((x, i) => ({ ...x, lane: lanes[i], lanes: n }));
    };
    const free = (resource: unknown) => {
      if (editing || !add) return null;
      const out: Child[] = [];
      const base = day();
      for (let m = from * 60; m < to * 60; m += step) {
        const at = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, m);
        const hm = `${two(Math.floor(m / 60))}${two(m % 60)}`;
        out.push(
          <View
            testID={`${t}-add-${resource ?? 'all'}-${hm}`}
            onPress={() => navigator.go(fill(add, { resource: resource ?? '', start: at.toISOString(), date: ymd(at), time: `${two(Math.floor(m / 60))}:${two(m % 60)}` }))}
            style={{ position: 'absolute', left: 0, right: 0, top: ((m - from * 60) / 60) * hh, height: (step / 60) * hh }}
          />,
        );
      }
      return out;
    };
    const column = (c: { id: unknown; title: string }, one: boolean) => (
      <View style={{ flex: 1, minWidth: 120, borderLeftWidth: 1, borderLeftColor: line }}>
        {one ? null : (
          <View style={{ height: 34, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: line }}>
            <Text testID={`${t}-col-${c.id}`} numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: col('text') }}>{c.title}</Text>
          </View>
        )}
        <View style={{ height, position: 'relative' }}>
          {Array.from({ length: to - from }, (_, i) => <View style={{ position: 'absolute', left: 0, right: 0, top: i * hh, height: 1, backgroundColor: line }} />)}
          {free(one ? null : c.id)}
          {() =>
            placed(c.id, one).map(({ r, s, e, lane, lanes }) => {
              const top = Math.max(0, y(s));
              const bottom = Math.min(height, y(e));
              const color = (colorF && typeof r[colorF] === 'string' && r[colorF]) || undefined;
              const sub = subF ? textOf(r[subF], lang) : '';
              return (
                <View
                  testID={`${t}-event-${r.id}`}
                  onPress={editing || !link ? undefined : () => navigator.go(fill(link, r))}
                  style={{
                    position: 'absolute', top: top + 1, height: Math.max(18, bottom - top - 2), left: `${(lane / lanes) * 100}%` as any, width: `${100 / lanes}%` as any,
                    paddingHorizontal: 3,
                  }}
                >
                  <View style={{ flex: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', backgroundColor: (color as any) || col('primaryBg'), borderLeftWidth: 3, borderLeftColor: (color as any) || col('primary') }}>
                    <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: color ? '#ffffff' : col('text') }}>{`${two(s.getHours())}:${two(s.getMinutes())} ${textOf(r[titleF], lang)}`}</Text>
                    {sub ? <Text numberOfLines={1} style={{ fontSize: 11, color: color ? '#ffffffcc' : muted }}>{sub}</Text> : null}
                  </View>
                </View>
              );
            })
          }
          {() => {
            // now, on today
            const n = new Date();
            if (ymd(n) !== ymd(day()) || n.getHours() < from || n.getHours() >= to) return null;
            return <View style={{ position: 'absolute', left: 0, right: 0, top: y(n), height: 2, backgroundColor: col('error') }} />;
          }}
        </View>
      </View>
    );
    const title = () => day().toLocaleDateString(lang, { weekday: 'short', month: 'short', day: 'numeric' });
    const shift = (n: number) => {
      const d = day();
      goDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
    };
    const arrow = (text: string, id: string, n: number) => (
      <Text testID={`${t}-${id}`} onPress={editing ? undefined : () => shift(n)} style={{ fontSize: 20, color: col('primary'), paddingHorizontal: 12, paddingVertical: 4 }}>{text}</Text>
    );
    return (
      <View testID={t} style={{ ...(b.view as object) }}>
        {untrack(() => b.get('days')) !== false ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
            {arrow('‹', 'prev', -1)}
            <Text testID={`${t}-day`} style={{ fontSize: 16, fontWeight: '600', color: col('text'), minWidth: 140, textAlign: 'center' }}>{title}</Text>
            {arrow('›', 'next', 1)}
            <Text testID={`${t}-today`} onPress={editing ? undefined : () => goDay(new Date())} style={{ fontSize: 13, color: col('primary'), paddingHorizontal: 8 }}>{say(b, 'schedule.today', 'Today')}</Text>
          </View>
        ) : null}
        {() => {
          const cs = columns();
          const one = cs.length === 1 && cs[0].id === null;
          return (
            <ScrollView horizontal showsIndicator={false}>
              <View style={{ flexDirection: 'row', flexGrow: 1, minWidth: '100%' as any }}>
                <View style={{ width: 44 }}>
                  {one ? null : <View style={{ height: 34 }} />}
                  <View style={{ height, position: 'relative' }}>
                    {Array.from({ length: to - from }, (_, i) => (
                      <Text style={{ position: 'absolute', top: i * hh - 2, right: 6, fontSize: 11, color: muted }}>{`${two(from + i)}:00`}</Text>
                    ))}
                  </View>
                </View>
                {cs.map((c) => column(c, one))}
              </View>
            </ScrollView>
          );
        }}
        {editing ? <Text style={{ fontSize: 12, color: muted, marginTop: 6 }}>{say(b, 'schedule.editing', 'Schedule: the records of a day in the columns of their resource')}</Text> : null}
      </View>
    );
  },
});

