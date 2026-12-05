import { addThemes, blendColor, deriveTheme, Theme, theme, themes } from '../index';

// The backgrounds that the Lupine games offer. Names are those of the texts settings.bg_<name>.

const presets: { [name: string]: [bg: string, text: string] } = {
  soft_yellow: ['#E8DFBE', '#332F24'],
  soft_gray: ['#F5F3EE', '#263238'],
  warm_gray: ['#DDD9D2', '#292725'],
  sage_green: ['#D3E0D5', '#243028'],
  lavender: ['#E9E4ED', '#302B35'],
  dark_coffee: ['#211E19', '#E9E2D6'],
  charcoal: ['#17191C', '#E6E8EA'],
  forest: ['#18201D', '#DDE8E2'],
  dark_plum: ['#1D1A24', '#E5DFED'],
  deep_sage: ['#2a2020', '#DEE9E1'],
};

const withAccent = (t: Theme, accent: string): Theme =>
  accent === t.c.primary ? t : { ...t, c: { ...t.c, primary: accent, link: accent, tabActive: accent, inputBorderFocus: accent, info: accent, primaryBg: blendColor(t.c.bg, accent, 0.15), selected: blendColor(t.c.bg, accent, 0.15) } };

const preset = (name: string, accent: string): Theme => {
  const [bg, text] = presets[name];
  const base = deriveTheme(name, { bg, primary: accent });
  const dark = base.mode === 'dark';
  const mix = (t: number) => blendColor(bg, text, t);
  return {
    ...base,
    c: {
      ...base.c, text, headerText: text, textSecondary: blendColor(text, bg, dark ? 0.38 : 0.42), textDisabled: blendColor(text, bg, dark ? 0.6 : 0.65), bgSecondary: bg, bgElevated: blendColor(bg, '#ffffff', dark ? 0.1 : 0.55),
      border: mix(dark ? 0.35 : 0.25), separator: mix(dark ? 0.18 : 0.12), hover: dark ? blendColor(bg, '#ffffff', 0.16) : mix(0.08), buttonBg: blendColor(bg, '#ffffff', dark ? 0.1 : 0.55),
    },
  };
};

/** The names of the presets for light or dark. */
export const themePresets = (mode: 'light' | 'dark') => Object.keys(presets).filter((name) => themes[name]?.mode === mode);
export const presetColors = (name: string) => presets[name];

let button = '#8d43bb';
export const addGameThemes = (accent: { light: string; dark: string }) => {
  button = accent.light;
  addThemes({
    light: withAccent(themes.light, accent.light),
    dark: withAccent(themes.dark, accent.dark),
    ...Object.fromEntries(Object.keys(presets).map((name) => [name, preset(name, accent[deriveTheme(name, { bg: presets[name][0] }).mode])])),
  });
};
/** backgroundColor and backgroundImage of the buttons of the games, and of what isn't open yet */
export const buttonColor = () => button;
export const buttonGradient = () => `linear-gradient(135deg, ${button} 0%, ${blendColor(button, '#000000', 0.22)} 100%)`;
export const lockedGradient = 'linear-gradient(135deg, #0a0b0b 0%, #2e354e 100%)';

/** backgroundImage of a page: a little light from the top left */
export const pageGradient = () => {
  const { c, mode } = theme();
  const [a, b] = mode === 'dark' ? [blendColor(c.bg, '#ffffff', 0.09), blendColor(c.bg, '#0f0f0f', 0.22)] : [blendColor(c.bg, '#efefef', 0.45), blendColor(c.bg, c.text, 0.08)];
  return `linear-gradient(165deg, ${a} 0%, ${c.bg} 60%, ${b} 100%)`;
};
