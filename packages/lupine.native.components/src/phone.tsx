// A phone number with its country: PhoneInput (the flag and calling code in front, opens a list of the countries with
// a search; the number formatted as it is written in that country; the value in E.164: +8613800138000). The functions
// below it (parsePhone, formatPhone ...) are pure, for the component and its tests.
import { For, MaybeSignal, Platform, Text, View } from 'lupine.native.core';
import { createEffect, createMemo, createSignal, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { tr } from './i18n';
import { Icon } from './icons';
import { SearchInput } from './inputs';
import { countries, Country, mainOf } from './phone-data';
import { openSheet } from './sheet';
import { col, theme } from './theme';
import { ErrorText, Line, Str, TextField, val } from './ui';

export { countries } from './phone-data';
export type { Country } from './phone-data';

/** the flag of a country as an emoji ('CN' -> 🇨🇳) */
export const flagOf = (code: string) => String.fromCodePoint(...code.toUpperCase().split('').map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
export const countryOf = (code: string | undefined) => countries.find((c) => c.code === code?.toUpperCase());

/** how many digits a national number has at most */
const maxDigits = (c: Country | undefined) => (c?.format ? c.format.replace(/[^#]/g, '').length : 15 - (c?.dial.length ?? 0));
/** the trunk 0 in front of a national number is not part of it (but in Italy it is) */
const keepsZero = (c: Country | undefined) => c?.code === 'IT' || c?.code === 'VA';

/**
 * A number into its country and its national digits: '+86 138 0013 8000' -> CN, '13800138000'. Where countries share
 * a calling code, prefer (a country code) wins if it has it, otherwise the main one. Without + it is national (of prefer).
 */
export const parsePhone = (value: string, prefer?: string): { country: Country | undefined; national: string } => {
  const s = (value || '').trim();
  const preferred = countryOf(prefer);
  if (!s.startsWith('+')) {
    let national = s.replace(/\D/g, '');
    if (!keepsZero(preferred)) national = national.replace(/^0/, '');
    return { country: preferred, national };
  }
  const digits = s.replace(/\D/g, '');
  // the longest calling code that fits (at most 4 digits)
  for (let n = Math.min(4, digits.length); n >= 1; n--) {
    const dial = digits.slice(0, n);
    const all = countries.filter((c) => c.dial === dial);
    if (!all.length) continue;
    const country = all.find((c) => c.code === preferred?.code) ?? all.find((c) => c.code === mainOf[dial]) ?? all[0];
    return { country, national: digits.slice(n) };
  }
  return { country: preferred, national: digits };
};

/** national digits as they are written in the country ('13800138000', CN -> '138 0013 8000'); elsewhere 3 digits apart */
export const formatPhone = (national: string, country: Country | undefined) => {
  const d = national.replace(/\D/g, '');
  if (!d) return '';
  if (country?.format) {
    let i = 0;
    let out = '';
    for (const ch of country.format) {
      if (i >= d.length) break;
      if (ch === '#') out += d[i++];
      else out += ch;
    }
    return out + d.slice(i);
  }
  // no format of its own: the area (3 digits) apart from the rest
  return d.length <= 6 ? d : `${d.slice(0, 3)} ${d.slice(3)}`;
};

/** the number in E.164: CN + '13800138000' -> '+8613800138000'; '' without digits */
export const phoneValue = (country: Country | undefined, national: string) => {
  const d = national.replace(/\D/g, '');
  return d && country ? `+${country.dial}${d}` : d ? `+${d}` : '';
};

/** Is the number complete? With a known format: all its digits; otherwise 6 to 12 digits. */
export const isValidPhone = (country: Country | undefined, national: string) => {
  const n = national.replace(/\D/g, '').length;
  return country?.format ? n === maxDigits(country) : n >= 6 && n <= 12;
};

export interface PhoneInfo {
  country: Country | undefined;
  /** the national digits */
  national: string;
  valid: boolean;
}

export interface PhoneInputProps {
  /** E.164: '+8613800138000' (or a national number of the country shown) */
  value?: MaybeSignal<string>;
  onChange?: (value: string, info: PhoneInfo) => void;
  /** the country at the start, when value has none: 'US' */
  defaultCountry?: string;
  /** only these countries (ISO codes) */
  countries?: readonly string[];
  /** these first in the list */
  preferred?: readonly string[];
  label?: Str;
  error?: ErrorText;
  hint?: Str;
  placeholder?: Str;
  disabled?: MaybeSignal<boolean>;
  testID?: string;
}

/** a flag; Windows has no pictures of flags, it shows the code */
const Flag = (p: { code: () => string; size?: number }) =>
  Platform.OS === 'windows' ? (
    <Text style={{ fontSize: 11, fontWeight: '700', color: col('textSecondary'), width: 22, textAlign: 'center' }}>{p.code}</Text>
  ) : (
    <Text style={{ fontSize: p.size ?? 20 }}>{() => flagOf(p.code())}</Text>
  );

/** Opens the list of the countries with a search; answers with the ISO code, or null. */
export const pickCountry = (o: { value?: string; countries?: readonly string[]; preferred?: readonly string[]; title?: Str; testID?: string } = {}) => {
  const all = o.countries ? countries.filter((c) => o.countries!.includes(c.code)) : countries;
  const top = (o.preferred ?? []).map((code) => all.find((c) => c.code === code)).filter(Boolean) as Country[];
  const rest = all.filter((c) => !top.includes(c));
  const id = o.testID ?? 'country';
  return openSheet<string>({
    title: o.title ?? tr('ln.country', 'Country'),
    scroll: true,
    testID: `${id}-sheet`,
    render: (close) => {
      const [query, setQuery] = createSignal('');
      const match = (c: Country) => {
        const q = query().trim().toLowerCase().replace(/^\+/, '');
        return !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q || c.dial.startsWith(q);
      };
      const shown = createMemo(() => [...top, ...rest].filter(match));
      return (
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <SearchInput testID={`${id}-search`} value={query} onChangeText={setQuery} />
          <View style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: col('buttonBg') }}>
            <For each={shown} fallback={<Text style={{ padding: 16, textAlign: 'center', color: col('textTertiary') }}>{tr('ln.empty', 'Nothing here')}</Text>}>
              {(c, i) => (
                <View testID={`${id}-${c.code}`} onPress={() => close(c.code)}>
                  {i() > 0 && <Line style={{ marginLeft: 52 }} />}
                  <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 }}>
                    <Flag code={() => c.code} size={22} />
                    <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, color: col('text') }}>{c.name}</Text>
                    <Text style={{ fontSize: 15, color: col('textSecondary') }}>+{c.dial}</Text>
                    {c.code === o.value && <Icon name={icons.check} size={18} color={col('primary')} />}
                  </View>
                </View>
              )}
            </For>
          </View>
        </View>
      );
    },
  });
};

