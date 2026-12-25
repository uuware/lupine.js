// The blocks of data: List (its item slot for each record of a list, with links to the other pages), Pager (the pages
// of a list, anywhere on the page: numbers, a box to jump, how many on a page), Form (a record of
// a collection: a new one, or one to change), FormField (a field of the form's collection: an input by its type) and
// FormSubmit (sends the form; any button may too, with the action form.submit).

import { Child, createEffect, createSignal, For, onCleanup, Platform, ScrollView, serverRequest, Switch, Text, TextInput, untrack, View } from 'lupine.native.core';
import { Markdown } from 'lupine.native.components/markdown';
import { Checkbox, col, DatePicker, MessageBox, DateTimePicker, Field, fileName, formUpload, mimeType, Paging, PasswordField, Radio, Select, Stepper, TextField, Toast, Upload, UploadFile, webHref } from 'lupine.native.components';
import { localState, setLocal } from '../render/local';
import * as icons from 'lupine.core/icons';
import { createMemo } from 'lupine.core';
import './basic';
import { defineBlock, getBlock, labelOf } from './registry';
import { num, slotOrDrop } from './common';
import { buttonView } from './basic';
import { cellWidth, colsFields } from './layout';
import { isObject, langKey, langText, Value } from '../shared/model';
import { resolveNamed } from '../shared/values';
import { CheckRule, namesOf, ruleReads, runRules } from '../shared/checks';
import { evaluate } from '../shared/expr';
import { flowValue } from '../shared/flows';
import { scopeOf } from '../render/context';
import { renderCard } from '../render/render';
import { colorValue, paletteOf, swatchStyle } from '../render/style';
import { queueWrite } from '../render/outbox';
import { swatchesOf } from '../shared/swatches';
import { checkValue, CollectionField, errorText, FormCollection, tagsOf, uploadRules, ValueError } from '../shared/collections';
import { navigator, pathIn } from '../render/nav';
import { runActions } from '../render/actions';
import { assetUrl, authHeaders, cmsData, cmsFlow, cmsMember, cmsServer, reloadPages } from '../render/client';
import { ACCOUNT_LABELS, accountForm, AccountForm } from '../shared/account';
import type { BlockArgs } from '../render/args';
import { cmsText, L } from '../shared/i18n';
import type { RenderCtx } from '../render/context';

/** a text of a block in the language of the page */
const say = (b: BlockArgs, key: string, english: string, params?: { [name: string]: unknown }) => cmsText(key, english, b.ctx.lang, params);

/** a text of a field now */
const textNow = (b: BlockArgs, name: string) => {
  const v = b.text(name);
  return typeof v === 'function' ? untrack(v) : v;
};

// ---- List

/** the items of a value: a list, or what a collection gives ({ items, page, pages }) */
const listOf = (v: unknown): { items: readonly unknown[]; page: number; pages: number } => {
  if (Array.isArray(v)) return { items: v, page: 1, pages: 1 };
  if (isObject(v) && Array.isArray((v as any).items)) return { items: (v as any).items, page: num((v as any).page, 1), pages: num((v as any).pages, 1) };
  return { items: [], page: 1, pages: 1 };
};

/** the layouts of a List: value, the width of an item in a row that scrolls (0: none), its English name */
export const LIST_LAYOUTS: [string, number, string][] = [
  ['grid', 0, 'Grid (columns by width)'],
  ['wide', 0, 'One under another'],
  ['list', 0, 'A list with lines between'],
  ['rank', 0, 'A ranking (1, 2, 3 …)'],
  ['scroll', 160, 'A row that scrolls'],
  ['scroll2', 150, 'Two rows that scroll'],
  ['scroll3', 280, 'Lists of three that scroll'],
  ['feature', 300, 'Big ones that scroll'],
  ['bento', 0, 'One big, then smaller'],
  ['columns', 0, 'Columns, one item under another'],
  ['icons', 76, 'Small ones in the middle'],
  ['iconGrid', 0, 'Five a row, pages of ten that slide'],
  ['chips', 0, 'Side by side, as wide as they are'],
];
defineBlock({
  type: 'List',
  label: L('blocks.list', 'List'),
  category: 'data',
  icon: icons.layoutList,
  // 2: page links of a choice (links, numbers, none), a switch before
  version: 2,
  migrate: (node, from) => (from === 1 && typeof node.props?.pager === 'boolean' ? { ...node, props: { ...node.props, pager: node.props.pager ? 'links' : 'none' } } : node),
  fields: [
    {
      name: 'items', type: 'json', label: L('blocks.data', 'Data'), default: [], bindable: true,
      hint: L('blocks.aDataSourceOf', 'A data source of the page (records of a collection), or a list'),
    },
    {
      name: 'layout', type: 'select', label: L('blocks.layout', 'Layout'), default: 'grid', bindable: true,
      options: LIST_LAYOUTS.map(([value, , english]) => ({ value, label: L(`blocks.layout.${value}`, english) })),
    },
    ...colsFields([1, 0, 0, 0]).map((f) => ({ ...f, showIf: { field: 'layout', in: ['grid', 'columns'] } })),
    { name: 'gap', type: 'number', label: L('blocks.gap', 'Gap'), default: 16 },
    {
      name: 'itemWidth', type: 'number', label: L('blocks.itemWidth', 'Width of an item'), default: 0, min: 0,
      hint: L('blocks.itemWidthHint', '0: of the layout (rows that scroll, icons)'), showIf: { field: 'layout', in: ['scroll', 'scroll2', 'scroll3', 'feature', 'icons'] },
    },
    { name: 'card', type: 'card', label: L('blocks.card', 'Card'), default: '', bindable: true, hint: L('blocks.cardHint', 'A card for each item (Site › Cards); none: the blocks of Each item') },
    { name: 'cardProps', type: 'json', label: L('blocks.cardProps', 'Values of the card'), default: {}, bindable: true, hint: L('blocks.cardPropsHint', 'The props that the card lets change: { "showPrice": false }') },
    { name: 'cardSwatch', type: 'swatch', label: L('blocks.cardSwatch', 'Background of each item'), default: '', bindable: true },
    { name: 'cardRadius', type: 'number', label: L('blocks.cardRadius', 'Corners of each item'), default: 12, min: 0 },
    { name: 'cardPadding', type: 'number', label: L('blocks.cardPadding', 'Space inside each item'), default: 10, min: 0, hint: L('blocks.cardPaddingHint', 'With a background of each item') },
    { name: 'max', type: 'number', label: L('blocks.atMost', 'At most'), default: 0, min: 0, hint: L('blocks.n0All', '0: all') },
    { name: 'as', type: 'plain', label: L('blocks.itemAlsoCalled', 'Each is also called'), default: '', hint: L('blocks.itemAlsoCalledHint', 'A name for the item (product): a list inside it still sees product.name') },
    {
      name: 'pager', type: 'select', label: L('blocks.pageLinks', 'Page links'), default: 'links', hint: L('blocks.whenTheDataHas', 'When the data has more pages (?page=2)'),
      options: [
        { value: 'links', label: L('blocks.pagerLinks', '‹ Previous  2 / 5  Next › (search engines follow them)') },
        { value: 'numbers', label: L('blocks.pagerNumbers', 'Page numbers') },
        { value: 'none', label: L('blocks.pagerNone', 'None (or a Pager block)') },
      ],
    },
  ],
  slots: [{ name: 'item', label: L('blocks.eachItem', 'Each item') }, { name: 'empty', label: L('blocks.whenThereIsNone', 'When there is none') }],
  render: (b) => {
    const gap = num(b.get('gap'), 16);
    const max = num(b.get('max'), 0);
    const { width, one } = cellWidth(b);
    const data = () => listOf(b.get('items'));
    const items = () => (max > 0 ? data().items.slice(0, max) : data().items);
    const as = String(untrack(() => b.get('as')) || '').trim();
    const named = /^[A-Za-z_]\w{0,30}$/.test(as) && as !== 'item' && as !== 'index' ? as : '';
    const itemCtx = (item: unknown, index: number): Partial<RenderCtx> => ({ locals: { ...b.ctx.locals, item, index, ...(named ? { [named]: item, [`${named}Index`]: index } : {}) } });
    // an item: its card or the blocks of Each item, on the background of each item when there is one
    const cell = (item: unknown, index: number): Child => () => {
      const card = String(b.get('card') || '');
      const sw = String(b.get('cardSwatch') || '');
      const paint = sw ? swatchStyle(() => b.get('cardSwatch'), b.ctx.site) : null;
      const extra: Partial<RenderCtx> = { ...itemCtx(item, index), ...(paint ? { inherit: { ...b.textStyle, ...paint.text }, on: paint.on } : {}) };
      const props = b.get('cardProps');
      const inner = card ? renderCard(card, { ...b.ctx, ...extra }, isObject(props) ? (props as { [k: string]: unknown }) : undefined) : b.slot('item', extra);
      return paint ? <View style={{ ...paint.view, borderRadius: num(b.get('cardRadius'), 12), padding: num(b.get('cardPadding'), 10), overflow: 'hidden' }}>{inner}</View> : inner;
    };
    if (b.ctx.editing) {
      // the designer: the item once (with the first record), then what is shown without data
      const all = untrack(items);
      const note = { fontSize: 12, color: col('textTertiary') };
      const card = untrack(() => String(b.get('card') || ''));
      return (
        <View testID={b.testID} style={{ gap: 8, ...b.view }}>
          {card ? cell(all[0] ?? {}, 0) : slotOrDrop(b, 'item', say(b, 'blocks.dropEachItem', '+ each item (its data: item)'), itemCtx(all[0] ?? {}, 0))}
          <Text style={note}>{say(b, 'blocks.listOnlyFirst', 'List: {n} items, only the first is shown here', { n: all.length })}</Text>
          <Text style={note}>{say(b, 'blocks.whenNone', 'When there is none:')}</Text>
          {slotOrDrop(b, 'empty', say(b, 'blocks.shownWhenNone', '+ shown when there is none'))}
        </View>
      );
    }
    const rows = () => listLayout(String(b.get('layout') || 'grid'), items(), cell, { gap, width, one, b });
    const empty = () => items().length === 0;
    return (
      <View testID={b.testID} style={b.view}>
        {() => (empty() ? b.slot('empty') : rows())}
        {() => {
          const d = data();
          // earlier a switch: true is links, false none
          const look = pagerLook(b.get('pager'));
          if (look === 'none' || d.pages <= 1) return null;
          return look === 'numbers' ? (
            <View style={{ alignItems: 'center', marginTop: gap }}><PageNumbers b={b} page={d.page} pages={d.pages} /></View>
          ) : (
            <Pager b={b} page={d.page} pages={d.pages} gap={gap} />
          );
        }}
      </View>
    );
  },
});

