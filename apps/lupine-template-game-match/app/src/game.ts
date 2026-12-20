import { share } from 'lupine.native.core';
import { lang, router, t } from 'lupine.native.components';
import { createGame, createProgress } from 'lupine.native.components/game';
import { config, Text } from './game.config';
import { zhHans } from './locales/zh-Hans';

/** a text of game.config.ts in the language of the app */
export const L = (text: Text | undefined): string => (text === undefined ? '' : typeof text === 'string' ? text : (lang().toLowerCase().startsWith('zh') && text.zh) || text.en);

// English is in the code: t('play.tiles', 'Tiles'); the texts of the settings pages come with the game kit
export const game = createGame({
  prefix: config.prefix,
  title: () => L(config.title),
  texts: { 'zh-Hans': zhHans },
  languages: [
    { code: 'en', name: 'English' },
    { code: 'zh-Hans', name: '简体中文' },
  ],
  accent: config.accent,
  links: config.links,
  share: () => void shareGame(),
});

/** the levels that are solved, with their stars and best time */
export const progress = createProgress(game.store, '-levels');

/** the share menu of the platform (a mini game shares at once) */
export const shareGame = () => share({ title: L(config.title), text: L(config.share) }).catch(() => undefined);

/** to a page, with a click */
export const go = (path: string) => {
  game.play('click');
  router.push(path);
};

/** 'YYYY-MM-DD' of today (local time): the challenge of the day */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** the days whose challenge was solved */
export const dailyDone = () => game.store.getJson<string[]>('-daily', []);
export const markDaily = (day: string) => !dailyDone().includes(day) && game.store.setJson('-daily', [...dailyDone(), day].slice(-366));

export const levelTitle = (level: number) => t('play.level', 'Level {n}', { n: level });
export const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
