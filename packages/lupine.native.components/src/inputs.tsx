import { For, Handle, MaybeSignal, Show, Style, Text, TextInput, TextStyle, View } from 'lupine.native.core';
import { createMemo, createSignal, untrack } from 'lupine.core';
import { clamp, Option, Options, snapTo, toOptions } from './controls';
import { t, tr } from './i18n';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { ErrorText, Field, Icon, InputBox, Line, Str, TextField, val } from './ui';
import type { IconName } from './icons';
import * as icons from 'lupine.core/icons';

type FieldProps = Parameters<typeof TextField>[0];

export const SearchInput = (p: Omit<FieldProps, 'icon' | 'clearable'>) => <TextField icon={icons.search} clearable returnKey='search' placeholder={tr('ln.search', 'Search')} {...p} />;

export const PasswordField = (p: Omit<FieldProps, 'secureTextEntry' | 'right'>) => {
  const [hidden, setHidden] = createSignal(true);
  return (
    <TextField
      {...p} secureTextEntry={hidden}
      right={<View testID={p.testID && `${p.testID}-eye`} onPress={() => setHidden(!hidden())} style={{ padding: 4 }}><Icon name={() => (hidden() ? icons.eye : icons.eyeOff)} size={18} color={col('textTertiary')} /></View>}
    />
  );
};

/** A number that can be typed. What isn't one is dropped when the field is left. */
export const InputNumber = (p: {
  value: MaybeSignal<number>; onChange: (value: number) => void; min?: number; max?: number; step?: number; label?: Str; error?: ErrorText; hint?: Str; unit?: Str; testID?: string;
}) => {
  const { min = -Infinity, max = Infinity, step = 1 } = p;
  const [typed, setTyped] = createSignal<string | null>(null);
  const set = (v: number) => p.onChange(clamp(+v.toFixed(6), min, max));
  const commit = () => {
    const v = parseFloat((typed() || '').replace(',', '.'));
    if (typed() !== null && !Number.isNaN(v)) set(step >= 1 && min > -Infinity ? snapTo(v, min, max, step) : v);
    setTyped(null);
  };
  const button = (name: 'minus' | 'plus', by: number) => (
    <View testID={p.testID && `${p.testID}-${name}`} onPress={() => (commit(), set(val(p.value) + by))} style={{ width: 34, height: 32, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: col('separator') }}>
      <Icon name={name === 'minus' ? icons.minus : icons.plus} size={16} />
    </View>
  );
  return (
    <Field label={p.label} error={p.error} hint={p.hint} testID={p.testID}>
      <InputBox error={p.error} focused={() => typed() !== null} style={{ paddingHorizontal: 4 }}>
        {button('minus', -step)}
        <TextInput
          testID={p.testID} bare keyboardType='number' style={{ flex: 1, fontSize: 16, textAlign: 'center', color: col('inputText'), backgroundColor: col('inputBg') }}
          value={() => typed() ?? String(val(p.value))} onChangeText={setTyped} onBlur={commit} onSubmit={commit}
        />
        {p.unit && <Text style={{ fontSize: 14, color: col('textTertiary') }}>{p.unit}</Text>}
        {button('plus', step)}
      </InputBox>
    </Field>
  );
};