const RANK_COLORS = ['#f59e0b', '#94a3b8', '#c2410c'];
const chunk = <T,>(list: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

/** the items in a layout; cell: the view of one */
const listLayout = (layout: string, items: readonly unknown[], cell: (item: unknown, index: number) => Child, o: { gap: number; width: unknown; one: boolean; b: BlockArgs }): Child => {
  const { gap, b } = o;
  const w = num(b.get('itemWidth'), 0) || LIST_LAYOUTS.find((l) => l[0] === layout)?.[1] || 160;
  const line = () => <View style={{ height: 1, backgroundColor: colorValue('$separator', b.ctx.site, b.ctx.on) as any }} />;
  const scroll = (children: Child) => (
    <ScrollView horizontal showsIndicator={false} style={{ marginHorizontal: -2 }}>
      <View style={{ flexDirection: 'row', gap, paddingHorizontal: 2 }}>{children}</View>
    </ScrollView>
  );
  switch (layout) {
    case 'wide':
      return <View style={{ gap }}>{items.map((it, i) => cell(it, i))}</View>;
    case 'list':
      return <View>{items.map((it, i) => [i > 0 ? line() : null, <View style={{ paddingVertical: gap / 2 }}>{cell(it, i)}</View>])}</View>;
    case 'rank':
      return (
        <View>
          {items.map((it, i) => [
            i > 0 ? line() : null,
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: gap / 2 }}>
              <Text style={{ width: 34, textAlign: 'center', fontSize: i < 3 ? 24 : 18, fontWeight: '800', fontStyle: 'italic', color: (i < 3 ? RANK_COLORS[i] : colorValue('$textTertiary', b.ctx.site, b.ctx.on)) as any }}>{String(i + 1)}</Text>
              <View style={{ flex: 1, minWidth: 0 }}>{cell(it, i)}</View>
            </View>,
          ])}
        </View>
      );
    case 'scroll':
    case 'feature':
      return scroll(items.map((it, i) => <View style={{ width: w }}>{cell(it, i)}</View>));
    case 'scroll2':
      return scroll(chunk(items, 2).map((pair, c) => <View style={{ width: w, gap }}>{pair.map((it, k) => cell(it, c * 2 + k))}</View>));
    case 'scroll3':
      return scroll(chunk(items, 3).map((three, c) => <View style={{ width: w }}>{three.map((it, k) => [k > 0 ? line() : null, <View style={{ paddingVertical: gap / 2 }}>{cell(it, c * 3 + k)}</View>])}</View>));
    case 'bento': {
      const [first, second, third, ...rest] = items;
      return (
        <View style={{ gap }}>
          {first !== undefined ? (
            <View style={{ flexDirection: 'row', gap }}>
              <View style={{ flex: 2, minWidth: 0 }}>{cell(first, 0)}</View>
              {second !== undefined ? <View style={{ flex: 1, minWidth: 0, gap }}>{[second, third].filter((x) => x !== undefined).map((it, k) => cell(it, k + 1))}</View> : null}
            </View>
          ) : null}
          {rest.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2, marginBottom: -gap }}>
              {rest.map((it, k) => <View style={{ width: '33.3333%', paddingHorizontal: gap / 2, paddingBottom: gap }}>{cell(it, k + 3)}</View>)}
            </View>
          ) : null}
        </View>
      );
    }
    case 'columns': {
      const n = Math.max(2, num(b.get('cols'), 2));
      return (
        <View style={{ flexDirection: 'row', gap }}>
          {Array.from({ length: n }, (_, c) => <View style={{ flex: 1, minWidth: 0, gap }}>{items.map((it, i) => (i % n === c ? cell(it, i) : null))}</View>)}
        </View>
      );
    }
    case 'icons':
      return <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap }}>{items.map((it, i) => <View style={{ width: w }}>{cell(it, i)}</View>)}</View>;
    case 'iconGrid':
      return <IconGrid items={items} cell={cell} gap={gap} b={b} />;
    case 'chips':
      return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Math.min(gap, 8) }}>{items.map((it, i) => <View>{cell(it, i)}</View>)}</View>;
  }
  return o.one ? (
    <View style={{ gap }}>{items.map((it, i) => <View>{cell(it, i)}</View>)}</View>
  ) : (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -gap / 2, marginBottom: -gap }}>
      {items.map((it, i) => <View style={{ width: o.width as any, paddingHorizontal: gap / 2, paddingBottom: gap }}>{cell(it, i)}</View>)}
    </View>
  );
};

/**
 * Five a row, two rows a page (金刚区 of the shopping apps, a music app's categories): more than ten slide by pages,
 * with a bar under them that shows where they are.
 */
const IconGrid = (p: { items: readonly unknown[]; cell: (item: unknown, index: number) => Child; gap: number; b: BlockArgs }) => {
  const [width, setWidth] = createSignal(0);
  const [part, setPart] = createSignal(0);
  const pages = chunk(p.items, 10);
  const page = (list: unknown[], at: number) => (
    <View style={{ width: () => width() || '100%', flexDirection: 'row', flexWrap: 'wrap', marginBottom: -p.gap }}>
      {list.map((it, k) => <View style={{ width: '20%', alignItems: 'center', marginBottom: p.gap }}>{p.cell(it, at * 10 + k)}</View>)}
    </View>
  );
  if (pages.length < 2) return page(pages[0] || [], 0);
  const color = (c: string) => colorValue(c, p.b.ctx.site, p.b.ctx.on) as any;
  return (
    <View onLayout={(l) => setWidth(l.width)}>
      <ScrollView horizontal paging showsIndicator={false} onScroll={(e) => setPart(e.contentWidth > e.width ? e.x / (e.contentWidth - e.width) : 0)}>
        <View style={{ flexDirection: 'row' }}>{pages.map(page)}</View>
      </ScrollView>
      <View testID={`${p.b.testID || 'list'}:bar`} style={{ alignSelf: 'center', width: 28, height: 3, borderRadius: 1.5, backgroundColor: color('$separator'), marginTop: 12, overflow: 'hidden' }}>
        <View style={{ width: 14, height: 3, borderRadius: 1.5, backgroundColor: color('$primary'), translateX: () => part() * 14 }} />
      </View>
    </View>
  );
};

const pagerLook = (v: unknown) => (v === false || v === 'none' ? 'none' : v === 'numbers' ? 'numbers' : 'links');

/** the address of this page with another page of its list (and how many on a page: ?size=) */
const pageAddress = (b: BlockArgs, page: number, size?: number) => {
  const q: string[] = [];
  const sz = size ?? num(b.ctx.params?.size, 0);
  if (sz > 0) q.push(`size=${sz}`);
  if (page > 1) q.push(`page=${page}`);
  return pathIn(q.length ? `${b.ctx.path}?${q.join('&')}` : b.ctx.path, b.ctx.lang, b.ctx.site);
};

/** the page numbers of the system (lupine.native.components Paging): arrows, numbers, a box to jump, how many on a page */
const PageNumbers = (p: { b: BlockArgs; page: number; pages: number; jump?: boolean; compact?: boolean; sizes?: number[]; size?: number }) => {
  const { b } = p;
  const editing = !!b.ctx.editing;
  return (
    <Paging
      testID={`${b.testID || 'list'}:pages`} page={() => p.page} pages={() => p.pages} jump={p.jump} compact={p.compact}
      onChange={(n) => !editing && navigator.go(pageAddress(b, n))}
      {...(p.sizes?.length ? { sizes: p.sizes, size: () => p.size || p.sizes![0], onSize: (n: number) => !editing && navigator.go(pageAddress(b, 1, n)) } : {})}
    />
  );
};

