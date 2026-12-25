import { PropValue } from 'lupine.native.core/host';
import { camelToHyphens } from 'lupine.core';

/** the max-width of a child of a row */
export const ROW_CHILD = 'var(--ln-w,var(--ln-b,100%))';

// The base styles make CSS behave like Yoga on the native platforms (column, border-box, no shrinking).
// Yoga sizes a child without a width in a row that doesn't scroll to fit in the row (a text in a row wraps at the
// row's width; CSS would give it the width of its longest line): max-width 100% in a row (ln-dr), none when it has a
// width or a flexBasis of its own (--ln-w, --ln-b; they don't go to the children). Not in a column: a child there is
// stretched, wider than the box with negative margins
export const baseCss = `
:root{--ln-inset-top:env(safe-area-inset-top,0px);--ln-inset-right:env(safe-area-inset-right,0px);--ln-inset-bottom:env(safe-area-inset-bottom,0px);--ln-inset-left:env(safe-area-inset-left,0px)}
@property --ln-w{syntax:"*";inherits:false}@property --ln-b{syntax:"*";inherits:false}@property --ln-x{syntax:"*";inherits:false}@property --ln-y{syntax:"*";inherits:false}@property --ln-r{syntax:"*";inherits:false}@property --ln-s{syntax:"*";inherits:false}@property --ln-rx{syntax:"*";inherits:false}@property --ln-ry{syntax:"*";inherits:false}@property --ln-sx{syntax:"*";inherits:false}@property --ln-sy{syntax:"*";inherits:false}
.ln-root{display:flex;flex-direction:column;height:100%}
.ln{box-sizing:border-box;margin:0;min-width:0;min-height:0;flex-shrink:0;position:relative;border:0 solid #000;font:14px system-ui,sans-serif}
.ln-view,.ln-scroll{display:flex;flex-direction:column}
.ln-view.ln-dr>.ln{max-width:${ROW_CHILD}}
a.ln{color:inherit;text-decoration:none;cursor:pointer}
.ln-scroll{overflow-y:auto}
.ln-row{flex-direction:row;overflow:auto hidden;scrollbar-width:none}
.ln-paging{scroll-snap-type:x mandatory}
.ln-paging>*{scroll-snap-align:start;scroll-snap-stop:always}
.ln-text{white-space:pre-wrap;overflow-wrap:break-word}
.ln-press{cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent}
.ln-view.ln-press:not(.ln-calm):active{filter:opacity(.6)}
button.ln{padding:6px 14px;border:1px solid #8888;border-radius:6px;background:#8882;color:inherit;cursor:pointer}
button.ln:disabled{opacity:.5;cursor:default}
input.ln-bare.ln-bare{padding:0;border:0 solid;outline:0;border-radius:0}
input.ln-input{padding:6px 8px;border:1px solid #8888;border-radius:6px;background:transparent;color:inherit}
.ln-lines{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
.ln.ln-icon{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none;display:block}
.ln::placeholder{color:var(--ln-placeholder,#9a9aa0)}
.ln-slider{width:100%}
textarea.ln-textarea{padding:6px 8px;border:1px solid #8888;border-radius:6px;background:transparent;color:inherit;resize:none}
textarea.ln-bare.ln-bare{padding:0;border:0 solid;outline:0;border-radius:0}
.ln-image{object-fit:cover}
.ln-canvas,.ln-video,.ln-webview,.ln-image{display:block}
.ln-canvas,.ln-image{contain:size}
.ln-none>*{pointer-events:auto}.ln-none,.ln-through,.ln-through *{pointer-events:none}
.ln:has(>.ln-z){isolation:isolate}
.ln-grab,.ln-grab-x,.ln-grab-y{-webkit-user-select:none;user-select:none}.ln-grab{touch-action:none}.ln-grab-x{touch-action:pan-y}.ln-grab-y{touch-action:pan-x}
.ln-selectable{user-select:text}
.ln-bars{scrollbar-width:none}
.ln-spinner{width:20px;height:20px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:ln-spin .8s linear infinite;align-self:center}
.ln-spinner-large{width:36px;height:36px;border-width:3px}
@keyframes ln-spin{to{transform:rotate(360deg)}}
.ln-switch{appearance:none;-webkit-appearance:none;width:44px;height:26px;margin:0;border-radius:13px;background:#8886;cursor:pointer;flex-shrink:0;transition:background .15s}
.ln-switch::after{content:"";display:block;width:22px;height:22px;margin:2px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0005;transition:transform .15s}
.ln-switch:checked{background:#34c759}.ln-switch:checked::after{transform:translateX(18px)}
.ln-switch:disabled{opacity:.5;cursor:default}
`.trim();

