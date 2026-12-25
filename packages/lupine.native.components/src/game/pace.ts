import { Platform } from 'lupine.native.core';

/** seconds: a swing or a spring that is computed in larger steps than this grows instead of coming to rest */
const LONGEST = 0.035;
/** The time since the last picture in steps of 35 ms at most: one, unless the device is very slow. more: how many follow for the same picture. */
export const inSteps = (seconds: number, step: (dt: number, more: number) => void) => {
  const n = Math.min(40, Math.max(1, Math.ceil(seconds / LONGEST - 1e-6)));
  for (let i = 1; i <= n; i++) step(seconds / n, n - i);
};

/** what part of the pixels of a side is drawn; the system makes the picture as large as the view again */
const STEPS = [1, 0.82, 0.68, 0.56];
/** never coarser than this: pixels for a point */
const LEAST = 1.2;
/** ms of a picture from which on a device counts as too slow: less than about 47 in a second */
const SLOW = 21;
/** and from here on it is so far away that a short look is enough, and one step too little: less than 30 in a second */
const CRAWLS = 33;

/**
 * Fewer pixels where the graphics card can't keep up: after a few slow seconds the picture gets a step coarser, up to
 * three times; a device that is far too slow gets there at once. Only when the time isn't spent in JavaScript, where fewer pixels don't help; a step that made nothing
 * faster is taken back, and then it stays as it is. What lies over the view (texts, buttons) is always sharp. One of
 * these is shared by all views of a kind: the next page begins with what the last one found out.
 */
export const createPace = () => {
  let step = 0;
  /** for a view: density is its pixels for a point, apply gets the part of them that is to be drawn */
  const watch = (density: number, apply: (part: number) => void) => {
    const allowed = STEPS.filter((s, i) => !i || density * s >= LEAST).length - 1;
    let last = 0, wait = 600, time = 0, busy = 0, slow = 0, before = 0, from = 0, over = false;
    let gaps: number[] = [];
    const clear = () => ([time, busy, gaps] = [0, 0, []]);
    const go = (to: number) => {
      step = to;
      wait = 700;
      slow = 0;
      apply(STEPS[step]);
    };
    if (Math.min(step, allowed)) apply(STEPS[Math.min(step, allowed)]);
    /** after each picture: when it began, and the ms of JavaScript that it took */
    return (now: number, ms: number) => {
      const gap = now - last;
      const first = !last;
      last = now;
      if (first || over) return;
      // it stood still
      if (gap > 250) return clear(), void 0;
      if (wait > 0) return void (wait -= gap);
      gaps.push(gap);
      time += gap;
      busy += ms;
      if (time < (busy < time * 0.6 && time > gaps.length * CRAWLS ? 900 : 1500) || gaps.length < 12) return;
      // a few long ones are something else: a page that opens, a picture that is loaded
      const kept = gaps.sort((a, b) => a - b).slice(0, Math.ceil(gaps.length * 0.92));
      const mean = kept.reduce((a, b) => a + b, 0) / kept.length;
      const script = busy / gaps.length;
      clear();
      if (before) {
        const helped = mean < before * 0.93;
        before = 0;
        if (!helped) return (over = true), go(from);
      }
      slow = mean > SLOW && script < mean * 0.6 ? slow + 1 : 0;
      const crawls = slow && mean > CRAWLS && kept[kept.length >> 1] > CRAWLS * 0.9;
      if ((slow < 2 && !crawls) || step >= allowed) return;
      before = mean;
      from = step;
      // the time grows with the pixels: the first step that should be enough
      let to = step + 1;
      while (crawls && to < allowed && mean * (STEPS[to] / STEPS[step]) ** 2 > SLOW) to++;
      go(to);
    };
  };
  return { watch, part: () => STEPS[step] };
};

/** For a view with a most of fps: is a picture due, now that the last one is gap ms old? A little early counts: screens aren't exact. */
export const due = (gap: number, fps?: number) => !fps || gap >= 1000 / fps - 4;

/** phones only: a window on a busy computer is slow for other reasons, and its pictures go to the stores */
export const paced = ['android', 'ios', 'harmony'].includes(Platform.OS);