/** the previous and the next page (?page=n of this address) */
const Pager = (p: { b: BlockArgs; page: number; pages: number; gap: number }) => {
  const { b } = p;
  const id = b.testID || 'list';
  const link = (n: number, text: string, part: string) => {
    const path = pageAddress(b, n);
    return (
      <Text testID={`${id}:${part}`} href={webHref(path)} onPress={() => navigator.go(path)} style={{ fontSize: 15, color: col('primary'), paddingVertical: 6, paddingHorizontal: 12 }}>
        {text}
      </Text>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: p.gap }}>
      {p.page > 1 ? link(p.page - 1, say(b, 'site.previous', '‹ Previous'), 'prev') : null}
      <Text testID={`${id}:page`} style={{ fontSize: 14, color: col('textSecondary') }}>{`${p.page} / ${p.pages}`}</Text>
      {p.page < p.pages ? link(p.page + 1, say(b, 'site.next', 'Next ›'), 'next') : null}
    </View>
  );
};

// ---- Pager: the pages of a list, where the page wants them (above it, beside it, below it)

defineBlock({
  type: 'Pager',
  label: L('blocks.pager', 'Pages'),
  category: 'data',
  icon: icons.chevronsRight,
  fields: [
    {
      name: 'data', type: 'json', label: L('blocks.data', 'Data'), default: null, bindable: true,
      hint: L('blocks.pagerDataHint', 'The same data as the List (a data source of records): its pages'),
    },
    {
      name: 'look', type: 'select', label: L('blocks.look', 'Look'), default: 'numbers',
      options: [
        { value: 'numbers', label: L('blocks.pagerNumbers', 'Page numbers') },
        { value: 'compact', label: L('blocks.pagerCompact', '‹ 2 / 5 › (narrow)') },
        { value: 'links', label: L('blocks.pagerLinks', '‹ Previous  2 / 5  Next › (search engines follow them)') },
      ],
    },
    { name: 'jump', type: 'switch', label: L('blocks.pagerJump', 'A box to go to a page'), default: false, showIf: { field: 'look', in: ['numbers'] } },
    { name: 'sizes', type: 'plain', label: L('blocks.pagerSizes', 'How many on a page'), default: '', hint: L('blocks.pagerSizesHint', 'Choices, as 10, 30, 50 (?size=); empty: as the data source says'), showIf: { field: 'look', in: ['numbers'] } },
    {
      name: 'align', type: 'select', label: L('blocks.align', 'Align'), default: 'center',
      options: [{ value: 'flex-start', label: L('blocks.left', 'Left') }, { value: 'center', label: L('blocks.center', 'Center') }, { value: 'flex-end', label: L('blocks.right', 'Right') }],
    },
    { name: 'always', type: 'switch', label: L('blocks.pagerAlways', 'Also with one page'), default: false },
  ],
  render: (b) => {
    const editing = !!b.ctx.editing;
    const data = () => {
      const d = listOf(b.get('data'));
      // the designer without data: how it looks with a few pages
      return editing && d.pages <= 1 ? { ...d, page: 1, pages: 5 } : d;
    };
    const sizes = String(b.get('sizes') || '').split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 200);
    return (
      <View testID={b.testID} style={{ flexDirection: 'row', justifyContent: String(b.get('align') || 'center') as any, ...b.view }}>
        {() => {
          const d = data();
          if (d.pages <= 1 && !b.get('always')) return null;
          const look = String(b.get('look') || 'numbers');
          if (look === 'links') return <Pager b={b} page={d.page} pages={d.pages} gap={0} />;
          const size = num((b.get('data') as any)?.limit, 0) || num(b.ctx.params?.size, 0);
          return <PageNumbers b={b} page={d.page} pages={d.pages} compact={look === 'compact'} jump={!!b.get('jump')} sizes={sizes} size={size} />;
        }}
      </View>
    );
  },
});

// ---- Form

/** what the blocks inside a Form get (ctx.up.form) */
export interface FormApi {
  /** the start of the testIDs of its fields: its anchor, or the collection */
  key: string;
  collection: () => FormCollection | undefined;
  field: (name: string) => CollectionField | undefined;
  value: (name: string) => unknown;
  set: (name: string, value: unknown) => void;
  error: (name: string) => string | undefined;
  busy: () => boolean;
  /** true: it was saved */
  submit: () => Promise<boolean>;
  /** a FormField says that the form has its field (only those are sent, while what hides it by the form's values is true) */
  register: (name: string, shown: (() => boolean)[]) => void;
  /** the field must have a value now (its collection, or a rule: some only sometimes) */
  needs: (name: string) => boolean;
  /** shows what is wrong with the form, or with these fields; server: also what only the server knows; true: nothing */
  check: (fields?: string[], server?: boolean) => Promise<boolean>;
  reset: () => void;
  /** form in expressions: { values, errors, valid, busy } */
  view: { readonly values: { [name: string]: unknown }; readonly errors: { [name: string]: string }; readonly valid: boolean; readonly busy: boolean };
}
export const formOf = (ctx: RenderCtx) => ctx.up?.form as FormApi | undefined;

/** the answers of the server to a form, by their code (the key of each: form.<code>) */
const GENERAL: { [code: string]: string } = {
  sign_in: 'Sign in first.',
  sign_in_again: 'Sign in again, then delete the account.',
  no_sms: "This site can't send SMS.",
  two_step: 'Enter the code of the authenticator app.',
  wrong_code: 'The code is wrong.',
  no_login: 'This way to sign in is not set up.',
  wrong_token: 'The sign-in is not valid. Try again.',
  email_not_shown: 'There is an account with this email. Set a new password by email (Forgot password) to show it is yours, then sign in this way again.',
  provider_down: 'The sign-in service could not be reached.',
  wrong_login: 'The email or the password is wrong.',
  disabled: 'This account is switched off.',
  no_signup: 'Signing up is closed.',
  no_members: 'This site has no accounts.',
  forbidden: 'You may not do this.',
  too_many: 'Too many at once. Try again in a minute.',
  offline: 'No connection to the site.',
  no_record: 'The record is not there (any more).',
  no_collection: 'The form has no collection.',
  invalid: 'Some values are not valid.',
  no_mail: "This site can't send mail.",
};
const general = (code: string, message: string, lang: string) => {
  const m = GENERAL[code];
  return m ? cmsText(`form.${code}`, m, lang) : message || code;
};

