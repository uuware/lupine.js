// Autocomplete: a text field with suggestions under it, from a list or from a search (also one that takes a while).
import { Child, Handle, insets, MaybeSignal, onBack, ScrollView, Spinner, StyleProp, Text, TextInput, TextInputProps, View, ViewStyle, windowInfo } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { t } from './i18n';
import { Icon, IconName } from './icons';
import { openSoft, Rect } from './popups';
import { col, theme } from './theme';
import { ErrorText, Field, InputBox, Str, val } from './ui';

export interface AutocompleteOption {
  label: string;
  /** what onSelect gets and the testID ends with (default the label) */
  value?: string;
  /** a second, smaller line */
  description?: string;
  icon?: IconName;
  disabled?: boolean;
}
/** a text, or { label, value, description, icon } */
export type AutocompleteItem = string | AutocompleteOption;
type Found = AutocompleteOption & { value: string };

export const toAutocompleteOption = (o: AutocompleteItem): Found => (typeof o === 'string' ? { label: o, value: o } : { ...o, value: o.value ?? o.label });

/** where the typed text is in a label, and how good that is: 0 at the start, 1 at the start of a word, 2 inside, -1 nowhere */
export const matchRank = (label: string, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const l = label.toLowerCase();
  const i = l.indexOf(q);
  if (i < 0) return -1;
  return i === 0 ? 0 : /[\s\-_.,/(]/.test(l[i - 1]) ? 1 : 2;
};

/** the options that have the typed text, those that start with it first, at most max of them */
export const filterOptions = (list: readonly AutocompleteItem[], query: string, max = Infinity, filter?: (option: Found, query: string) => boolean): Found[] => {
  const all = list.map(toAutocompleteOption);
  if (filter) return all.filter((o) => filter(o, query)).slice(0, max);
  return all
    .map((o, i) => ({ o, i, rank: matchRank(o.label, query) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .slice(0, max)
    .map((x) => x.o);
};

/** a text in parts, those that are the typed text (any case) marked: to show them in bold */
export const matchParts = (text: string, query: string): { text: string; match: boolean }[] => {
  const q = query.trim().toLowerCase();
  const lower = text.toLowerCase();
  // a few letters change their length in lower case: then nothing is marked
  if (!q || lower.length !== text.length) return [{ text, match: false }];
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (let i = lower.indexOf(q); i >= 0; i = lower.indexOf(q, i + q.length)) {
    if (i > from) parts.push({ text: text.slice(from, i), match: false });
    parts.push({ text: text.slice(i, i + q.length), match: true });
    from = i + q.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false });
  return parts;
};

export interface AutocompleteProps {
  /** the text in the field; without it the field keeps its own */
  value?: MaybeSignal<string>;
  onChangeText?: (text: string) => void;
  /** the suggestions, filtered by what is typed (see filter) */
  options?: MaybeSignal<readonly AutocompleteItem[]>;
  /** or a search: the suggestions for a text, now or later (a Promise); a spinner shows while it runs */
  search?: (query: string) => readonly AutocompleteItem[] | Promise<readonly AutocompleteItem[]>;
  /** ms after the last key before search runs (default 250; options: 0) */
  debounce?: number;
  /** an option is chosen; the field gets its label */
  onSelect?: (option: AutocompleteOption & { value: string }) => void;
  /** the letters it takes before suggestions show (default 1; 0: also on focus, all options) */
  minChars?: number;
  /** at most so many suggestions (default 8) */
  maxItems?: number;
  /** of the list: more scrolls (default 300) */
  maxHeight?: number;
  /** instead of "has the text" (options only) */
  filter?: (option: AutocompleteOption & { value: string }, query: string) => boolean;
  /** the typed part in bold (default true) */
  highlight?: boolean;
  /** shown when nothing matches; without it the list hides */
  emptyText?: Str;
  /** Enter chooses the first suggestion (shown marked) */
  autoSelect?: boolean;
  clearable?: boolean;
  placeholder?: Str;
  label?: Str;
  hint?: Str;
  error?: ErrorText;
  icon?: IconName;
  disabled?: MaybeSignal<boolean>;
  autoFocus?: boolean;
  keyboardType?: TextInputProps['keyboardType'];
  returnKey?: TextInputProps['returnKey'];
  onSubmit?: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  containerStyle?: StyleProp<ViewStyle>;
  /** the input; the list is `${testID}-list`, a suggestion `${testID}-option-${value}` */
  testID?: string;
}

const shadow = '0 6px 24px rgba(0,0,0,0.25)';

/**
 * A text field that suggests while it is typed into:
 *   <Autocomplete label='Fruit' options={['Apple', 'Banana']} value={text} onChangeText={setText} onSelect={(o) => ...} />
 *   <Autocomplete search={(q) => fetchCities(q)} minChars={2} emptyText='No city' />
 * The list is an overlay under the field (over it if there is no room below); the back button and Escape close it.
 */
export const Autocomplete = (p: AutocompleteProps) => {
  const [own, setOwn] = createSignal('');
  const text = () => (p.value === undefined ? own() : val(p.value));
  const minChars = p.minChars ?? 1;
  const max = p.maxItems ?? 8;
  const [query, setQuery] = createSignal('');
  // typed into since it was opened, or focused with minChars 0; a choice, Enter or the back button close it
  const [open, setOpen] = createSignal(false);
  // the field has the focus, or had it a moment ago (a press on the list takes it away on some platforms)
  const [active, setActive] = createSignal(false);
  const [focused, setFocused] = createSignal(false);
  const [found, setFound] = createSignal<Found[]>([]);
  const [searched, setSearched] = createSignal<string | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [rect, setRect] = createSignal<Rect | null>(null);
  let box: Handle | undefined;
  let input: Handle | undefined;

  const enough = () => query().trim().length >= minChars;
  const items = createMemo<Found[]>(() => (p.search ? found() : enough() ? filterOptions(val(p.options ?? []), query(), max, p.filter) : []));
  const empty = () => p.emptyText !== undefined && !loading() && !items().length && (!p.search || searched() === query());
  const visible = () => active() && open() && enough() && !val(p.disabled ?? false) && (items().length > 0 || loading() || empty());

  // ---- search
  let timer: any;
  let ticket = 0;
  const run = (q: string) => {
    clearTimeout(timer);
    const mine = ++ticket;
    if (q.trim().length < minChars) {
      setLoading(false);
      setFound([]);
      return;
    }
    timer = setTimeout(async () => {
      try {
        const result = p.search!(q);
        if (result && typeof (result as Promise<unknown>).then === 'function') setLoading(true);
        const list = await result;
        if (mine === ticket) setFound((list || []).map(toAutocompleteOption).slice(0, max));
      } catch {
        if (mine === ticket) setFound([]);
      }
      if (mine === ticket) {
        setSearched(q);
        setLoading(false);
      }
    }, p.debounce ?? 250);
  };
  onCleanup(() => {
    clearTimeout(timer);
    ticket++;
  });

  const measure = () => {
    if (!box) return;
    const m = box.measure();
    setRect({ x: m.pageX, y: m.pageY, width: m.width, height: m.height });
  };
  const change = (value: string) => {
    if (p.value === undefined) setOwn(value);
    p.onChangeText?.(value);
    setQuery(value);
    setOpen(true);
    measure();
    if (p.search) run(value);
  };
  const select = (o: Found) => {
    if (o.disabled) return;
    setOpen(false);
    if (p.value === undefined) setOwn(o.label);
    p.onChangeText?.(o.label);
    setQuery(o.label);
    p.onSelect?.(o);
  };
  const submit = (value: string) => {
    const first = items().find((o) => !o.disabled);
    if (p.autoSelect && visible() && first) return select(first);
    setOpen(false);
    p.onSubmit?.(value);
  };

  // ---- focus: a press on the list may take it from the field for a moment
  let held = false;
  let leave: any;
  const focus = () => {
    clearTimeout(leave);
    setFocused(true);
    setActive(true);
    measure();
    if (minChars === 0 && !untrack(open)) {
      setQuery(untrack(text));
      setOpen(true);
      if (p.search) run(untrack(text));
    }
    p.onFocus?.();
  };
  const blur = () => {
    setFocused(false);
    clearTimeout(leave);
    leave = setTimeout(() => !held && setActive(false), 300);
    p.onBlur?.();
  };
  const touchList = (type: string) => {
    held = type === 'start';
    if (held) return clearTimeout(leave);
    // after the press of an option (if it was one): still open, so it was a scroll; the field gets the focus back
    clearTimeout(leave);
    leave = setTimeout(() => {
      if (focused()) return;
      if (open()) input?.focus();
      else setActive(false);
    }, 60);
  };
  onCleanup(() => clearTimeout(leave));

  // the field may move: the keyboard comes, the page scrolls to it, the window changes
  createEffect(() => {
    insets();
    windowInfo();
    if (!untrack(visible)) return;
    const wait = setTimeout(measure, 150);
    onCleanup(() => clearTimeout(wait));
  });

  // ---- the list
  const rowHeight = () => (items().some((o) => o.description) ? 58 : 44);
  const place = () => {
    const r = rect();
    if (!r) return null;
    const rows = items().length || 1;
    const want = Math.min(rows * rowHeight() + 8, p.maxHeight ?? 300);
    const top = insets().top + 8;
    const bottom = windowInfo().height - insets().bottom - 8;
    const below = bottom - (r.y + r.height + 4);
    const above = r.y - 4 - top;
    const up = want > below && above > below;
    const height = Math.max(0, Math.min(want, up ? above : below));
    return { x: r.x, y: up ? r.y - 4 - height : r.y + r.height + 4, width: r.width, height };
  };
  const id = (part: string) => p.testID && `${p.testID}-${part}`;
  const row = (o: Found, i: number) => {
    const marked = p.autoSelect && i === items().findIndex((x) => !x.disabled);
    const q = query();
    return (
      <View
        testID={id(`option-${o.value}`)} onPress={() => select(o)}
        style={{ height: rowHeight(), flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, opacity: o.disabled ? 0.4 : 1, backgroundColor: marked ? col('selected') : 'transparent' }}
      >
        {o.icon && <Icon name={o.icon} size={18} color={col('textSecondary')} />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={{ fontSize: 16, color: col('text') }}>
            {p.highlight === false ? o.label : matchParts(o.label, q).map((part) => (part.match ? <Text style={{ fontWeight: '700', color: col('primary') }}>{part.text}</Text> : part.text))}
          </Text>
          {o.description && <Text numberOfLines={1} style={{ fontSize: 13, color: col('textTertiary') }}>{o.description}</Text>}
        </View>
      </View>
    );
  };
  const note = (child: Child, testID?: string) => (
    <View testID={testID} style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 }}>{child}</View>
  );

  let closeList: (() => void) | null = null;
  const show = () =>
    openSoft((shown, close) => {
      let gone = false;
      onCleanup(() => (gone = true));
      onBack(() => (gone || !open() ? false : void setOpen(false)));
      return (
        <View
          testID={id('list')} catchTouches transition={120} onTouch={(e) => touchList(e.type)}
          style={{
            position: 'absolute', left: () => place()?.x ?? 0, top: () => place()?.y ?? 0, width: () => place()?.width ?? 0, height: () => place()?.height ?? 0,
            borderRadius: 10, overflow: 'hidden', boxShadow: shadow, opacity: () => (shown() && place() ? 1 : 0),
            backgroundColor: () => theme().c[theme().mode === 'dark' ? 'buttonBg' : 'bgElevated'],
          }}
        >
          <ScrollView style={{ flex: 1 }}>
            <View style={{ paddingVertical: 4 }}>
              {() => {
                const list = items();
                if (list.length) return list.map(row);
                if (loading()) return note([<Spinner size='small' style={{ color: col('textTertiary') }} />, <Text style={{ fontSize: 15, color: col('textTertiary') }}>{t('ln.loading', 'Loading…')}</Text>], id('loading'));
                return note(<Text testID={id('empty-text')} numberOfLines={1} style={{ fontSize: 15, color: col('textTertiary') }}>{p.emptyText ?? ''}</Text>, id('empty'));
              }}
            </View>
          </ScrollView>
        </View>
      );
    });
  createEffect(() => {
    const on = visible();
    untrack(() => {
      if (on && !closeList) closeList = show();
      else if (!on && closeList) {
        closeList();
        closeList = null;
      }
    });
  });
  onCleanup(() => closeList?.());

  return (
    <Field label={p.label} error={p.error} hint={p.hint} style={p.containerStyle} testID={p.testID}>
      <View ref={(h) => (box = h)}>
        <InputBox focused={focused} error={p.error} disabled={p.disabled}>
          {p.icon && <Icon name={p.icon} size={18} color={col('textTertiary')} />}
          <TextInput
            ref={(h) => (input = h)} testID={p.testID} bare value={text} onChangeText={change} onSubmit={submit} onFocus={focus} onBlur={blur}
            placeholder={p.placeholder} placeholderColor={col('textTertiary')} editable={() => !val(p.disabled ?? false)} autoFocus={p.autoFocus} keyboardType={p.keyboardType} returnKey={p.returnKey}
            style={{ flex: 1, fontSize: 16, color: col('inputText'), backgroundColor: col('inputBg') }}
          />
          {() => (loading() ? <Spinner size='small' testID={id('spinner')} style={{ color: col('textTertiary') }} /> : null)}
          {p.clearable && (() => (text() && !val(p.disabled ?? false) ? <View testID={id('clear')} onPress={() => change('')} style={{ padding: 4 }}><Icon name={icons.x} size={16} color={col('textTertiary')} /></View> : null))}
        </InputBox>
      </View>
    </Field>
  );
};