/** Words in a field. Enter or a comma adds one. */
export const TagInput = (p: {
  value: MaybeSignal<readonly string[]>; onChange: (tags: string[]) => void; max?: number; validate?: (tag: string) => boolean; label?: Str; error?: ErrorText; hint?: Str; placeholder?: Str; testID?: string;
}) => {
  const [text, setText] = createSignal('');
  const [focused, setFocused] = createSignal(false);
  const tags = () => val(p.value);
  const full = () => tags().length >= (p.max ?? Infinity);
  const add = (list: string[]) => {
    const next = [...tags()];
    for (const raw of list) {
      const tag = raw.trim();
      if (tag && next.length < (p.max ?? Infinity) && !next.some((x) => x.toLowerCase() === tag.toLowerCase()) && (!p.validate || p.validate(tag))) next.push(tag);
    }
    if (next.length !== tags().length) p.onChange(next);
  };
  const type = (value: string) => {
    const parts = value.split(/[,，、;；\n]/);
    setText(parts.pop()!);
    add(parts);
  };
  const submit = () => {
    add([text()]);
    setText('');
  };
  return (
    <Field label={p.label} error={p.error} hint={p.hint} testID={p.testID}>
      <InputBox focused={focused} error={p.error} style={{ flexWrap: 'wrap', gap: 6, paddingVertical: 5, paddingHorizontal: 6 }}>
        <For each={tags}>
          {(tag) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 28, borderRadius: 14, paddingLeft: 10, paddingRight: 4, backgroundColor: col('primaryBg') }}>
              <Text style={{ fontSize: 14, color: col('primary') }}>{tag}</Text>
              <View testID={p.testID && `${p.testID}-remove-${tag}`} onPress={() => p.onChange(tags().filter((x) => x !== tag))} style={{ padding: 3 }}>
                <Icon name={icons.x} size={14} color={col('primary')} />
              </View>
            </View>
          )}
        </For>
        <View style={{ flexGrow: 1, width: 90, height: 28, marginLeft: 4, justifyContent: 'center' }}>
          <TextInput
            testID={p.testID} bare editable={() => !full()} placeholder={() => (full() ? '' : val(p.placeholder ?? t('ln.addTag', 'Add…')))} placeholderColor={col('textTertiary')} returnKey='done'
            value={text} onChangeText={type} onSubmit={submit} onFocus={() => setFocused(true)} onBlur={() => (setFocused(false), submit())} style={{ fontSize: 15, color: col('inputText'), backgroundColor: col('inputBg') }}
          />
        </View>
      </InputBox>
    </Field>
  );
};

/** A text that becomes an input when it is pressed. onSave may return false (also later) to keep the old text. */
export const EditableLabel = (p: { value: MaybeSignal<string>; onSave: (value: string) => unknown; required?: boolean; placeholder?: string; style?: Style<TextStyle>; testID?: string }) => {
  const [editing, setEditing] = createSignal(false);
  const [text, setText] = createSignal('');
  const [pending, setPending] = createSignal<string | null>(null);
  const shown = () => pending() ?? val(p.value);
  const look: Style<TextStyle> = { fontSize: 16, color: col('text'), ...p.style };
  const start = () => {
    setText(shown());
    setEditing(true);
  };
  const save = async () => {
    if (!editing()) return;
    setEditing(false);
    const value = text().trim();
    if (value === shown() || (p.required && !value)) return;
    setPending(value);
    await Promise.resolve(p.onSave(value)).catch(() => {}); // not saved: the old text comes back
    setPending(null);
  };
  return (
    <View style={{ height: 34, alignSelf: 'flex-start', flexShrink: 1 }}>
      <Show
        when={editing}
        fallback={
          <View testID={p.testID} onPress={start} style={{ height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 5 }}>
            <Text numberOfLines={1} style={{ ...look, flexShrink: 1, color: () => (shown() ? val(look.color as MaybeSignal<string>) : theme().c.textTertiary) }}>{() => shown() || p.placeholder || ' '}</Text>
            <Icon name={icons.pencil} size={14} color={col('textTertiary')} />
          </View>
        }
      >
        <View style={{ height: 34, width: 190, justifyContent: 'center', paddingHorizontal: 5, borderRadius: 7, borderWidth: 1, borderColor: col('inputBorderFocus'), backgroundColor: col('inputBg') }}>
          <TextInput testID={p.testID && `${p.testID}-input`} bare autoFocus returnKey='done' placeholder={p.placeholder} value={text} onChangeText={setText} onSubmit={save} onBlur={save} style={{ ...look, backgroundColor: col('inputBg') }} />
        </View>
      </Show>
    </View>
  );
};

// ---- select