defineBlock({
  type: 'Form',
  label: L('blocks.form', 'Form'),
  category: 'form',
  icon: icons.clipboardList,
  fields: [
    { name: 'collection', type: 'collection', label: L('blocks.collection', 'Collection'), default: '', showIf: { field: 'account', in: [''] } },
    {
      name: 'account', type: 'select', label: L('blocks.orAnAccountOf', 'Or: an account of a member'), default: '',
      options: [
        { value: '', label: L('blocks.none', '(none)') },
        ...(Object.keys(ACCOUNT_LABELS) as AccountForm[]).map((k) => ({ value: k, label: ACCOUNT_LABELS[k] })),
      ],
      hint: L('blocks.signInSignUp', 'Sign in, sign up … of the members of the site (CmsApi members): its fields are email, password …'),
    },
    {
      name: 'flow', type: 'flow', label: L('blocks.sendToAFlow', 'Send to a flow'), default: '', showIf: { field: 'account', in: [''] },
      hint: L('blocks.emptySavedInThe', 'Empty: saved in the collection by its rules. A flow: it checks and saves (its answer is record)'),
    },
    {
      name: 'id', type: 'number', label: L('blocks.recordToChange', 'Record to change'), default: 0, bindable: true,
      hint: L('blocks.n0ANewOne', '0: a new one. A record of the page: news.id'),
    },
    {
      name: 'values', type: 'json', label: L('blocks.valuesAtTheStart', 'Values at the start'), default: {}, bindable: true,
      hint: L('blocks.toChangeARecord', 'To change a record of the page: news'),
    },
    {
      name: 'extra', type: 'json', label: L('blocks.moreValuesForThe', 'More values for the flow'), default: {}, bindable: false, showIf: { field: 'account', in: [''] },
      hint: L('blocks.sentWithTheFields', 'Sent with the fields: { "items": { "$bind": "state.cart" }, "table": "{{params.t}}" }'),
    },
    { name: 'reset', type: 'switch', label: L('blocks.emptyAfterItIs', 'Empty after it is sent'), default: true },
    {
      name: 'offline', type: 'switch', label: L('blocks.formOffline', 'Also without a connection'), default: false, showIf: { field: 'account', in: [''] },
      hint: L('blocks.formOfflineHint', 'A new record is kept on the device (local.outbox) and sent when there is a connection'),
    },
    { name: 'gap', type: 'number', label: L('blocks.gap', 'Gap'), default: 16 },
  ],
  slots: ['default'],
  events: ['success', 'error'],
  defaults: { slots: { default: [{ type: 'FormSubmit' }] } },
  render: (b) => {
    const lang = b.ctx.lang;
    const account = String(untrack(() => b.get('account')) || '');
    const name = String(untrack(() => b.get('collection')) || '');
    const accountDef = account ? accountForm(account) : undefined;
    const def = () => accountDef || b.ctx.collections()?.[name];
    // the defaults of the collection's fields (a new record), then the values of the block
    const start = () => {
      const v = untrack(() => b.get('values'));
      const first: { [k: string]: unknown } = {};
      if (!untrack(() => Number(b.get('id')) > 0))
        for (const f of untrack(def)?.fields ?? []) if (f.default !== undefined && f.default !== null && f.default !== '') first[f.name] = f.default;
      return isObject(v) ? { ...first, ...(v as { [k: string]: unknown }) } : first;
    };
    const [values, setValues] = createSignal<{ [k: string]: unknown }>(start());
    const [errors, setErrors] = createSignal<{ [k: string]: string }>({});
    const [busy, setBusy] = createSignal(false);
    // the honeypot (the web): a field people don't see; a bot that fills every field fills it, and what it sends is dropped
    const [trap, setTrap] = createSignal('');
    /** the fields the form has, with the conditions (of the form's values) that show them */
    const fieldsOf = new Map<string, (() => boolean)[]>();
    const names = () => [...fieldsOf].filter(([, shown]) => untrack(() => shown.every((c) => c()))).map(([n]) => n);
    const recordId = () => {
      const n = Number(untrack(() => b.get('id')));
      return Number.isInteger(n) && n > 0 ? n : 0;
    };
    // the actions of an event, with the record (success) or the error
    const after = async (event: string, locals: { [k: string]: unknown }) => {
      const list = b.node.events?.[event];
      if (!list?.length) return false;
      await runActions(list, { ...b.ctx, locals: { ...b.ctx.locals, ...locals } });
      return true;
    };
    // the values sent to a flow besides the fields (a cart, a table): each resolved now
    const extraValues = () => {
      const raw = b.node.props?.extra;
      return isObject(raw) ? resolveNamed(raw as { [k: string]: Value }, scopeOf(b.ctx)) : {};
    };
    const flowName = () => (accountDef ? '' : String(untrack(() => b.get('flow')) || ''));
    /** the rules a form can run before it sends: of the flow it sends to, or of its collection */
    const rules = (): CheckRule[] => {
      const flow = flowName();
      return (accountDef ? undefined : flow ? b.ctx.checks?.()?.[flow] : def()?.rules) || [];
    };
    const inputOf = (data: { [k: string]: unknown }) => {
      const at = untrack(() => b.get('values'));
      return { ...(isObject(at) ? (at as { [k: string]: unknown }) : {}), ...extraValues(), ...data };
    };
    const scopeFor = (input: { [k: string]: unknown }) => ({ input, user: b.ctx.user() ?? null, lang, now: new Date().toISOString() });
    /** what the form would send, and what is wrong with it (as the server says it, as far as the form can know) */
    const look = (c: FormCollection) => {
      // through a flow: every field of the form (the flow decides)
      const allowed = flowName() || accountDef ? undefined : recordId() ? c.update : c.create;
      const v = values();
      const data: { [k: string]: unknown } = {};
      const errs: { [k: string]: ValueError } = {};
      const have = names();
      for (const n of have) {
        const f = c.fields.find((x) => x.name === n);
        if (!f || (allowed && !allowed.includes(n))) continue;
        let raw = v[n];
        if (f.type === 'json' && typeof raw === 'string') {
          try {
            raw = raw.trim() ? JSON.parse(raw) : null;
          } catch {
            errs[n] = { error: 'type' };
            continue;
          }
        }
        const r = checkValue(f, raw);
        if ('error' in r) errs[n] = r;
        else if (f.required && r.value === null) errs[n] = { error: 'required' };
        else data[n] = r.value;
      }
      const input = inputOf(data);
      // a rule is run when the form has all that it reads, and shows the field of its error
      const list = rules().filter((r) => [...ruleReads(r).input].every((n) => n in input && !errs[n]));
      const found = runRules(list, scopeFor(input));
      for (const n of Object.keys(found)) if (have.includes(n)) errs[n] ||= found[n] as ValueError;
      return { data, errs };
    };
    const textsOf = (errs: { [k: string]: ValueError }) => Object.fromEntries(Object.entries(errs).map(([k, e]) => [k, errorText(e, lang)]));
    /** what the server says of the fields; those that the form doesn't show, or what went wrong: a text */
    const serverErrors = (c: FormCollection, answer: { errors?: unknown; code: string; message: string }) => {
      const e = textsOf((answer.errors || {}) as { [k: string]: ValueError });
      const have = names();
      const hidden = Object.keys(e).filter((k) => !have.includes(k));
      const message = hidden.length
        ? hidden.map((k) => `${labelOf(c.fields.find((f) => f.name === k)?.label, lang) || k}: ${e[k]}`).join('\n')
        : Object.keys(e).length
          ? ''
          : general(answer.code, answer.message, lang);
      return { e, message };
    };
    const check = async (fields?: string[], server?: boolean): Promise<boolean> => {
      const c = def();
      if (b.ctx.editing || !c) return true;
      const { data, errs } = untrack(() => look(c));
      const about = (e: { [k: string]: string }) => (fields ? Object.fromEntries(Object.entries(e).filter(([k]) => fields.includes(k))) : e);
      // the errors of the other fields stay as they are
      const show = (e: { [k: string]: string }) => setErrors((s) => ({ ...(fields ? Object.fromEntries(Object.entries(s).filter(([k]) => !fields.includes(k))) : {}), ...e }));
      const mine = about(textsOf(errs));
      show(mine);
      if (Object.keys(mine).length) return false;
      if (!server || accountDef) return true;
      const id = recordId();
      const flow = flowName();
      const answer = flow
        ? await cmsFlow(flow, { ...extraValues(), ...data, ...(id ? { id } : {}) }, 'check')
        : await cmsData('check', { c: c.name, ...(id ? { id } : {}), data });
      // no connection: said when it is sent
      if (answer.code === 'offline') return true;
      const theirs = about(textsOf((answer.errors || {}) as { [k: string]: ValueError }));
      show(theirs);
      if (Object.keys(theirs).length) return false;
      if (answer.status !== 'ok' && !answer.errors) return Toast.error(general(answer.code, answer.message, lang)), false;
      return true;
    };
    const submit = async (): Promise<boolean> => {
      if (b.ctx.editing || untrack(busy)) return false;
      const c = def();
      if (!c) {
        Toast.error(general('no_collection', '', lang));
        return false;
      }
      const id = recordId();
      const flow = flowName();
      const { data, errs } = untrack(() => look(c));
      setErrors(textsOf(errs));
      if (Object.keys(errs).length) return false;
      setBusy(true);
      const hp = untrack(trap);
      const caught = hp ? { _hp: hp } : {};
      let answer = accountDef
        ? await cmsMember(account as AccountForm, { ...(account === 'forgot' || account === 'phone-code' ? { ...data, lang } : data), ...caught })
        : flow
          ? await cmsFlow(flow, { ...extraValues(), ...data, ...(id ? { id } : {}) }, 'save', hp)
          : await cmsData(id ? 'update' : 'create', id ? { c: c.name, id, data } : { c: c.name, data, ...caught });
      // two-step sign-in: the code of the authenticator app (or a backup code), asked for and sent with the rest
      while (account === 'login' && (answer.code === 'two_step' || answer.code === 'wrong_code')) {
        const code = await MessageBox.prompt({
          title: cmsText('account.twoStepTitle', 'Two-step sign-in', lang),
          message: answer.code === 'wrong_code' ? cmsText('account.twoStepWrong', 'The code is wrong. Try again.', lang) : cmsText('account.twoStepAsk', 'The code of the authenticator app, or a backup code', lang),
          required: true,
          maxLength: 12,
        });
        if (!code) break;
        answer = await cmsMember('login', { ...data, code: code.trim() });
      }
      setBusy(false);
      // no connection: a new record waits on the device (the outbox), it goes when there is one
      if (answer.status !== 'ok' && answer.code === 'offline' && !accountDef && !id && !hp && b.get('offline')) {
        queueWrite(flow ? { flow, data: { ...extraValues(), ...data } } : { c: c.name, data });
        if (b.get('reset') !== false) setValues(start());
        if (!(await after('success', { record: { ...data, offline: true } }))) Toast.info(cmsText('form.kept', 'Kept on this device: it is sent when there is a connection.', lang));
        return true;
      }
      if (answer.status === 'ok') {
        if (!id && b.get('reset') !== false && account !== 'profile') setValues(start());
        // (a forgotten password: the email, for the page of the code)
        const record = accountDef
          ? answer.user ?? { ...data, ...(typeof answer.email === 'string' ? { email: answer.email } : {}), ...(typeof answer.phone === 'string' ? { phone: answer.phone } : {}) }
          : flow ? answer.output : answer.item;
        const done =
          account === 'forgot'
            ? cmsText('account.codeSent', 'If there is an account with this email, a code is on its way.', lang)
            : account === 'phone-code'
              ? cmsText('account.smsSent', 'A code is on its way to the phone.', lang)
              : account === 'delete'
              ? cmsText('account.deleted', 'The account is deleted.', lang)
              : accountDef ? cmsText('form.done', 'Done.', lang) : cmsText('form.sent', 'Sent.', lang);
        if (!(await after('success', { record }))) Toast.success(done);
        return true;
      }
      const { e, message } = serverErrors(c, answer);
      setErrors(e);
      if (!(await after('error', { error: { code: answer.code, message: message || general(answer.code, answer.message, lang) } })) && message) Toast.error(message);
      return false;
    };
    const form: FormApi = {
      key: !b.ctx.editing && b.testID ? b.testID : account || name || 'form',
      collection: def,
      field: (n) => def()?.fields.find((f) => f.name === n),
      value: (n) => values()[n],
      set: (n, v) => {
        setValues((s) => ({ ...s, [n]: v }));
        if (untrack(errors)[n]) setErrors((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== n)));
      },
      error: (n) => errors()[n],
      busy,
      submit,
      register: (n, shown) => void fieldsOf.set(n, shown),
      needs: (n) =>
        !!def()?.fields.find((f) => f.name === n)?.required ||
        rules().some((r) => r.type === 'check.required' && namesOf(r.opts?.fields).some((x) => x === n || x === `input.${n}`) && (r.when === undefined || !!flowValue(r.when, scopeFor(inputOf(values()))))),
      check,
      reset: () => {
        setValues(start());
        setErrors({});
      },
      view: {
        get values() {
          return values();
        },
        get errors() {
          return errors();
        },
        get valid() {
          const c = def();
          return !!c && !Object.keys(look(c).errs).length;
        },
        get busy() {
          return busy();
        },
      },
    };
    return (
      <View testID={b.testID} style={{ gap: num(b.get('gap'), 16), ...b.view }}>
        {b.ctx.editing && !def() ? (
          <Text style={{ fontSize: 12, color: col('error') }}>{name ? say(b, 'blocks.noCollection', 'No collection {name}', { name }) : say(b, 'blocks.chooseFormCollection', 'Choose the collection of the form')}</Text>
        ) : null}
        {slotOrDrop(b, 'default', undefined, { up: { ...b.ctx.up, form } })}
        {Platform.OS === 'web' && !b.ctx.editing ? (
          <TextInput
            testID={`${form.key}.hp`} value={trap} onChangeText={setTrap} placeholder='Leave this empty' bare
            style={{ position: 'absolute', left: -10000, top: 0, width: 1, height: 1, opacity: 0 }}
          />
        ) : null}
      </View>
    );
  },
});

