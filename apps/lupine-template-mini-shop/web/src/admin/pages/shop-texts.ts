import { shop, Text } from '../../../../app/src/shop.config';

// The admin pages show the texts of shop.config.ts in the language of the browser.
const chinese = () => typeof navigator === 'object' && navigator.language.toLowerCase().startsWith('zh');
export const L = (text: Text | undefined) => (text === undefined ? '' : typeof text === 'string' ? text : (chinese() && text.zh) || text.en);
/** cents as money: ¥28.00 */
export const money = (cents: number) => `${cents < 0 ? '-' : ''}${shop.currency}${(Math.abs(cents) / 100).toFixed(2)}`;

/** 'YYYY-MM-DD' of today, in the browser's time zone */
export const todayText = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** 'HH:MM' of an ISO time */
export const hhmm = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
