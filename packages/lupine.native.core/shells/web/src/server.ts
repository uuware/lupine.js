import { Child, linkOf, nativeHost } from 'lupine.native.core';
import { Host } from 'lupine.native.core/host';
import { encodeHtml } from 'lupine.core';
import { createServerElement, renderToServerNodes, sanitizeUrlAttr, ServerElement, ServerNode, serverNodeToHtml, setNativeHosts } from 'lupine.core/html';
import { HTML_SANDBOX } from './sandbox';
import { baseCss, ROW_CHILD, safeCss, tagOf, toCss, transforms, translateCss } from './css';

// SSR exists only for the web. The primitives become elements of the server host of lupine.core/html, so they can be
// in a page of lupine.web, with html elements around them and in them.

interface NativeElement extends ServerElement {
  /** the type of the primitive (its css is in the page) */
  ln: string;
  /** of requests */
  headers?: boolean;
  /** the rules of its values of media() */
  media?: MediaRule[];
}
interface MediaRule {
  cls: string;
  from: number;
  rule: string;
}

const attr = (name: string, value: any) => ` ${name}="${encodeHtml(value)}"`;
const extra: { [type: string]: string } = {
  switch: attr('type', 'checkbox'),
  button: attr('type', 'button'),
  slider: attr('type', 'range'),
  icon: attr('viewBox', '0 0 24 24'),
};
const css = (node: NativeElement, name: string, value: string) => void ((node.style ||= {})[name] = value);

const host: Host<NativeElement> = {
  createNode: (type, parent, props) => {
    // the view of a module is an empty box; href: a link
    const kind = type.includes('.') ? 'view' : type;
    const node = createServerElement(tagOf(kind, props), (parent as ServerElement)?.scope) as NativeElement;
    node.ln = kind;
    node.cls = `ln ln-${kind}`;
    node.attrs = extra[kind] || '';
    return node;
  },
  setProp: (node, name, value) => {
    if (value === undefined || value === null) return;
    const kind = node.ln;
    if (name === 'href') {
      // an address from content: never javascript: or a file (linkOf)
      const to = linkOf(String(value), 'web');
      if (to) node.attrs += ` href="${encodeHtml(to)}"`;
    }
    else if (name === 'text' || name === 'title') node.html = encodeHtml(value);
    else if (name === 'spans') node.html = spansToHtml(String(value));
    else if (name === 'value' && kind === 'switch') node.attrs += value ? ' checked' : '';
    else if (name === 'value' && kind === 'textarea') node.html = encodeHtml(value);
    else if (name === 'value' || name === 'placeholder') node.attrs += attr(name, value);
    else if (name === 'headers') node.headers = !!value;
    else if (name === 'src') {
      // files of the app exist only in the browser, and so does its session
      const src = String(value);
      if (value && !node.headers && !src.startsWith('/files/') && sanitizeUrlAttr(src, kind === 'webview' ? 'href' : 'src') === src) node.attrs += attr('src', src);
    } else if (name === 'html') node.attrs += attr('sandbox', HTML_SANDBOX) + attr('srcdoc', value);
    else if (name === 'resizeMode') css(node, 'object-fit', value === 'stretch' ? 'fill' : value === 'center' ? 'none' : value);
    else if (name === 'muted' || name === 'loop' || name === 'controls') node.attrs += value ? ` ${name}` : '';
    else if (name === 'editable') node.attrs += value === false ? ' readonly' : '';
    else if (name === 'placeholderColor') css(node, '--ln-placeholder', value);
    else if (name === 'maxLength') node.attrs += attr('maxlength', value);
    else if (name === 'size') node.cls += value === 'large' ? ' ln-spinner-large' : '';
    else if (name === 'pointerEvents') node.cls += value === 'none' ? ' ln-through' : value === 'box-none' ? ' ln-none' : '';
    else if (name === 'grabTouches') node.cls += value ? (value === true ? ' ln-grab' : ` ln-grab-${value}`) : '';
    else if (name === 'selectable') node.cls += value ? ' ln-selectable' : '';
    else if (name === 'showsIndicator') node.cls += value === false ? ' ln-bars' : '';
    else if (name === 'disabled') node.attrs += value ? ' disabled' : '';
    else if (name === 'secureTextEntry') node.attrs += value ? attr('type', 'password') : '';
    else if (name === 'testID') node.attrs += attr('data-testid', value);
    else if (name === 'path') node.html = `<path d="${encodeHtml(value)}"></path>`;
    else if (name === 'fill') {
      if (value) {
        css(node, 'fill', 'currentColor');
        css(node, 'stroke', 'none');
      }
    } else if (name === 'strokeWidth') css(node, 'stroke-width', String(value));
    else if (name === 'min' || name === 'max' || name === 'step') node.attrs += attr(name, value);
    else if (name === 'numberOfLines' && value) {
      node.cls += ' ln-lines';
      css(node, '-webkit-line-clamp', String(value));
    } else if (name === 'bare' && value) node.cls += ' ln-bare';
    else if (name === 'horizontal' && value) node.cls += ' ln-row';
    else if (name === 'paging' && value) node.cls += ' ln-paging';
  },
  setStyle: (node, name, value) => {
    if (name in transforms && !node.style?.transform) css(node, 'transform', translateCss);
    if (name === 'flexDirection' && String(value ?? '').startsWith('row')) node.cls += ' ln-dr';
    for (const [n, v] of toCss(name, value)) {
      if (v === null) delete node.style?.[n];
      else css(node, n, v);
    }
  },
  // media(): a class for each value of a width; its rule is in the css of the page (nativeCss)
  setMedia: (node, name, base, steps) => {
    host.setStyle(node, name, base);
    for (const [from, value] of steps) {
      // a value may come from content (a page of a CMS, a record): what could end the rule or the <style> is left out
      const decls = toCss(name, value).filter(([n, v]) => v !== null && safeCss(n, v)).map(([n, v]) => `${n}:${v} !important;`).join('');
      if (!decls) continue;
      const cls = `ln-m${hashOf(`${from} ${decls}`)}`;
      // the children of a row from this width on (ln-dr in the base styles)
      const kids = name === 'flexDirection' ? `.ln-view.${cls}>.ln{max-width:${String(value ?? '').startsWith('row') ? ROW_CHILD : 'none'}}` : '';
      (node.media ||= []).push({ cls, from, rule: `@media (min-width:${from}px){.${cls}{${decls}}${kids}}` });
      node.cls += ` ${cls}`;
    }
  },
  setEvent: () => {},
  // the html host inserts and removes
  insert: () => {},
  remove: () => {},
};