// ---- FormField

/** a prop that is an expression, written as it is (form.values.a > 1), as {{ }} or as $expr: its value now */
const exprOf = (b: BlockArgs, prop: string) => {
  const v = b.node.props?.[prop];
  return typeof v === 'string' && !v.includes('{{') ? evaluate(v, scopeOf(b.ctx).scope) : b.get(prop);
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (v: unknown, day: boolean): Date | null => {
  if (typeof v !== 'string' || !v) return null;
  const d = day && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(Number(v.slice(0, 4)), Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10))) : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

defineBlock({
  type: 'FormField',
  label: L('blocks.field', 'Field'),
  category: 'form',
  icon: icons.textCursor,
  fields: [
    { name: 'field', type: 'formField', label: L('blocks.fieldOfTheCollection', 'Field of the collection'), default: '' },
    { name: 'label', type: 'text', label: L('blocks.label', 'Label'), default: '', hint: L('blocks.emptyTheNameOf', 'Empty: the name of the field') },
    { name: 'placeholder', type: 'text', label: L('blocks.placeholder', 'Placeholder'), default: '' },
    { name: 'hint', type: 'text', label: L('blocks.hint', 'Hint'), default: '' },
    {
      name: 'kind', type: 'select', label: L('blocks.shownAs', 'Shown as'), default: 'auto',
      options: [
        { value: 'auto', label: L('blocks.byItsType', 'By its type') },
        { value: 'lines', label: L('blocks.severalLines', 'Several lines') },
        { value: 'password', label: L('blocks.password', 'Password') },
        { value: 'radio', label: L('blocks.choicesSideBySide', 'Choices side by side') },
      ],
    },
    { name: 'rows', type: 'number', label: L('blocks.lines', 'Lines'), default: 4, min: 1, max: 30, showIf: { field: 'kind', in: ['lines'] } },
    { name: 'readOnly', type: 'expr', label: L('blocks.readOnlyWhen', 'Read only when'), hint: L('blocks.readOnlyWhenHint', "An expression: form.values.kind == 'fixed'; true: always") },
    { name: 'compute', type: 'expr', label: L('blocks.workedOut', 'Worked out'), hint: L('blocks.workedOutHint', 'An expression: form.values.qty * form.values.price. Shown only: what is kept is worked out on the server (compute of the field in its collection)') },
    { name: 'optionsFilter', type: 'json', label: L('blocks.optionsFilter', 'Only the records with'), hint: L('blocks.optionsFilterHint', 'A reference: { "province": { "$bind": "form.values.province" } }') },
  ],
  events: ['change', 'blur'],
  render: (b) => <FieldView b={b} />,
});