/** A field that shows a value and opens something. tags: the value as small tags with an x (instead of text). */
export const SelectBox = (p: {
  label?: Str; error?: ErrorText; hint?: Str; text: () => string; placeholder?: Str; icon?: IconName; disabled?: MaybeSignal<boolean>; onPress: () => void;
  tags?: () => { key: string | number; label: string; onRemove: () => void }[]; testID?: string;
}) => {
  const text = (
    <Text numberOfLines={1} testID={p.testID && `${p.testID}-text`} style={{ flex: 1, fontSize: 16, color: () => theme().c[p.text() ? 'inputText' : 'textTertiary'] }}>{() => p.text() || val(p.placeholder ?? t('ln.choose', 'Choose'))}</Text>
  );
  const tags = p.tags;
  return (
    <Field label={p.label} error={p.error} hint={p.hint} testID={p.testID}>
      <InputBox error={p.error} disabled={p.disabled} onPress={() => !val(p.disabled) && p.onPress()} testID={p.testID} style={tags ? { paddingVertical: 5 } : undefined}>
        {tags ? (
          <View style={{ flex: 1 }}>
            <Show when={() => tags().length > 0} fallback={text}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <For each={tags}>
                  {(tag) => (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 28, borderRadius: 14, paddingLeft: 10, paddingRight: 4, backgroundColor: col('primaryBg') }}>
                      <Text numberOfLines={1} style={{ fontSize: 14, color: col('primary') }}>{tag.label}</Text>
                      <View testID={p.testID && `${p.testID}-remove-${tag.key}`} onPress={() => !val(p.disabled) && tag.onRemove()} style={{ padding: 3 }}>
                        <Icon name={icons.x} size={14} color={col('primary')} />
                      </View>
                    </View>
                  )}
                </For>
              </View>
            </Show>
          </View>
        ) : (
          text
        )}
        <Icon name={p.icon ?? icons.chevronDown} size={18} color={col('textTertiary')} />
      </InputBox>
    </Field>
  );
};

type SelectProps<T> = {
  options: Options<T>; label?: Str; error?: ErrorText; hint?: Str; placeholder?: Str; title?: Str; disabled?: MaybeSignal<boolean>;
  /** an input above the options */
  search?: boolean;
  /** multiple: the chosen ones as small tags in the field, each with an x */
  tags?: boolean; testID?: string;
} & ({ multiple?: false; value: MaybeSignal<T | null>; onChange: (value: T) => void } | { multiple: true; value: MaybeSignal<readonly T[]>; onChange: (value: T[]) => void });

/** One or several of many options, in a sheet. Options with a group are under its header. */
export const Select = <T extends string | number>(p: SelectProps<T>) => {
  const options = toOptions(p.options);
  const on = (v: T) => (p.multiple ? val(p.value).includes(v) : val(p.value) === v);
  const open = async () => {
    const [picked, setPicked] = createSignal<readonly T[]>(p.multiple ? val(p.value) : []);
    const result = await openSheet<readonly T[]>({
      title: p.title ?? p.label,
      testID: p.testID && `${p.testID}-sheet`,
      done: p.multiple ? () => picked() : undefined,
      scroll: true,
      render: (close) => (
        <OptionList
          options={options} search={p.search} on={(v) => (p.multiple ? picked().includes(v) : on(v))} testID={p.testID}
          onPick={(v) => (p.multiple ? setPicked(picked().includes(v) ? picked().filter((x) => x !== v) : [...picked(), v]) : close([v]))}
        />
      ),
    });
    if (!result) return;
    if (p.multiple) p.onChange(options.map((o) => o.value).filter((v) => result.includes(v)));
    else p.onChange(result[0]);
  };
  const text = () => options.filter((o) => on(o.value)).map((o) => val(o.label)).join(', ');
  const tags =
    p.multiple && p.tags
      ? () => {
          const list = val(p.value);
          const change = p.onChange;
          return options.filter((o) => list.includes(o.value)).map((o) => ({ key: o.value, label: val(o.label), onRemove: () => change(val(p.value).filter((v) => v !== o.value)) }));
        }
      : undefined;
  return <SelectBox {...p} text={text} tags={tags} onPress={open} />;
};

