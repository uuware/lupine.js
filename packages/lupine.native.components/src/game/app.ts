import { Child, haptics } from 'lupine.native.core';
import { addLnTexts, languageNames, lnJa, lnZhHans, untrack } from 'lupine.core';
import { addTexts, setLanguages, Texts } from '../index';
import { gameTexts } from './locales';
import { createSounds, SoundName } from './sound';
import { createStore } from './store';
import { addGameThemes } from './themes';

// the names: languageNames of lupine.core
export const gameLanguages = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'de', 'fr', 'it', 'es', 'pt-BR', 'pt-PT', 'ru', 'tr', 'pl', 'nl', 'sv', 'no', 'da', 'fi', 'cs', 'id', 'vi', 'th', 'ms', 'fil', 'hi', 'uk', 'ro'].map(
  (code) => ({ code, name: languageNames[code] }),
);

/** Music in the background, if the game has some. */
export interface Music {
  play(): void;
  stop(): void;
  next?(): void;
  styles?: { id: string; name: () => string }[];
  /** what the styles are called in the settings, and the heading of their list */
  stylesTitle?: () => string;
  stylesHeading?: () => string;
  style?: () => string;
  setStyle?(id: string): void;
  volume?: () => number;
  setVolume?(v: number): void;
}

export interface GameOptions {
  /** of what is stored, such as 'sudoku' */
  prefix: string;
  title: () => string;
  /** language -> texts, over those that the games share */
  texts?: { [code: string]: Texts };
  languages?: { code: string; name: string }[];
  accent?: { light: string; dark: string };
  sounds?: { [name: string]: string };
  music?: Music;
  share?: () => void;
  links?: { privacy?: string; terms?: string; website?: string; support?: string };
  /** groups of rows that only this game has, on the page of the settings below the first group */
  settings?: () => Child;
}

/** Called once, before anything is shown: languages, themes, settings, sounds. */
export const createGame = (o: GameOptions) => {
  // the controls in the languages that lupine.core has (games have many languages)
  addLnTexts({ 'zh-Hans': lnZhHans, ja: lnJa });
  for (const code in gameTexts) addTexts(code, gameTexts[code]);
  for (const code in o.texts) addTexts(code, o.texts[code]);
  addGameThemes(o.accent ?? { light: '#8d43bb', dark: '#b27ad8' });
  setLanguages(o.languages ?? gameLanguages);
  const store = createStore(o.prefix);
  const [sound, setSound] = store.flag('-sfx');
  const [music, setMusic] = store.flag('-music');
  const [vibration, setVibration] = store.flag('-vibrate');
  const sounds = createSounds({ enabled: sound, files: o.sounds });
  const vibrate = (kind: Parameters<typeof haptics>[0] = 'medium') => untrack(vibration) && haptics(kind);
  return {
    ...o, store, sounds, sound, music: o.music, musicOn: music, vibration, vibrate, setSound,
    setMusic: (on: boolean) => {
      setMusic(on);
      if (on) o.music?.play();
      else o.music?.stop();
    },
    setVibration: (on: boolean) => {
      setVibration(on);
      if (on) vibrate();
    },
    play: (name: SoundName | (string & {}), p?: Parameters<typeof sounds.play>[1]) => sounds.play(name, p),
  };
};
export type Game = ReturnType<typeof createGame>;
