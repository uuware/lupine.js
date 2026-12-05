import { MediaQueryMaxWidth } from 'lupine.core';
import { windowInfo } from './app-services';

// A style value by the width of the window, with the breakpoints of the web pages (MediaQueryMaxWidth of lupine.core):
// flexDirection: media({ base: 'column', mobileAbove: 'row' }). On native platforms and in a browser it follows the
// window; the page that a server renders gets css rules (@media), so it shows the right one before any script runs.

/** a value, or a function of signals (col('text')) */
type Value<T> = T | (() => T);
export interface MediaValues<T> {
  base: Value<T>;
  /** wider than MediaQueryMaxWidth.MobileMax (767px): isWide() */
  mobileAbove?: Value<T>;
  /** wider than TabletMax (991px) */
  tabletAbove?: Value<T>;
  /** wider than DesktopMax (1399px) */
  desktopAbove?: Value<T>;
}
const read = <T>(value: Value<T>): T => (typeof value === 'function' ? (value as () => T)() : value);
/** steps: for the renderer, which gives them to hosts that write css rules (setMedia) */
export type MediaValue<T> = (() => T) & { media: MediaValues<T>; steps: () => { base: T; steps: [number, T][] } };

/** the base value, then [the smallest width, value] of mobileAbove, tabletAbove, desktopAbove; functions are read */
export const mediaSteps = <T>(values: MediaValues<T>): { base: T; steps: [number, T][] } => {
  const steps: [number, Value<T> | undefined][] = [
    [Number.parseInt(MediaQueryMaxWidth.MobileMax) + 1, values.mobileAbove],
    [Number.parseInt(MediaQueryMaxWidth.TabletMax) + 1, values.tabletAbove],
    [Number.parseInt(MediaQueryMaxWidth.DesktopMax) + 1, values.desktopAbove],
  ];
  return { base: read(values.base), steps: steps.filter((step) => step[1] !== undefined).map(([from, v]) => [from, read(v!)]) };
};

export const media = <T>(values: MediaValues<T>): MediaValue<T> => {
  const pick = () => {
    const width = windowInfo().width;
    let value = values.base;
    if (width >= Number.parseInt(MediaQueryMaxWidth.MobileMax) + 1 && values.mobileAbove !== undefined) value = values.mobileAbove;
    if (width >= Number.parseInt(MediaQueryMaxWidth.TabletMax) + 1 && values.tabletAbove !== undefined) value = values.tabletAbove;
    if (width >= Number.parseInt(MediaQueryMaxWidth.DesktopMax) + 1 && values.desktopAbove !== undefined) value = values.desktopAbove;
    return read(value);
  };
  return Object.assign(pick, { media: values, steps: () => mediaSteps(values) });
};
