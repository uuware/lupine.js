import { languages, themes } from '../../index';
import { createGame } from '../../game';

// The languages and the colors of this app stay; a real game leaves both out.
export const game = createGame({ prefix: 'pebbles', title: () => 'Pebbles', languages, accent: { light: themes.light.c.primary, dark: themes.dark.c.primary } });
