import { addLnTexts, addTexts, lang, lnZhHans, setLanguages } from 'lupine.native.components';
import { shop, Text } from '../shop.config';
import { zhCN } from './locales/zh-CN';

// English is in the code: t('cart.empty', 'The cart is empty'); here the other languages
addTexts('zh-CN', zhCN);
// and those of the controls (OK, Cancel, the months ...)
addLnTexts({ 'zh-Hans': lnZhHans });
setLanguages([
  { code: 'en', name: 'English' },
  { code: 'zh-CN', name: '简体中文' },
]);

const chinese = () => lang().toLowerCase().startsWith('zh');

/** a text of shop.config.ts in the language of the app */
export const L = (text: Text | undefined): string => (text === undefined ? '' : typeof text === 'string' ? text : (chinese() && text.zh) || text.en);

/** cents as money: ¥28.00 */
export const money = (cents: number) => `${cents < 0 ? '-' : ''}${shop.currency}${(Math.abs(cents) / 100).toFixed(2)}`;

/** 'YYYY-MM-DD' of a date (local time) */
export const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** the time of an ISO date, short: 'MM-DD HH:MM' */
export const shortTime = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