/**
 * A phone number with its country: <PhoneInput label='Phone' defaultCountry='US' value={phone} onChange={setPhone} />
 * The value is E.164 (+14155550123): a number pasted with + picks its country. testIDs: <testID> (the input),
 * <testID>-country (the button), the list: <testID>-country-sheet, -country-search, -country-<ISO>.
 */
export const PhoneInput = (p: PhoneInputProps) => {
  const start = parsePhone(p.value !== undefined ? val(p.value) : '', p.defaultCountry ?? 'US');
  const [country, setCountry] = createSignal<Country | undefined>(start.country ?? countryOf(p.defaultCountry ?? 'US'));
  const [national, setNational] = createSignal(start.national);
  const current = () => phoneValue(country(), national());
  // a new value from outside
  if (p.value !== undefined && typeof p.value === 'function')
    createEffect(() => {
      const v = val(p.value!);
      if (v === untrack(current)) return;
      const parsed = parsePhone(v, untrack(country)?.code);
      setCountry(parsed.country ?? untrack(country));
      setNational(parsed.national);
    });
  const emit = () => p.onChange?.(current(), { country: country(), national: national(), valid: isValidPhone(country(), national()) });
  const onText = (text: string) => {
    if (text.trim().startsWith('+')) {
      const parsed = parsePhone(text, country()?.code);
      if (parsed.country) setCountry(parsed.country);
      setNational(parsed.national.slice(0, maxDigits(parsed.country ?? country())));
    } else {
      let d = text.replace(/\D/g, '');
      if (!keepsZero(country())) d = d.replace(/^0/, '');
      setNational(d.slice(0, maxDigits(country())));
    }
    emit();
  };
  const choose = async () => {
    if (val(p.disabled ?? false)) return;
    const code = await pickCountry({ value: country()?.code, countries: p.countries, preferred: p.preferred, testID: p.testID && `${p.testID}-country` });
    if (!code) return;
    const c = countryOf(code);
    setCountry(c);
    setNational(national().slice(0, maxDigits(c)));
    emit();
  };
  const button = (
    <View testID={p.testID && `${p.testID}-country`} onPress={choose} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8, marginRight: 2, borderRightWidth: 1, borderRightColor: col('separator') }}>
      <Flag code={() => country()?.code ?? ''} />
      <Text testID={p.testID && `${p.testID}-dial`} style={{ fontSize: 16, color: () => theme().c.inputText }}>{() => (country() ? `+${country()!.dial}` : '+')}</Text>
      <Icon name={icons.chevronDown} size={14} color={col('textTertiary')} />
    </View>
  );
  return (
    <TextField
      testID={p.testID} label={p.label} error={p.error} hint={p.hint} keyboardType='number' editable={() => !val(p.disabled ?? false)}
      placeholder={p.placeholder ?? (() => formatPhone('5'.repeat(maxDigits(country())), country()).replace(/5/g, '0'))}
      prefix={button} value={() => formatPhone(national(), country())} onChangeText={onText}
    />
  );
};