/** the options under their headers, in the order in which the groups come first */
export const groupOptions = <T,>(options: Option<T>[]): { title?: string; options: Option<T>[] }[] => {
  const groups: { title?: string; options: Option<T>[] }[] = [];
  for (const o of options) {
    const title = o.group === undefined ? undefined : val(o.group);
    const group = groups.find((g) => g.title === title);
    if (group) group.options.push(o);
    else groups.push({ title, options: [o] });
  }
  return groups;
};

const OptionList = <T,>(p: { options: Option<T>[]; on: (v: T) => boolean; onPick: (v: T) => void; search?: boolean; testID?: string }) => {
  const [query, setQuery] = createSignal('');
  const shown = createMemo(() => p.options.filter((o) => val(o.label).toLowerCase().includes(query().toLowerCase())));
  const grouped = p.options.some((o) => o.group !== undefined);
  const card = (options: () => readonly Option<T>[]) => (
    <View style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: col('buttonBg') }}>
      <For each={options} fallback={<Text style={{ padding: 16, textAlign: 'center', color: col('textTertiary') }}>{tr('ln.empty', 'Nothing here')}</Text>}>
        {(o, i) => (
          <View testID={p.testID && `${p.testID}-${o.value}`} onPress={() => !o.disabled && p.onPick(o.value)} style={{ opacity: o.disabled ? 0.4 : 1 }}>
            <Show when={() => i() > 0}><Line style={{ marginLeft: 16 }} /></Show>
            <View style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: o.description ? 6 : 0 }}>
              {o.icon && <Icon name={o.icon} size={20} color={col('primary')} />}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 17, color: col('text') }}>{o.label}</Text>
                {o.description && <Text style={{ fontSize: 13, color: col('textTertiary') }}>{o.description}</Text>}
              </View>
              <Show when={() => p.on(o.value)}><Icon name={icons.check} size={20} color={col('primary')} /></Show>
            </View>
          </View>
        )}
      </For>
    </View>
  );
  return (
    <View style={{ paddingHorizontal: 16, gap: 12 }}>
      {p.search && <SearchInput value={query} onChangeText={setQuery} testID={p.testID && `${p.testID}-search`} />}
      {grouped
        ? () => {
            const groups = groupOptions(shown());
            return groups.length
              ? groups.map((g, i) => (
                  <View style={{ gap: 6 }}>
                    {g.title !== undefined && <Text testID={p.testID && `${p.testID}-group-${i}`} style={{ fontSize: 13, fontWeight: '600', color: col('textSecondary'), marginLeft: 16 }}>{g.title.toUpperCase()}</Text>}
                    {card(() => g.options)}
                  </View>
                ))
              : card(() => []);
          }
        : card(shown)}
    </View>
  );
};

// ---- forms

/** What is wrong with a value, or nothing; it may look at the other values (values), or answer later (a Promise). */
export type Rule<T> = (value: T, values: any) => string | null | undefined | false | Promise<string | null | undefined | false>;

/** What createForm checks with. Each one takes its own message as the last argument. */
export const rules = {
  required: (message?: string): Rule<any> => (v) => (v === null || v === undefined || v === false || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'string' && !v.trim())) && (message ?? t('ln.required', 'Required')),
  /** an empty text is fine, as in the ones below: see required */
  pattern: (regexp: RegExp, message?: string): Rule<string> => (v) => !!v && !regexp.test(v) && (message ?? t('ln.invalid', 'Not valid')),
  email: (message?: string): Rule<string> => rules.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, message),
  /** of a number, or the length of a text */
  min: (n: number, message?: string): Rule<any> => (v) => (typeof v === 'number' ? v < n && (message ?? t('ln.tooSmall', 'At least {n}', { n })) : !!v && v.length < n && (message ?? t('ln.tooShort', 'At least {n} characters', { n }))),
  max: (n: number, message?: string): Rule<any> => (v) => (typeof v === 'number' ? v > n && (message ?? t('ln.tooLarge', 'At most {n}', { n })) : !!v && v.length > n && (message ?? t('ln.tooLong', 'At most {n} characters', { n }))),
  /** the same as another field (a password typed again) */
  sameAs: (name: string, message?: string): Rule<any> => (v, values) => v !== values[name] && (message ?? t('ln.notSame', 'Not the same')),
};

