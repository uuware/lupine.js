export type PlatformOS = 'android' | 'ios' | 'macos' | 'windows' | 'harmony' | 'weapp' | 'douyin' | 'minigame' | 'web';

/** Set by the native shell; without it, it's the web (or SSR). */
const native = (globalThis as any).__lupine;

export const Platform = {
  OS: (native ? native.platform : 'web') as PlatformOS,
  /** Platform.select({ ios: 1, default: 0 }) */
  select: <T>(choices: { [K in PlatformOS]?: T } & { default?: T }): T | undefined =>
    Platform.OS in choices ? choices[Platform.OS] : choices.default,
};