/** a short name for a rule: the same rule has the same class on every page, and nothing is kept between pages */
const hashOf = (s: string) => {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};

// "text US color US size US weight US decoration US background US id US style US family RS ..."
const spansToHtml = (spans: string) =>
  spans.split('\u001e').filter(Boolean).map((span) => {
    const [text, color, size, weight, decoration, background, , style, family] = span.split('\u001f');
    const css = (color && `color:${color};`) + (size && `font-size:${size}px;`) + (weight && `font-weight:${weight};`) + (decoration && `text-decoration:${decoration};`) + (background && `background-color:${background};`) + (style && `font-style:${style};`) + (family && `font-family:${family};`);
    return `<span${css ? attr('style', css) : ''}>${encodeHtml(text)}</span>`;
  }).join('');

/** The css of the primitives in these nodes: the base styles and the rules of media(). '' without primitives. */
export const nativeCss = (nodes: ServerNode[]) => {
  let found = false;
  const used = new Map<string, MediaRule>();
  const walk = (node: ServerNode) => {
    if (node.kind !== 1) return;
    if ((node as NativeElement).ln) {
      found = true;
      for (const m of (node as NativeElement).media || []) used.set(m.cls, m);
    }
    node.kids.forEach(walk);
  };
  nodes.forEach(walk);
  if (!found) return '';
  // the wider ones last: they win
  const rules = [...used.values()].sort((a, b) => a.from - b.from);
  return baseCss + rules.map((r) => r.rule).join('');
};

setNativeHosts({ server: nativeHost(host), css: nativeCss });

/**
 * The html of the app, for the page that the server renders. Async components are waited for (data that a component
 * fetches while it is created is in the page); effects and onMount don't run. On the server of lupine.api the router,
 * the theme and the language are those of the request (serverRequest()).
 */
export const renderToString = async (App: () => Child): Promise<{ html: string; css: string }> => {
  const nodes = await renderToServerNodes({ type: App, props: {} });
  return { html: `<div class="ln-root">${nodes.map(serverNodeToHtml).join('')}</div>`, css: nativeCss(nodes) || baseCss };
};
