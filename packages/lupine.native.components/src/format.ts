// Numbers, sizes and times as people read them: formatNumber (1,234.5, 1.2K), formatFileSize (1.5 MB), relativeTime
// ('3 minutes ago', 'in 2 days') in the language of the app. Hermes and QuickJS of the apps have no Intl: the words are
// texts of the package (t('ln.…')); where Intl.RelativeTimeFormat is there (the web), it is used.
import { lang, t } from 'lupine.core';

export interface NumberFormat {
  /** digits after the point; default: as the number has them (at most 3), 1 with compact */
  decimals?: number;
  /** at most so many digits after the point, without zeros at the end (12345.678 with 2: 12,345.68) */
  maxDecimals?: number;
  /** 1.2K, 3.4M, 5B, 6T */
  compact?: boolean;
  /** between groups of three digits, default ','; '' for none */
  separator?: string;
  /** default '.' */
  point?: string;
}

const units = ['', 'K', 'M', 'B', 'T'];
/** 1234.5 -> '1,234.5'; { compact: true }: 1234 -> '1.2K', 2500000 -> '2.5M' */
export const formatNumber = (n: number, o: NumberFormat = {}): string => {
  if (!Number.isFinite(n)) return String(n);
  const sign = n < 0 ? '-' : '';
  let v = Math.abs(n);
  let unit = 0;
  let decimals = o.decimals ?? o.maxDecimals;
  if (o.compact) {
    decimals ??= 1;
    while (unit < units.length - 1 && Number(v.toFixed(decimals)) >= 1000) {
      v /= 1000;
      unit++;
    }
  }
  let text = decimals === undefined ? String(Math.round(v * 1000) / 1000) : v.toFixed(decimals);
  if (o.compact || o.decimals === undefined) text = text.includes('.') && !/e/.test(text) ? text.replace(/\.?0+$/, '') : text;
  const [whole, part] = text.split('.');
  const sep = o.separator ?? ',';
  const grouped = sep && !/e/.test(whole) ? whole.replace(/\B(?=(\d{3})+$)/g, sep) : whole;
  const result = sign + grouped + (part ? (o.point ?? '.') + part : '') + units[unit];
  return result === '-0' ? '0' : result;
};

const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
/**
 * 1536 -> '1.5 KB', 1500000 -> '1.4 MB' (1 KB = 1024 B; si: 1000). lupine.core's formatBytes says KiB, MiB.
 */
export const formatFileSize = (bytes: number, o: { decimals?: number; si?: boolean } = {}): string => {
  const k = o.si ? 1000 : 1024;
  let v = Math.abs(bytes) || 0;
  let i = 0;
  while (i < sizes.length - 1 && v >= k) {
    v /= k;
    i++;
  }
  const text = i ? String(Number(v.toFixed(o.decimals ?? 1))) : String(Math.round(v));
  return `${bytes < 0 ? '-' : ''}${text} ${sizes[i]}`;
};

// ---- relative times

export type TimeUnit = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';
const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const day = 24 * hour;
/** how long, up to where the next unit is used (as people say it: 50 minutes, then 1 hour) */
const steps: [TimeUnit, number, number][] = [
  ['second', second, 45 * second],
  ['minute', minute, 45 * minute],
  ['hour', hour, 22 * hour],
  ['day', day, 7 * day],
  ['week', 7 * day, 30 * day],
  ['month', 30.44 * day, 365 * day],
  ['year', 365.25 * day, Infinity],
];

/** ms (negative: in the past) -> 3 minutes: { value: -3, unit: 'minute' }; less than 45 seconds: value 0 ('now') */
export const relativeParts = (ms: number): { value: number; unit: TimeUnit } => {
  const a = Math.abs(ms);
  if (a < 45 * second) return { value: 0, unit: 'second' };
  const [unit, size] = steps.find((s) => a < s[2])!;
  const value = Math.max(1, Math.round(a / size));
  return { value: ms < 0 ? -value : value, unit };
};

const unitText = (unit: TimeUnit, n: number): string => {
  const one = n === 1;
  switch (unit) {
    case 'second': return one ? t('ln.relSecond', '{n} second', { n }) : t('ln.relSeconds', '{n} seconds', { n });
    case 'minute': return one ? t('ln.relMinute', '{n} minute', { n }) : t('ln.relMinutes', '{n} minutes', { n });
    case 'hour': return one ? t('ln.relHour', '{n} hour', { n }) : t('ln.relHours', '{n} hours', { n });
    case 'day': return one ? t('ln.relDay', '{n} day', { n }) : t('ln.relDays', '{n} days', { n });
    case 'week': return one ? t('ln.relWeek', '{n} week', { n }) : t('ln.relWeeks', '{n} weeks', { n });
    case 'month': return one ? t('ln.relMonth', '{n} month', { n }) : t('ln.relMonths', '{n} months', { n });
    case 'year': return one ? t('ln.relYear', '{n} year', { n }) : t('ln.relYears', '{n} years', { n });
  }
};
/** with the texts of the package: 'just now', '3 minutes ago', 'in 2 days' */
export const relativeWords = (value: number, unit: TimeUnit): string =>
  value === 0 ? t('ln.relNow', 'just now') : value < 0 ? t('ln.relAgo', '{t} ago', { t: unitText(unit, -value) }) : t('ln.relIn', 'in {t}', { t: unitText(unit, value) });

const formats = new Map<string, any>();
const intl = (code: string): any => {
  const I = (globalThis as any).Intl;
  if (!I || typeof I.RelativeTimeFormat !== 'function') return null;
  if (!formats.has(code)) {
    try {
      formats.set(code, new I.RelativeTimeFormat(code, { numeric: 'auto' }));
    } catch {
      formats.set(code, null);
    }
  }
  return formats.get(code);
};

/**
 * '3 minutes ago', 'in 2 days', 'just now' (under 45 seconds), in the language of the app. words: always the texts of
 * the package, not Intl.RelativeTimeFormat (where there is one).
 */
export const relativeTime = (date: Date | number | string, o: { now?: number; words?: boolean } = {}): string => {
  const time = date instanceof Date ? date.getTime() : typeof date === 'number' ? date : Date.parse(date);
  if (Number.isNaN(time)) return '';
  const { value, unit } = relativeParts(time - (o.now ?? Date.now()));
  const f = o.words ? null : intl(lang());
  return f ? f.format(value, unit) : relativeWords(value, unit);
};

/** ms until what relativeTime says changes (at most an hour): when a <Time> looks again */
export const relativeRefresh = (ms: number): number => {
  const a = Math.abs(ms);
  return a < hour ? 10 * second : a < day ? 5 * minute : hour;
};
