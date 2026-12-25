// An uploaded or imported SVG is read once and written again from what is allowed: the elements that draw (no
// script, foreignObject, iframe...), no on* attributes, links only to #id (and http(s) for <a>, raster images for
// <image>), CSS without @import, expression() or url() of another file. The text and the attribute values are escaped
// again by this code, so a browser reads the result as it is written here (the markup of the input never goes out as
// it is), whether the file is opened as an image/svg+xml or put into a page (innerHTML).

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

const ELEMENTS = [
  'svg', 'g', 'defs', 'symbol', 'use', 'title', 'desc', 'switch', 'view', 'a', 'image', 'style',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textPath',
  'marker', 'mask', 'clipPath', 'pattern', 'linearGradient', 'radialGradient', 'stop', 'filter',
  'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feConvolveMatrix', 'feDiffuseLighting',
  'feDisplacementMap', 'feDistantLight', 'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR',
  'feGaussianBlur', 'feImage', 'feMerge', 'feMergeNode', 'feMorphology', 'feOffset', 'fePointLight',
  'feSpecularLighting', 'feSpotLight', 'feTile', 'feTurbulence',
  'animate', 'animateMotion', 'animateTransform', 'set', 'mpath',
];
const ALLOWED = new Map(ELEMENTS.map((name) => [name.toLowerCase(), name]));
// dropped with everything in them
const DROP_WITH_CONTENT = new Set([
  'script', 'foreignobject', 'iframe', 'object', 'embed', 'applet', 'noscript', 'template', 'metadata', 'handler',
  'listener', 'audio', 'video', 'canvas', 'math',
]);
// only their text
const TEXT_ONLY = new Set(['title', 'desc']);
const ANIMATIONS = new Set(['animate', 'animatemotion', 'animatetransform', 'set']);
const XLINK_ATTRIBUTES = new Set(['xlink:href', 'xlink:title', 'xlink:show', 'xlink:actuate', 'xlink:type', 'xlink:role', 'xlink:arcrole']);

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
// not allowed in XML 1.0 (an image with them is not shown)
const BAD_XML_CHARS_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;

const codePoint = (n: number) =>
  n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '�';

/** &#106; &#x6a; &amp; ... as the text they are; any other & stays a & (and goes out as &amp;) */
const decodeEntities = (s: string): string =>
  s.indexOf('&') < 0
    ? s
    : s.replace(/&(?:#(\d{1,8})|#x([0-9a-f]{1,8})|([a-z]{2,8}));/gi, (m, dec, hex, name) => {
        if (dec) return codePoint(Number(dec));
        if (hex) return codePoint(parseInt(hex, 16));
        return NAMED_ENTITIES[name] ?? m;
      });