const FieldView = (p: { b: BlockArgs }): Child => {
  const b = p.b;
  const form = formOf(b.ctx);
  const lang = b.ctx.lang;
  const name = String(untrack(() => b.get('field')) || '');
  const f = name ? form?.field(name) : undefined;
  if (form && name) form.register(name, (b.ctx.up?.shownWhen as (() => boolean)[]) || []);
  const title = textNow(b, 'label') || labelOf(f?.label, lang) || name || say(b, 'blocks.field', 'Field');
  // (a rule may ask for it only sometimes: the star follows)
  const label = () => ((form && !b.ctx.editing ? form.needs(name) : f?.required) ? `${title} *` : title);
  const placeholder = textNow(b, 'placeholder') || undefined;
  /** the placeholder of a field that is chosen from a list */
  const choose = placeholder || cmsText('form.choose', 'Choose', lang);
  const hint = textNow(b, 'hint') || labelOf(f?.hint, lang) || undefined;
  const kind = String(untrack(() => b.get('kind')) || 'auto');
  const id = b.ctx.editing ? undefined : b.testID || `${form?.key || 'form'}.${name}`;
  const value = () => form?.value(name);
  // what it does when it was changed (once it is still: not at each letter) or left
  let still: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(still));
  const fire = (event: string) => {
    const list = b.node.events?.[event];
    if (list?.length && !b.ctx.editing) void runActions(list, { ...b.ctx, locals: { ...b.ctx.locals, value: untrack(value) } });
  };
  const set = (v: unknown) => {
    form?.set(name, v);
    if (!b.node.events?.change?.length) return;
    clearTimeout(still);
    still = setTimeout(() => fire('change'), 300);
  };
  const left = b.node.events?.blur?.length ? () => fire('blur') : undefined;
  const exprNow = (prop: string) => exprOf(b, prop);
  const has = (prop: string) => b.node.props?.[prop] !== undefined && b.node.props[prop] !== '';
  // worked out: it follows the values it reads
  if (form && f && has('compute') && !b.ctx.editing && !serverRequest())
    createEffect(() => {
      const v = exprNow('compute') ?? null;
      if (JSON.stringify(v) !== JSON.stringify(untrack(value) ?? null)) form.set(name, v);
    });
  const error = () => form?.error(name);
  const text = () => {
    const v = value();
    return v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v);
  };
  const wrap = (input: Child) => (
    <View testID={b.ctx.editing ? b.testID : undefined} style={b.view}>
      {input}
    </View>
  );
  if (!form || !f) {
    // the designer before the field is chosen (visitors: a field they may not fill in is not shown)
    if (!b.ctx.editing) return null;
    return wrap(<TextField label={label} placeholder={name ? say(b, 'blocks.noField', 'No field {name}', { name }) : say(b, 'blocks.chooseField', 'Choose a field of the collection')} editable={false} />);
  }
  const lines = kind === 'lines' || ['longtext', 'markdown', 'json'].includes(f.type);
  const rows = num(untrack(() => b.get('rows')), 4);
  if ((has('readOnly') || has('compute')) && !b.ctx.editing) {
    const fixed = () => has('compute') || !!exprNow('readOnly');
    /** the value as a text that can't be changed */
    const shown = () => {
      const v = value();
      if (f.type === 'bool') return v === true || v === 1 ? '✓' : '✗';
      const o = f.options?.find((x) => x.value === v);
      if (o) return labelOf(o.label, lang) || o.value;
      return isObject(v) ? labelOf(v as any, lang) || text() : text();
    };
    return () => (fixed() ? wrap(<TextField label={label} hint={hint} error={error} value={shown} editable={false} multiline={lines} minRows={lines ? rows : undefined} testID={id} />) : untrack(input));
  }
  return input();
  function input(): Child {
    if (!form || !f) return null;
    switch (f.type) {
      case 'bool':
        return wrap(
          <Field error={error} hint={hint} testID={id}>
            <Checkbox value={() => value() === true || value() === 1} onChange={set} label={label} testID={id} />
          </Field>,
        );
      case 'select': {
        const options = (f.options || []).map((o) => ({ value: o.value, label: labelOf(o.label, lang) || o.value }));
        if (kind === 'radio')
          return wrap(
            <Field label={label} error={error} hint={hint} testID={id}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
                {options.map((o) => <Radio on={() => value() === o.value} onPress={() => set(o.value)} label={o.label} testID={id && `${id}:${o.value}`} />)}
              </View>
            </Field>,
          );
        return wrap(<Select options={options} value={() => (typeof value() === 'string' ? (value() as string) : null)} onChange={set} label={label} placeholder={choose} error={error} hint={hint} testID={id} />);
      }
      case 'ref': {
        // the records it may point to (in the browser and the app, not while the server renders the page)
        const [options, setOptions] = createSignal<{ value: number; label: string }[]>([]);
        const title = form.collection()?.refTitles?.[f.name];
        // those that follow other fields (the cities of the province): asked again when they change
        let asked = 0;
        const load = (filter: unknown) => {
          const me = ++asked;
          const open = isObject(filter) && Object.values(filter).some((x) => x === undefined || x === null || x === '');
          if (open) return setOptions([]);
          void cmsData('list', { c: f.ref, limit: 200, ...(title ? { fields: [title] } : {}), ...(isObject(filter) ? { filter } : {}) }).then((a) => {
            if (me === asked && a.status === 'ok' && Array.isArray(a.items))
              setOptions(a.items.map((x: any) => ({ value: Number(x.id), label: title && x[title] !== undefined && x[title] !== null ? String(isObject(x[title]) ? labelOf(x[title], lang) : x[title]) : `#${x.id}` })));
          });
        };
        if (!serverRequest() && !b.ctx.editing && f.ref) {
          if (!has('optionsFilter')) load(undefined);
          else {
            let first = true;
            let before = '';
            createEffect(() => {
              const filter = b.get('optionsFilter');
              const now = JSON.stringify(filter);
              if (!first && now === before) return;
              // another province: the city chosen is not one of it
              if (!first) form.set(name, null);
              first = false;
              before = now;
              load(filter);
            });
          }
        }
        return wrap(
          <>
            {() => (
              <Select options={options()} search={options().length > 12} value={() => (typeof value() === 'number' ? (value() as number) : null)} onChange={set} label={label} placeholder={choose} error={error} hint={hint} testID={id} />
            )}
          </>,
        );
      }
      case 'date':
        return wrap(<DatePicker value={() => dateOf(value(), true)} onChange={(d) => set(ymd(d))} label={label} placeholder={choose} error={error} hint={hint} testID={id} />);
      case 'datetime':
        return wrap(<DateTimePicker value={() => dateOf(value(), false)} onChange={(d) => set(d.toISOString())} label={label} placeholder={choose} error={error} hint={hint} testID={id} />);
      case 'card': {
        const options = form.collection()?.cards || [];
        return wrap(<Select options={options} search={options.length > 12} value={() => (typeof value() === 'string' ? (value() as string) : null)} onChange={set} label={label} placeholder={choose} error={error} hint={hint} testID={id} />);
      }
      case 'swatch': {
        // the swatches of the site as chips (none: the first, ×)
        const names = Object.keys(swatchesOf(b.ctx.site, paletteOf(b.ctx.site)));
        const chip = (n: string) => {
          const paint = swatchStyle(() => n, b.ctx.site);
          const on = () => String(value() || '').split('/')[0] === n;
          return (
              <View
                onPress={() => set(n || null)} testID={id && `${id}:${n || 'none'}`}
                style={{
                  ...(n ? paint.view : {}), width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
                  borderWidth: () => (on() ? 3 : 1), borderColor: () => colorValue(on() ? '$primary' : '$border', b.ctx.site) as any,
                } as any}
              >
                {n ? null : <Text style={{ color: colorValue('$textSecondary', b.ctx.site) as any }}>×</Text>}
              </View>
          );
        };
        return wrap(
          <Field label={label} error={error} hint={hint} testID={id}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{['', ...names].map(chip)}</View>
          </Field>,
        );
      }
      case 'image':
      case 'file':
        return wrap(<UploadField b={b} form={form} f={f} label={label} hint={hint} id={id} />);
      case 'lines':
        return wrap(<LinesField b={b} f={f} value={value} set={set} label={label} hint={hint} error={error} id={id} lang={lang} choose={choose} />);
      case 'tags':
        return wrap(<TagsField b={b} value={value} set={set} label={label} hint={hint} error={error} placeholder={placeholder} id={id} />);
      case 'markdown':
        if (kind === 'auto') return wrap(<MarkdownField b={b} text={text} set={set} label={label} hint={hint} error={error} placeholder={placeholder} rows={rows} id={id} />);
        break;
      case 'i18n': {
        // the text in the language of the page
        const own = () => {
          const v = value();
          return isObject(v) ? String(langText(v as any, lang) ?? '') : typeof v === 'string' ? v : '';
        };
        const setOwn = (t: string) => {
          const v = isObject(value()) ? (value() as object) : {};
          set({ ...v, [langKey(v, lang) ?? lang]: t });
        };
        return wrap(<TextField label={label} placeholder={placeholder} hint={hint} error={error} value={own} onChangeText={setOwn} multiline={kind === 'lines'} minRows={rows} testID={id} />);
      }
    }
    if (kind === 'password' || (kind === 'auto' && f.secret)) return wrap(<PasswordField label={label} placeholder={placeholder} hint={hint} error={error} value={text} onChangeText={set} testID={id} onBlur={left} />);
    const keyboard = f.type === 'int' ? 'number' : f.type === 'number' ? 'decimal' : f.type === 'email' ? 'email' : 'default';
    return wrap(
      <TextField
        label={label} placeholder={placeholder} hint={hint} error={error} value={text} onChangeText={set} multiline={lines} minRows={lines ? rows : undefined} keyboardType={keyboard} testID={id} onBlur={left}
      />,
    );
  }
};

type InputArgs = { b: BlockArgs; label: string | (() => string); hint?: string; error: () => unknown; placeholder?: string; id?: string };

/**
 * Tags: chips (× takes one away) and a text where more are typed: a comma (or Enter) makes a chip of what is before it;
 * what is typed counts already (sent with the form without a comma).
 */
const TagsField = (p: InputArgs & { value: () => unknown; set: (v: unknown) => void }) => {
  const [typed, setTyped] = createSignal('');
  const union = (a: string[], b: string[]) => tagsOf([...a, ...b]);
  /** the chips: the tags of the value without those only typed */
  const chips = () => {
    const now = tagsOf(typed());
    return tagsOf(p.value()).filter((t) => !now.includes(t));
  };
  const change = (t: string) => {
    const base = chips();
    const cut = Math.max(t.lastIndexOf(','), t.lastIndexOf('，'), t.lastIndexOf('、'));
    const done = cut >= 0 ? union(base, tagsOf(t.slice(0, cut))) : base;
    const rest = cut >= 0 ? t.slice(cut + 1).trimStart() : t;
    setTyped(rest);
    p.set(union(done, tagsOf(rest)));
  };
  // the form emptied (after it was sent): so is the text
  createEffect(() => {
    if (!tagsOf(p.value()).length && untrack(typed)) setTyped('');
  });
  const remove = (t: string) => p.set(tagsOf(p.value()).filter((x) => x !== t));
  return (
    <Field label={p.label} error={p.error as any} hint={p.hint} testID={p.id && `${p.id}:field`}>
      <View style={{ gap: 8 }}>
        {() =>
          chips().length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {chips().map((t) => (
                <View testID={p.id && `${p.id}:tag:${t}`} onPress={() => remove(t)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: col('primaryBg') }}>
                  <Text style={{ fontSize: 13, color: col('text') }}>{t}</Text>
                  <Text style={{ fontSize: 13, color: col('textSecondary') }}>×</Text>
                </View>
              ))}
            </View>
          ) : null
        }
        <TextField value={typed} onChangeText={change} onSubmit={() => change(`${typed()},`)} placeholder={p.placeholder || say(p.b, 'form.tagsHint', 'Type, then a comma')} testID={p.id} />
      </View>
    </Field>
  );
};

/**
 * Lines (an invoice's items): a row of inputs for each, by the field's columns, × takes one away, + adds one; the
 * server leaves out the empty ones and checks the rest
 */
const LinesField = (p: InputArgs & { f: CollectionField; value: () => unknown; set: (v: unknown) => void; lang: string; choose: string }) => {
  const columns = p.f.columns || [];
  const rows = (): { [k: string]: unknown }[] => {
    let v = p.value();
    if (typeof v === 'string') {
      try {
        v = JSON.parse(v);
      } catch {
        v = [];
      }
    }
    return Array.isArray(v) ? v.filter(isObject) : [];
  };
  // a new form starts with one empty row; the count is what redraws (not the values typed)
  const count = createMemo(() => Math.max(rows().length, 1));
  const cell = (i: number, name: string, x: unknown) => {
    const all = rows();
    while (all.length <= i) all.push({});
    p.set(all.map((r, j) => (j === i ? { ...r, [name]: x === '' ? undefined : x } : r)));
  };
  const remove = (i: number) => p.set(rows().filter((_, j) => j !== i));
  const input = (i: number, c: (typeof columns)[number]) => {
    const id = p.id && `${p.id}:row:${i}:${c.name}`;
    const label = labelOf(c.label, p.lang) || c.name;
    const now = () => rows()[i]?.[c.name];
    const style = { flexGrow: c.width ?? 1, flexBasis: 0, minWidth: c.type === 'text' ? 140 : 90 };
    if (c.type === 'select')
      return (
        <View style={style}>
          <Select options={(c.options || []).map((o) => ({ value: o.value, label: labelOf(o.label, p.lang) || o.value }))} value={() => (typeof now() === 'string' ? (now() as string) : null)} onChange={(v) => cell(i, c.name, v)} placeholder={label} testID={id} />
        </View>
      );
    if (c.type === 'date')
      return (
        <View style={style}>
          <DatePicker value={() => dateOf(now(), true)} onChange={(d) => cell(i, c.name, ymd(d))} placeholder={label} testID={id} />
        </View>
      );
    return (
      <View style={style}>
        <TextField
          value={() => (now() === undefined || now() === null ? '' : String(now()))} onChangeText={(t) => cell(i, c.name, t)} placeholder={label}
          keyboardType={c.type === 'int' ? 'number' : c.type === 'number' ? 'decimal' : 'default'} testID={id}
        />
      </View>
    );
  };
  return (
    <Field label={p.label} error={p.error as any} hint={p.hint} testID={p.id && `${p.id}:field`}>
      <View style={{ gap: 8 }}>
        {() => {
          const n = count();
          return untrack(() =>
            Array.from({ length: n }, (_, i) => (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                {columns.map((c) => input(i, c))}
                <View testID={p.id && `${p.id}:remove:${i}`} onPress={() => remove(i)} style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: col('bgSecondary') }}>
                  <Text style={{ fontSize: 15, color: col('textSecondary') }}>×</Text>
                </View>
              </View>
            )),
          );
        }}
        <View testID={p.id && `${p.id}:add`} onPress={() => p.set([...rows(), ...(rows().length ? [] : [{}]), {}])} style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: col('primaryBg') }}>
          <Text style={{ fontSize: 14, color: col('primary') }}>{`+ ${say(p.b, 'form.addLine', 'Add a line')}`}</Text>
        </View>
      </View>
    </Field>
  );
};

