// The game: change this file (and levels.json) and it is another game of the same kind: other pictures (fruit,
// characters, holidays, the icons of a brand), another name, other colors, more or fewer helpers.
// The rules are in rules.ts; change them there for another kind of game (pairs instead of three, merging ...).
//
// A text is one string, or one per language: { en: 'Tile Match', zh: '叠叠消' } (zh is shown for Chinese).

export type Text = string | { en: string; zh?: string };

export interface TileKind {
  /** what is on the tile: an emoji or a short text (one or two characters) */
  face: string;
  /** the color of its edge */
  color: string;
}

export const config = {
  title: { en: 'Tile Match', zh: '叠叠消' } as Text,
  /** what the app stores is named after it; change it for another game */
  prefix: 'tile-match',
  /** the color of the buttons, in the light and the dark theme */
  accent: { light: '#e0702b', dark: '#f0915a' },
  /** the pictures: a level uses the first `kinds` of them, in an order of its own */
  tiles: [
    { face: '🍎', color: '#e5484d' },
    { face: '🍋', color: '#f5c400' },
    { face: '🍇', color: '#8e4ec6' },
    { face: '🥝', color: '#46a758' },
    { face: '🍑', color: '#f76b15' },
    { face: '🫐', color: '#3e63dd' },
    { face: '🍒', color: '#ce2c31' },
    { face: '🥕', color: '#ef5f00' },
    { face: '🌽', color: '#d6a400' },
    { face: '🍄', color: '#a1593c' },
    { face: '🌸', color: '#e93d82' },
    { face: '⭐', color: '#ffb224' },
    { face: '🍀', color: '#30a46c' },
    { face: '🐟', color: '#0090ff' },
  ] as TileKind[],
  /** the places in the tray below the board; full: the game is lost */
  tray: 7,
  /** how many alike leave the tray */
  match: 3,
  /** the helpers, how often in a level */
  tools: { undo: 3, shuffle: 2, aside: 1 },
  /** once in a level, after sharing the game: three tiles leave the full tray */
  revive: true,
  /** stars of a level: 3 without helpers, 2 with up to this many, 1 otherwise */
  twoStars: 2,
  /** the challenge of the day: made from the date, so it is the same for everybody */
  daily: { layers: 5, size: 6, kinds: 9 },
  share: { en: 'Can you clear this stack?', zh: '这一堆牌，你能清空吗？' } as Text,
  /** the links of the settings: put your own here before the game goes out (privacy and terms are pages of
   * uuware.com, support an e-mail to it, when they are left out) */
  links: { website: 'https://uuware.com' } as { privacy?: string; terms?: string; website?: string; support?: string },
};