const escapeText = (s: string) => s.replace(BAD_XML_CHARS_RE, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (s: string) => escapeText(s).replace(/"/g, '&quot;');

/** a url as a browser reads it: no spaces, tabs, new lines or control characters anywhere */
const compactUrl = (s: string) => s.replace(/[\u0000- \u007f-\u009f]+/g, '');
const RASTER_DATA_URL_RE = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,[a-z0-9+/=]*$/i;

const allowedHref = (element: string, url: string): boolean => {
  if (url.startsWith('#')) return true;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1].toLowerCase();
  if (element === 'a') return !scheme || scheme === 'http' || scheme === 'https' || scheme === 'mailto';
  if (element === 'image' || element === 'feimage') return !scheme || scheme === 'http' || scheme === 'https' || RASTER_DATA_URL_RE.test(url);
  return false;
};

const decodeCssEscapes = (css: string) =>
  css.replace(/\\(?:([0-9a-f]{1,6})[ \t\r\n\f]?|([\s\S]))/gi, (_, hex, ch) => (hex ? codePoint(parseInt(hex, 16)) : ch ?? ''));

// (?=(\s*))\1: the spaces taken at once, no backtracking. No spaces or ( in an unquoted url (a browser doesn't take it
// either): every part of the regex stops early, it stays linear
const CSS_URL_RE = /url\s*\((?=(\s*))\1(?:"([^"]*)"|'([^']*)'|([^()"'\s]+))?(?=(\s*))\5\)/gi;
// what could still load or run something after the allowed url(#id)
const CSS_BLOCKED_RE =
  /@import|url\s*\(|(?:-webkit-)?image-set\s*\(|\bimage\s*\(|\bsrc\s*\(|cross-fade\s*\(|\belement\s*\(|expression\s*\(|javascript\s*:|vbscript\s*:|behavior\s*:|-moz-binding/gi;

// comments and escapes first, so that u\72l( or @im/**/port can't hide
const unescapeCss = (css: string) =>
  decodeCssEscapes(css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')).replace(/\\/g, '').replace(BAD_XML_CHARS_RE, '');
const allowedCssUrl = (url: string) => url.startsWith('#') || RASTER_DATA_URL_RE.test(url);

/** CSS of a <style> or a style attribute: what loads or runs becomes "none" or "blocked" */
const sanitizeCss = (css: string): string => {
  const kept: string[] = [];
  return unescapeCss(css)
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(CSS_URL_RE, (_m, _s1, dq, sq, uq) => {
      const url = compactUrl(dq ?? sq ?? uq ?? '');
      if (!allowedCssUrl(url)) return 'none';
      kept.push(`url("${url.replace(/"/g, '%22')}")`);
      return `\u0000${kept.length - 1}\u0000`;
    })
    .replace(CSS_BLOCKED_RE, 'blocked')
    .replace(/\u0000(\d+)\u0000/g, (_, n) => kept[Number(n)]);
};

/** a value of an attribute that a browser may read as CSS (fill="url(#g)"): only url(#id) and raster data urls */
const cssValueAllowed = (value: string): boolean => {
  const rest = unescapeCss(value).replace(CSS_URL_RE, (m, _s1, dq, sq, uq) => (allowedCssUrl(compactUrl(dq ?? sq ?? uq ?? '')) ? '' : m));
  return !new RegExp(CSS_BLOCKED_RE.source, 'i').test(rest);
};
const CSS_LIKE_RE = /\\|\/\*|url|image|src|cross-fade|element|expression|script|behavior|binding|@import/i;

type Attribute = [name: string, value: string | null];

const TAG_RE = /<(\/?)([A-Za-z_][^\s/>]*)/y;
const SPACES_RE = /\s*/y;
const ATTR_NAME_RE = /[^\s/>=]+|=/y;
const EQUALS_RE = /\s*=\s*/y;
const UNQUOTED_RE = /[^\s>]*/y;
const STYLE_END_RE = /<\/style\s*>/gi;
const DECLARATION_RE = /<![^>[]*/y;
/** what a sticky regex matches at i ('' when nothing) */
const matchAt = (re: RegExp, s: string, i: number) => {
  re.lastIndex = i;
  return re.exec(s)?.[0] ?? '';
};

/** what could put a picture in a page over the page */
const OUTSIDE_RE = /(^|;)\s*(?:position|inset[\w-]*|z-index|margin[\w-]*|top|left|right|bottom)\s*:[^;]*/gi;

/** the attributes that stay, as they go out (" name="value""...), or null when the element must go */
const cleanAttributes = (element: string, attributes: Attribute[], used: { xlink: boolean }, inline: boolean): string | null => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const [name, raw] of attributes) {
    const lower = name.toLowerCase();
    if (!/^[a-z_][\w.:-]*$/i.test(name) || seen.has(lower)) continue;
    seen.add(lower);
    if (lower.startsWith('on')) continue;
    // its classes would be those of the page
    if (inline && lower === 'class') continue;
    const value = decodeEntities(raw ?? '');
    let keep: string | null = value;
    if (lower === 'href' || lower === 'xlink:href') {
      const url = compactUrl(value);
      keep = allowedHref(element, url) ? url : null;
    } else if (lower === 'xmlns') {
      keep = value.trim() === SVG_NS ? SVG_NS : null;
    } else if (lower === 'xmlns:xlink') {
      keep = value.trim() === XLINK_NS ? XLINK_NS : null;
    } else if (lower.includes(':')) {
      // xmlns:other could give xlink another prefix; inkscape:, sodipodi: are for the editor
      keep = XLINK_ATTRIBUTES.has(lower) || lower === 'xml:space' || lower === 'xml:lang' ? value : null;
    } else if (lower === 'attributename' && ANIMATIONS.has(element)) {
      // <set attributeName="href" to="javascript:..."> on a link: the whole animation goes
      const target = value.trim().toLowerCase().split(':').pop() || '';
      if (target === 'href' || target === 'base' || target === 'src' || target.startsWith('on')) return null;
    } else if (lower === 'style') {
      keep = sanitizeCss(value).trim() || null;
      if (keep && inline) keep = keep.replace(OUTSIDE_RE, '$1').replace(/^[;\s]+|[;\s]+$/g, '') || null;
    } else if (lower === 'src' || lower === 'srcdoc' || lower === 'action' || lower === 'formaction' || lower === 'data') {
      keep = null;
    } else if (CSS_LIKE_RE.test(value) && !cssValueAllowed(value)) {
      // fill="url(#g)" is fine; url() of another file, expression() and the like are not
      keep = null;
    }
    if (keep === null) continue;
    if (lower.startsWith('xlink:')) used.xlink = true;
    // a prefix in lower case: XLINK:href would be another (unknown) prefix
    out.push(` ${lower.includes(':') ? lower : name}="${escapeAttribute(keep)}"`);
  }
  return out.join('');
};

/**
 * Sanitizes an SVG (uploaded, imported) to mitigate stored XSS: what goes out is only an <svg> written again from
 * allowed elements and attributes. Works alongside serving SVGs with a restrictive Content-Security-Policy.
 * inline: for an SVG of others that goes into a page (dangerouslySetInnerHTML), where its <style> and classes would
 * change the page: without them (and a picture that has its colors there loses them).
 */
export const sanitizeSvgContent = (svgContent: string, { inline = false }: { inline?: boolean } = {}): string => {
  if (!svgContent || typeof svgContent !== 'string') return '';
  const s = svgContent;
  const out: string[] = [];
  const stack: string[] = []; // the elements written and still open (lower case)
  // the <svg> written last at the top: xlink:href in it needs xmlns:xlink on it (an xml parser refuses the file without)
  let root = { at: -1, used: { xlink: false } };
  // dropped with its content: the element (lower case) and how many of it are open inside
  let skip: { name: string; depth: number } | null = null;

  const text = (t: string) => {
    if (!skip && stack.length && t) out.push(escapeText(decodeEntities(t)));
  };
  const endRoot = () => {
    if (root.at >= 0 && root.used.xlink && !out[root.at].includes(' xmlns:xlink=')) {
      out[root.at] = out[root.at].replace(/\s?\/?>$/, (end) => ` xmlns:xlink="${XLINK_NS}"${end}`);
    }
    root = { at: -1, used: { xlink: false } };
  };
  const open = new Map<string, number>(); // how many of each in the stack (no search of a deep stack for nothing)
  const pop = () => {
    const name = stack.pop()!;
    open.set(name, open.get(name)! - 1);
    out.push(`</${ALLOWED.get(name)}>`);
  };
  const close = (name: string) => {
    if (!open.get(name)) return;
    const at = stack.lastIndexOf(name);
    while (stack.length > at) pop();
    if (!stack.length) endRoot();
  };

  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    if (lt < 0) {
      text(s.slice(i));
      break;
    }
    if (lt > i) text(s.slice(i, lt));
    i = lt;
    if (s.startsWith('<!--', i)) {
      const end = s.indexOf('-->', i + 4);
      i = end < 0 ? s.length : end + 3;
      continue;
    }
    if (s.startsWith('<![CDATA[', i)) {
      const end = s.indexOf(']]>', i + 9);
      if (!skip && stack.length) out.push(escapeText(s.slice(i + 9, end < 0 ? s.length : end)));
      i = end < 0 ? s.length : end + 3;
      continue;
    }
    if (s.startsWith('<!', i)) {
      // <!DOCTYPE ... [ <!ENTITY ...> ]>: its entities are not used (an unknown &name; stays text)
      const head = i + matchAt(DECLARATION_RE, s, i).length;
      const end = s[head] === '[' ? s.indexOf('>', (s.indexOf(']', head) + 1 || s.length + 1) - 1) : head;
      i = end < 0 || end >= s.length ? s.length : end + 1;
      continue;
    }
    if (s.startsWith('<?', i)) {
      const end = s.indexOf('?>', i + 2);
      i = end < 0 ? s.length : end + 2;
      continue;
    }
    TAG_RE.lastIndex = i;
    const m = TAG_RE.exec(s);
    if (!m) {
      text('<');
      i++;
      continue;
    }
    const name = m[2].toLowerCase();
    const local = name.split(':').pop()!;

    if (m[1] === '/') {
      const gt = s.indexOf('>', TAG_RE.lastIndex);
      i = gt < 0 ? s.length : gt + 1;
      if (skip) {
        if (local === skip.name && --skip.depth === 0) skip = null;
      } else close(name);
      continue;
    }

    // the attributes, until the > outside quotes
    let j = TAG_RE.lastIndex;
    const attributes: Attribute[] = [];
    let selfClosing = false;
    let spaceBeforeEnd = false;
    let ended = false;
    while (j < s.length) {
      const w = matchAt(SPACES_RE, s, j);
      j += w.length;
      if (j >= s.length) break;
      if (s[j] === '>' || s.startsWith('/>', j)) {
        selfClosing = s[j] === '/';
        spaceBeforeEnd = w.length > 0;
        j += selfClosing ? 2 : 1;
        ended = true;
        break;
      }
      if (s[j] === '/') {
        j++;
        continue;
      }
      const attrName = matchAt(ATTR_NAME_RE, s, j);
      j += attrName.length;
      const eq = matchAt(EQUALS_RE, s, j);
      let value: string | null = null;
      if (eq) {
        j += eq.length;
        const q = s[j];
        if (q === '"' || q === "'") {
          const endQ = s.indexOf(q, j + 1);
          value = s.slice(j + 1, endQ < 0 ? s.length : endQ);
          j = endQ < 0 ? s.length : endQ + 1;
        } else {
          value = matchAt(UNQUOTED_RE, s, j);
          j += value.length;
        }
      }
      attributes.push([attrName, value]);
    }
    i = j;
    if (!ended) break; // a tag that never ends: a browser drops it too

    if (skip) {
      if (local === skip.name && !selfClosing) skip.depth++;
      continue;
    }
    const parent = stack[stack.length - 1];
    const allowed = ALLOWED.has(name) && (parent ? !TEXT_ONLY.has(parent) : name === 'svg');
    if (DROP_WITH_CONTENT.has(local) || !allowed) {
      if (DROP_WITH_CONTENT.has(local) && !selfClosing) skip = { name: local, depth: 1 };
      continue;
    }
    const attrs = cleanAttributes(name, attributes, root.used, inline);
    if (attrs === null) {
      if (!selfClosing) skip = { name: local, depth: 1 };
      continue;
    }
    const tag = ALLOWED.get(name)!;
    if (!parent) root.at = out.length;

    if (name === 'style' && !selfClosing) {
      // its text as CSS, until </style> (tags in it are only text)
      STYLE_END_RE.lastIndex = i;
      const end = STYLE_END_RE.exec(s);
      const body = s.slice(i, end ? end.index : s.length);
      i = end ? STYLE_END_RE.lastIndex : s.length;
      const css = body.replace(/<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)|[^<]+|</g, (m, cdata) => cdata ?? decodeEntities(m));
      if (!inline) out.push(`<style${attrs}>${escapeText(sanitizeCss(css))}</style>`);
    } else if (selfClosing) {
      if (inline && name === 'style') continue;
      out.push(`<${tag}${attrs}${spaceBeforeEnd ? ' ' : ''}/>`);
      if (!parent) endRoot();
    } else {
      out.push(`<${tag}${attrs}>`);
      stack.push(name);
      open.set(name, (open.get(name) || 0) + 1);
    }
  }
  while (stack.length) pop();
  endRoot();
  return out.join('');
};
