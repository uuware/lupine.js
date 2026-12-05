import { createSignal } from 'lupine.core';
import { services, withWeb } from './app-services';
import * as web from './web-parts';

/** Changes when what is painted or measured looks different: a font was loaded, the screen has another scale. */
const [looks, setLooks] = createSignal(0);
export { looks };
export const lookAgain = () => void setLooks((n) => n + 1);

/**
 * A font file (ttf, otf; asset:/, a path or http(s)) becomes a fontFamily, also for canvases. Load a file for each
 * weight, under a name of its own. Texts that are shown already are laid out again.
 */
export const loadFont = /* @__PURE__ */ withWeb(web.addFonts, async (family: string, src: string): Promise<void> => {
  await services().loadFont(family, src);
  lookAgain();
});