/** Markdown for members: the text, a row that adds what Markdown writes (at the end), and its preview */
const MarkdownField = (p: InputArgs & { text: () => string; set: (v: unknown) => void; rows: number }) => {
  const [preview, setPreview] = createSignal(false);
  const add = (before: string, after = '', block = false) => {
    const t = p.text();
    p.set(block ? `${t}${t && !t.endsWith('\n') ? '\n' : ''}${before}${after}` : `${t}${before}${after}`);
  };
  const tools: [string, string, () => void][] = [
    ['bold', 'B', () => add(`**${say(p.b, 'form.mdBold', 'bold')}**`)],
    ['italic', 'I', () => add(`*${say(p.b, 'form.mdItalic', 'italic')}*`)],
    ['code', '`', () => add('`code`')],
    ['link', '🔗', () => add(`[${say(p.b, 'form.mdLink', 'link')}](https://)`)],
    ['list', '•', () => add('- ', '', true)],
    ['quote', '❝', () => add('> ', '', true)],
    ['heading', 'H', () => add('## ', '', true)],
    ['block', '{ }', () => add('```\n', '\n```\n', true)],
  ];
  const tool = (key: string, text: string, onPress: () => void) => (
    <View testID={p.id && `${p.id}:md-${key}`} onPress={onPress} style={{ minWidth: 32, height: 30, paddingHorizontal: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: col('bgSecondary') }}>
      <Text style={{ fontSize: 14, fontWeight: key === 'bold' ? '700' : '500', color: col('text') }}>{text}</Text>
    </View>
  );
  return (
    <View style={{ gap: 6 }}>
      {() =>
        preview() ? (
          <Field label={p.label} hint={p.hint} testID={p.id && `${p.id}:preview-box`}>
            <View style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: col('border'), minHeight: 80 }}>
              <Markdown text={p.text() || ' '} fontSize={15} />
            </View>
          </Field>
        ) : (
          <TextField label={p.label} placeholder={p.placeholder} hint={p.hint} error={p.error as any} value={p.text} onChangeText={p.set} multiline minRows={p.rows} testID={p.id} />
        )
      }
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {() => (preview() ? null : tools.map(([k, t, fn]) => tool(k, t, fn)))}
        <View style={{ flex: 1 }} />
        <Text testID={p.id && `${p.id}:preview`} onPress={() => setPreview(!preview())} style={{ fontSize: 13, color: col('primary'), paddingHorizontal: 6, paddingVertical: 4 }}>
          {() => (preview() ? say(p.b, 'form.mdEdit', 'Edit') : say(p.b, 'form.mdPreview', 'Preview'))}
        </Text>
      </View>
    </View>
  );
};

/**
 * An image or file field: the file is sent when it is chosen (/api/cms/upload, the server checks who may, the kind and
 * the size) and the record keeps its address (/api/cms/media/...). A file it already has is shown; × takes it away.
 */
const UploadField = (p: { b: BlockArgs; form: FormApi; f: CollectionField; label: string | (() => string); hint?: string; id?: string }): Child => {
  const { b, form, f } = p;
  const lang = b.ctx.lang;
  const images = f.type === 'image';
  const { exts, max } = uploadRules(f);
  const mb = Math.round((max / 1024 / 1024) * 10) / 10;
  const [pending, setPending] = createSignal<UploadFile[]>([]);
  const [refused, setRefused] = createSignal('');
  const saved = (): UploadFile[] => {
    const v = form.value(f.name);
    return typeof v === 'string' && v ? [{ id: 'saved', name: fileName(v), uri: assetUrl(v), url: v, status: 'done', progress: 1 }] : [];
  };
  /** the files being sent (or that failed), else the one of the record */
  const files = () => (pending().length ? pending() : saved());
  const onChange = (next: UploadFile[]) => {
    setRefused('');
    if (next.some((x) => x.status !== 'done')) return setPending(next);
    setPending([]);
    const last = next.filter((x) => x.url).pop();
    form.set(f.name, last ? last.url : null);
  };
  const badType = () => cmsText('form.badFileType', "Files of this kind can't be uploaded here ({types}).", lang, { types: exts.join(' ') });
  const send = (file: UploadFile, onProgress: (part: number) => void, signal: AbortSignal) => {
    const ext = (/\.[a-z0-9]{1,8}$/i.exec(file.name)?.[0] || '').toLowerCase();
    if (!exts.includes(ext)) return Promise.reject(new Error(badType()));
    const c = form.collection()?.name || '';
    const url = `${cmsServer()}/api/cms/upload?c=${encodeURIComponent(c)}&f=${encodeURIComponent(f.name)}`;
    return formUpload(url, { headers: authHeaders() })(file, onProgress, signal);
  };
  // the kinds the picker of the system offers (given ones only: any file otherwise)
  const types = images || !f.accept ? undefined : [...new Set(exts.map((x) => mimeType(x)).filter((x) => x !== 'application/octet-stream'))].join(',') || undefined;
  return (
    <Field label={p.label} error={() => refused() || form.error(f.name)} hint={p.hint} testID={p.id}>
      <Upload
        value={files} onChange={onChange} upload={send} accept={images ? 'images' : 'files'} types={types} multiple={false} max={1} maxSize={max}
        disabled={b.ctx.editing} testID={p.id}
        label={images ? cmsText('form.choosePicture', 'Choose a picture', lang) : cmsText('form.chooseFile', 'Choose a file', lang)}
        onReject={(items) => setRefused(items.some((x) => x.reason === 'size') ? cmsText('form.fileTooBig', 'The file is larger than {mb} MB.', lang, { mb }) : badType())}
      />
    </Field>
  );
};

// ---- FormSubmit

defineBlock({
  type: 'FormSubmit',
  label: L('blocks.sendButton', 'Send button'),
  category: 'form',
  icon: icons.send,
  styleKind: 'text',
  primary: 'text',
  // the fields of a Button: sends its form
  fields: [
    ...(getBlock('Button')?.fields || []).map((f) => (f.name === 'text' ? { ...f, default: L('blocks.send', 'Send') } : f.name === 'block' ? { ...f, default: true } : f)),
    { name: 'offWhen', type: 'expr', label: L('blocks.offWhen', 'Off when'), hint: L('blocks.offWhenHint', 'An expression: !form.valid') },
  ],
  render: (b) => {
    const form = formOf(b.ctx);
    const testID = b.ctx.editing ? b.testID : b.testID || `${form?.key || 'form'}.submit`;
    return buttonView({ ...b, testID }, form && !b.ctx.editing ? () => void form.submit() : undefined, undefined, form?.busy, b.node.props?.offWhen && !b.ctx.editing ? () => !!exprOf(b, 'offWhen') : undefined);
  },
});

// ---- Input: a value of the page's state (state.<name>): a search box, a filter; Enter runs its actions