/** the tag of an element: a link (href) is an <a>, a heading text an <h1>…<h6> */
export const tagOf = (type: string, props?: { href?: unknown; heading?: unknown } | null) => {
  if (props?.href !== undefined && (type === 'view' || type === 'text')) return 'a';
  const level = Number(props?.heading);
  if (type === 'text' && level >= 1 && level <= 6) return `h${Math.floor(level)}`;
  return tags[type] || 'div';
};

export const tags: { [type: string]: string } = {
  view: 'div',
  text: 'div',
  button: 'button',
  input: 'input',
  scroll: 'div',
  switch: 'input',
  slider: 'input',
  icon: 'svg',
  textarea: 'textarea',
  image: 'img',
  canvas: 'canvas',
  spinner: 'div',
  webview: 'iframe',
  video: 'video',
};

/** translateX / translateY are custom properties, so that each can change alone */
export const translateCss =
  'perspective(1000px) translate(var(--ln-x,0px),var(--ln-y,0px)) rotate(var(--ln-r,0deg)) rotateX(var(--ln-rx,0deg)) rotateY(var(--ln-ry,0deg)) scale(var(--ln-s,1)) scale(var(--ln-sx,1),var(--ln-sy,1))';
export const transforms: { [name: string]: string } = {
  translateX: '--ln-x', translateY: '--ln-y', rotate: '--ln-r', rotateX: '--ln-rx', rotateY: '--ln-ry', scale: '--ln-s', scaleX: '--ln-sx', scaleY: '--ln-sy',
};

const unitless = new Set(['flex', 'flexGrow', 'flexShrink', 'opacity', 'aspectRatio', 'fontWeight', 'zIndex']);
const renamed: { [name: string]: string } = { textDecorationLine: 'text-decoration' };
const pairs: { [name: string]: string[] } = {
  marginHorizontal: ['margin-left', 'margin-right'],
  marginVertical: ['margin-top', 'margin-bottom'],
  paddingHorizontal: ['padding-left', 'padding-right'],
  paddingVertical: ['padding-top', 'padding-bottom'],
};

/** One style entry -> CSS declarations. null: remove. */
export const toCss = (name: string, value: PropValue): [string, string | null][] => {
  // Yoga: flex: n means grow n, shrink 1, basis 0
  const css =
    value === undefined || value === null
      ? null
      : name === 'flex'
      ? value === 0
        ? '0 0 auto'
        : `${value} 1 0px`
      : typeof value === 'number' && !unitless.has(name)
      ? `${value}px`
      : String(value);
  if (name in transforms) return [[transforms[name], value === undefined || value === null ? null : name.startsWith('rotate') ? `${value}deg` : name.startsWith('scale') ? String(value) : css]];
  // the gradient shows through the letters
  if (name === 'textGradient')
    return [['background-image', value ? String(value) : null], ['-webkit-background-clip', value ? 'text' : null], ['background-clip', value ? 'text' : null], ['-webkit-text-fill-color', value ? 'transparent' : null]];
  const names = pairs[name] || [renamed[name] || camelToHyphens(name)];
  const out = names.map((n) => [n, css] as [string, string | null]);
  // a width of its own: not held to the width of its box (the base styles)
  if (name === 'width' || name === 'flexBasis') out.push([name === 'width' ? '--ln-w' : '--ln-b', css === null || css === 'auto' ? null : 'none']);
  return out;
};

/**
 * One declaration that may be written into a rule of a <style>: a name of a property, and a value that stays inside
 * it. Refused: { } < and comments anywhere, a ; outside quotes and brackets, quotes and brackets that aren't closed
 * (url("data:image/png;base64,…") is fine).
 */
export const safeCss = (name: string, value: string | null): boolean => {
  if (!/^-{0,2}[a-z][a-z0-9-]*$/.test(name)) return false;
  const v = String(value ?? '');
  if (/[{}<\u0000-\u001f]|\/\*/.test(v)) return false;
  let quote = '';
  let open = 0;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (c === '\\') {
      if (++i >= v.length) return false;
    } else if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') open++;
    else if (c === ')') {
      if (--open < 0) return false;
    } else if (c === ';' && !open) return false;
  }
  return !quote && !open;
};