type Rules<T> = { [K in keyof T]?: Rule<T[K]> | Rule<T[K]>[] };
export interface FormOptions<T> {
  /** what submit() does with valid values; what it throws is shown (a message), and { field: message } goes to those fields */
  onSubmit?: (values: T) => void | { [K in keyof T]?: string } | Promise<void | { [K in keyof T]?: string }>;
  /** an error is shown once its field was changed (the default), or once it lost the focus (blur) */
  showErrors?: 'change' | 'blur';
}
/**
 * The values of a form: const form = createForm({ name: '', age: 18 }, { name: rules.required(), age: rules.min(18) });
 *   <ScrollView {...form.scroll()}>   <TextField label='Name' {...form.text('name')} />   <Stepper {...form.field('age')} />
 *   <View ref={form.anchor('terms')}><Checkbox {...form.field('terms')} /></View>   <Button loading={form.submitting} onPress={form.submit} />
 * An error is shown once its field has been changed (or left, showErrors: 'blur'), or after validate() / submit(); submit()
 * scrolls to the first field with an error and puts the focus in it.
 */
export const createForm = <T extends { [name: string]: any }>(initial: T, checks: Rules<T> = {}, options: FormOptions<T> = {}) => {
  const signals = Object.fromEntries(Object.keys(initial).map((k) => [k, createSignal(initial[k])])) as any as { [K in keyof T]: [() => T[K], (v: T[K]) => void] };
  const [touched, setTouched] = createSignal<readonly (keyof T)[]>([]);
  // what came later: async rules, the server
  const [later, setLater] = createSignal<{ [K in keyof T]?: string }>({});
  const [checking, setChecking] = createSignal(0);
  const [submitting, setSubmitting] = createSignal(false);
  const [formError, setFormError] = createSignal('');
  const names = Object.keys(initial) as (keyof T)[];
  const value = <K extends keyof T>(name: K) => signals[name][0]();
  const values = () => Object.fromEntries(names.map((k) => [k, value(k)])) as T;
  const ruleList = (name: keyof T) => ([] as Rule<any>[]).concat((checks[name] as any) || []);
  /** the first message of the rules that answer now */
  const check = (name: keyof T): string => {
    for (const rule of ruleList(name)) {
      const message = rule(value(name), values());
      if (message && typeof message === 'string') return message;
    }
    return later()[name] ?? '';
  };
  /** all the rules, also those that answer later */
  const checkLater = async (name: keyof T): Promise<string> => {
    const now = untrack(() => check(name));
    if (now) return now;
    for (const rule of ruleList(name)) {
      const answer = untrack(() => rule(value(name), values()));
      if (answer && typeof answer === 'object' && 'then' in answer) {
        setChecking((n) => n + 1);
        try {
          const message = await answer;
          if (message) return message;
        } finally {
          setChecking((n) => n - 1);
        }
      }
    }
    return '';
  };
  const touch = (name: keyof T) => !untrack(touched).includes(name) && setTouched([...untrack(touched), name]);
  const error = (name: keyof T) => (touched().includes(name) ? check(name) : '');
  const set = <K extends keyof T>(name: K, v: T[K]) => {
    signals[name][1](v);
    if (untrack(later)[name] !== undefined) setLater({ ...untrack(later), [name]: undefined });
    if (options.showErrors !== 'blur') touch(name);
  };
  const leave = async (name: keyof T) => {
    touch(name);
    const message = await checkLater(name);
    if (message && !untrack(() => check(name))) setLater({ ...untrack(later), [name]: message });
  };
  // where the fields are: scroll to the first error
  const anchors: { [K in keyof T]?: Handle } = {};
  const inputs: { [K in keyof T]?: Handle } = {};
  let scroller: Handle | undefined;
  let scrollY = 0;
  let focusing: ReturnType<typeof setTimeout> | undefined;
  const reveal = (name: keyof T) => {
    const at = anchors[name] ?? inputs[name];
    if (scroller && at) {
      const top = scroller.measure().pageY;
      scroller.scrollTo({ y: Math.max(0, scrollY + at.measure().pageY - top - 24), animated: true });
    }
    // after the scroll; not if the error has gone by then (a reset, a change)
    clearTimeout(focusing);
    focusing = setTimeout(() => untrack(() => error(name)) && inputs[name]?.focus(), 250);
  };
  const validate = async () => {
    setTouched(names);
    const messages = await Promise.all(names.map(checkLater));
    const found: { [K in keyof T]?: string } = {};
    names.forEach((k, i) => messages[i] && !untrack(() => check(k)) && (found[k] = messages[i]));
    if (Object.keys(found).length) setLater({ ...untrack(later), ...found });
    const first = names.find((k, i) => messages[i]);
    if (first !== undefined) reveal(first);
    return first === undefined;
  };
  return {
    value,
    set,
    error,
    values,
    /** no rule has a message now (async rules are checked by validate and submit) */
    valid: () => names.every((k) => !check(k)),
    /** a value is not the one it started with */
    dirty: () => names.some((k) => value(k) !== initial[k]),
    /** while async rules answer */
    checking: () => checking() > 0,
    /** while onSubmit runs */
    submitting,
    /** what onSubmit threw */
    formError,
    /** Shows every error and goes to the first one; are there none? (sync, for rules that answer now) */
    validate: () => {
      setTouched(names);
      const first = names.find((k) => !!check(k));
      if (first !== undefined) reveal(first);
      return first === undefined;
    },
    /** validate with the async rules too */
    validateAll: validate,
    /** validate everything, then onSubmit; true: done */
    submit: async () => {
      if (untrack(submitting)) return false;
      setFormError('');
      if (!(await validate())) return false;
      if (!options.onSubmit) return true;
      setSubmitting(true);
      try {
        const answer = await options.onSubmit(untrack(values));
        if (answer && typeof answer === 'object' && Object.keys(answer).length) {
          setLater({ ...untrack(later), ...answer });
          const first = names.find((k) => (answer as any)[k]);
          if (first !== undefined) reveal(first);
          return false;
        }
        return true;
      } catch (e) {
        setFormError(String((e as Error)?.message ?? e));
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    /** messages of the server for fields: { mail: 'Taken' } (they go when the field is changed) */
    setErrors: (messages: { [K in keyof T]?: string }) => {
      setLater({ ...untrack(later), ...messages });
      setTouched([...new Set([...untrack(touched), ...(Object.keys(messages) as (keyof T)[])])]);
    },
    reset: () => {
      clearTimeout(focusing);
      names.forEach((k) => signals[k][1](initial[k]));
      setTouched([]);
      setLater({});
      setFormError('');
    },
    /** props of a control */
    field: <K extends keyof T>(name: K) => ({ value: () => value(name), onChange: (v: T[K]) => set(name, v), error: () => error(name) }),
    /** props of a text field (the focus goes there when its error is the first) */
    text: <K extends keyof T>(name: K) => ({
      value: () => String(value(name) ?? ''),
      onChangeText: (v: string) => set(name, v as T[K]),
      onBlur: () => void leave(name),
      error: () => error(name),
      ref: (h: Handle) => (inputs[name] = h),
    }),
    /** the ref of a view around a field that isn't a text field, to scroll to it */
    anchor: (name: keyof T) => (h: Handle) => (anchors[name] = h),
    /** props of the ScrollView around the form */
    scroll: () => ({ ref: (h: Handle) => (scroller = h), onScroll: (e: { y: number }) => (scrollY = e.y) }),
  };
};