defineBlock({
  type: 'Input',
  label: L('blocks.input', 'Input'),
  category: 'form',
  icon: icons.search,
  fields: [
    { name: 'name', type: 'plain', label: L('blocks.keptAsState', 'Kept as state.'), default: 'q', hint: L('blocks.otherBlocksReadIt', 'Other blocks read it: {{state.q}}') },
    { name: 'value', type: 'text', label: L('blocks.valueAtTheStart', 'Value at the start'), default: '', hint: L('blocks.theSearchOfThe', 'The search of the address: params.q') },
    { name: 'label', type: 'text', label: L('blocks.label', 'Label'), default: '' },
    { name: 'placeholder', type: 'text', label: L('blocks.placeholder', 'Placeholder'), default: L('blocks.search', 'Search') },
    {
      name: 'kind', type: 'select', label: L('blocks.kind2', 'Kind'), default: 'search',
      options: [
        { value: 'search', label: L('blocks.search', 'Search') },
        { value: 'text', label: L('blocks.text', 'Text') },
        { value: 'number', label: L('blocks.number', 'Number') },
      ],
    },
  ],
  events: ['submit', 'change'],
  render: (b) => {
    const name = String(untrack(() => b.get('name')) || 'q');
    const kind = String(untrack(() => b.get('kind')) || 'search');
    const start = untrack(() => b.get('value'));
    if (start !== undefined && start !== null && start !== '' && b.ctx.state()[name] === undefined) b.ctx.setState(name, kind === 'number' ? Number(start) || 0 : String(start));
    const submit = b.on('submit');
    const change = b.on('change');
    const id = b.ctx.editing ? undefined : b.testID || `input.${name}`;
    return (
      <View testID={b.ctx.editing ? b.testID : undefined} style={b.view}>
        <TextField
          label={textNow(b, 'label') || undefined} placeholder={textNow(b, 'placeholder') || undefined} testID={id}
          value={() => {
            const v = b.ctx.state()[name];
            return v === undefined || v === null ? '' : String(v);
          }}
          onChangeText={(t: string) => {
            b.ctx.setState(name, kind === 'number' ? (t.trim() === '' ? null : Number(t)) : t);
            change?.();
          }}
          keyboardType={kind === 'number' ? 'decimal' : 'default'}
          returnKey={kind === 'search' ? 'search' : 'done'}
          onSubmit={() => submit?.()}
          editable={!b.ctx.editing}
        />
      </View>
    );
  },
});

// ---- AutoRefresh: the data of the pages that are shown, loaded again every few seconds (a kitchen's orders, a status)

defineBlock({
  type: 'AutoRefresh',
  label: L('blocks.refreshByItself', 'Refresh by itself'),
  category: 'data',
  icon: icons.refreshCw,
  fields: [{ name: 'seconds', type: 'number', label: L('blocks.everySeconds', 'Every … seconds'), default: 10, min: 3, max: 3600 }],
  render: (b) => {
    const seconds = Math.min(3600, Math.max(3, num(untrack(() => b.get('seconds')), 10)));
    if (b.ctx.editing)
      return (
        <View testID={b.testID} style={{ alignSelf: 'flex-start', paddingVertical: 2, paddingHorizontal: 8, borderRadius: 10, backgroundColor: col('bgSecondary') }}>
          <Text style={{ fontSize: 11, color: col('textTertiary') }}>{say(b, 'blocks.refreshesEvery', 'Refreshes every {n} s', { n: seconds })}</Text>
        </View>
      );
    if (serverRequest()) return null;
    const timer = setInterval(() => {
      // a browser tab that isn't shown: not now
      if ((globalThis as any).document?.hidden) return;
      reloadPages();
    }, seconds * 1000);
    onCleanup(() => clearInterval(timer));
    return null;
  },
});

// ---- Choice: a value picked by the visitor, kept as state (state.size) or on the device (local.size); in a List each
// item has its own when the name has {{ }} (size_{{item.id}}: state['size_' + item.id])

/** the options of a Choice: a list of values, of { value, label }, or of records (valueField, labelField) */
const choiceOptions = (v: unknown, valueField: string, labelField: string, lang: string): { value: unknown; label: string }[] => {
  const list = Array.isArray(v) ? v : isObject(v) && Array.isArray((v as any).items) ? (v as any).items : [];
  return list.slice(0, 100).map((o: unknown) => {
    if (!isObject(o)) return { value: o, label: String(o ?? '') };
    const value = valueField in o ? (o as any)[valueField] : (o as any).value ?? (o as any).id;
    const raw = labelField in o ? (o as any)[labelField] : (o as any).label ?? (o as any).name ?? value;
    return { value, label: isObject(raw) ? langText(raw as any, lang) : String(raw ?? '') };
  });
};

defineBlock({
  type: 'Choice',
  label: L('blocks.choice', 'Choice'),
  category: 'form',
  icon: icons.listChecks ?? icons.check,
  fields: [
    { name: 'name', type: 'text', label: L('blocks.keptAs', 'Kept as'), default: 'choice', hint: L('blocks.keptAsHint', 'size (state.size of the page), local.size (on the device for every page); in a list: size_{{item.id}}') },
    { name: 'kind', type: 'select', label: L('blocks.kind2', 'Kind'), default: 'chips', options: [
      { value: 'chips', label: L('blocks.chips', 'Chips') },
      { value: 'segmented', label: L('blocks.segmented', 'Segments') },
      { value: 'stepper', label: L('blocks.stepper', 'A number with − and +') },
      { value: 'switch', label: L('blocks.switch', 'On or off') },
    ] },
    { name: 'options', type: 'json', label: L('blocks.options', 'Options'), default: ['S', 'M', 'L'], bindable: true, hint: L('blocks.optionsHint', 'A list of values or { value, label }, or records (item.specs, data.sizes)') },
    { name: 'valueField', type: 'plain', label: L('blocks.valueField', 'Value of a record'), default: 'value' },
    { name: 'labelField', type: 'plain', label: L('blocks.labelField', 'Label of a record'), default: 'label' },
    { name: 'value', type: 'text', label: L('blocks.valueAtTheStart', 'Value at the start'), default: '', hint: L('blocks.choiceStartHint', 'Empty: the first option (a stepper: min)') },
    { name: 'min', type: 'number', label: L('blocks.min', 'Least'), default: 1 },
    { name: 'max', type: 'number', label: L('blocks.max', 'Most'), default: 99 },
    { name: 'label', type: 'text', label: L('blocks.label', 'Label'), default: '' },
  ],
  events: ['change'],
  render: (b) => {
    const kind = String(untrack(() => b.get('kind')) || 'chips');
    const full = () => String(b.get('name') || 'choice');
    const local = () => full().startsWith('local.');
    const key = () => full().replace(/^(local|state)\./, '');
    const read = () => (local() ? localState() : b.ctx.state())[key()];
    const write = (v: unknown) => {
      if (local()) setLocal(key(), v);
      else b.ctx.setState(key(), v);
      change?.();
    };
    const change = b.on('change');
    const options = () => choiceOptions(b.get('options'), String(b.get('valueField') || 'value'), String(b.get('labelField') || 'label'), b.ctx.lang);
    // the value at the start (only when there is none yet)
    untrack(() => {
      if (b.ctx.editing || read() !== undefined) return;
      const start = b.get('value');
      const first = kind === 'stepper' ? num(b.get('min'), 1) : kind === 'switch' ? false : options()[0]?.value;
      // a start written as a text ({{spec.initial}}: '1') is the option whose value is 1
      const same = () => options().find((o) => String(o.value) === String(start));
      const v = start === undefined || start === null || start === '' ? first : kind === 'stepper' ? Number(start) : kind === 'switch' ? start === true || start === 'true' : same() ? same()!.value : start;
      if (v !== undefined) (local() ? setLocal(key(), v) : b.ctx.setState(key(), v));
    });
    const label = textNow(b, 'label');
    const id = b.testID || `choice.${untrack(full)}`;
    const head = label ? <Text style={{ fontSize: 13, color: col('textSecondary'), marginBottom: 6 }}>{label}</Text> : null;
    if (kind === 'stepper')
      return (
        <View testID={b.ctx.editing ? b.testID : undefined} style={{ ...b.view }}>
          {head}
          <Stepper testID={id} value={() => Number(read()) || 0} min={num(b.get('min'), 1)} max={num(b.get('max'), 99)} onChange={(v) => !b.ctx.editing && write(v)} />
        </View>
      );
    if (kind === 'switch')
      return (
        <View testID={b.ctx.editing ? b.testID : undefined} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', ...b.view }}>
          <Text style={{ fontSize: 15, color: col('text') }}>{label}</Text>
          <Switch testID={id} value={() => !!read()} onValueChange={(v: boolean) => !b.ctx.editing && write(v)} />
        </View>
      );
    const seg = kind === 'segmented';
    return (
      <View testID={b.ctx.editing ? b.testID : undefined} style={{ ...b.view }}>
        {head}
        <View testID={id} style={{ flexDirection: 'row', flexWrap: seg ? 'nowrap' : 'wrap', gap: seg ? 0 : 8, ...(seg ? { borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: col('primary') } : {}) }}>
          <For each={options}>
            {(o, i) => {
              const on = () => JSON.stringify(read() ?? null) === JSON.stringify(o.value ?? null);
              return (
                <View
                  testID={`${id}:${untrack(i)}`}
                  onPress={() => !b.ctx.editing && write(o.value)}
                  style={{
                    paddingHorizontal: 14, paddingVertical: 7, alignItems: 'center',
                    // as wide as its text at least (flex: 1 would be 0 wide in a row that gives the control no width)
                    ...(seg ? { flexGrow: 1, borderLeftWidth: untrack(i) ? 1 : 0, borderColor: col('primary') } : { borderRadius: 16, borderWidth: 1 }),
                    backgroundColor: () => (on() ? col('primary')() : seg ? 'transparent' : col('bgSecondary')()),
                    ...(seg ? {} : { borderColor: () => (on() ? col('primary')() : col('border')()) }),
                  }}
                >
                  {/* segments: the color of their border, seen on any page (the night page of a reader) */}
                  <Text style={{ fontSize: 14, color: () => (on() ? col('onPrimary')() : seg ? col('primary')() : col('text')()) }}>{o.label}</Text>
                </View>
              );
            }}
          </For>
        </View>
      </View>
    );
  },
});
