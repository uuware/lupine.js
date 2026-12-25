import type { Host } from '../render/host';
import type { Child } from '../render/jsx';
import { createRenderer } from '../render/renderer';
import { setServerMode } from '../signal';
import { encodeHtml } from '../encode-html';
import { cssDeclaration } from './css-in-js';
import { BOOLEAN_ATTRS, checkTagName, cssName, cssOfProp, cssValue, escapeAttr, isOn, isSafeAttrName, resolveClass, sanitizeAttr, SRCDOC, VOID_TAGS } from './html-props';
import { nativeHostOf, nativeHosts } from './native-hosts';

// The renderer on a server: the html of a page, from the same components as in the browser.

export interface ServerElement {
  kind: 1;
  tag: string;
  attrs: string;
  kids: ServerNode[];
  cls?: string;
  styleText?: string;
  style?: { [name: string]: string };
  /** css text of the css prop, and its ids */
  own?: string;
  ids?: string[];
  scope?: string;
  html?: string;
}
interface ServerText {
  kind: 3;
  text: string;
}
interface ServerRaw {
  kind: 0;
  html: string;
}
export type ServerNode = ServerElement | ServerText | ServerRaw;

export const createServerElement = (tag: string, scope?: string): ServerElement => ({ kind: 1, tag, attrs: '', kids: [], scope });

export const serverHost: Host<any> = {
  get native() {
    return nativeHostOf(nativeHosts.server, 'lupine.native.core/web/server');
  },
  createNode: (type, parent) => createServerElement(checkTagName(type), parent?.scope),
  createText: (text) => ({ kind: 3, text: encodeHtml(text) }),
  setText: (node, text) => (node.text = encodeHtml(text)),
  createRaw: (html) => [{ kind: 0, html }],
  setProp: (node: ServerElement, name, value) => {
    switch (name) {
      case 'css': {
        const { ids, css } = cssOfProp(value);
        if (!ids.length) return;
        node.ids = ids;
        node.scope = ids.join(' ');
        if (css) node.own = css;
        node.cls = node.scope;
        return;
      }
      case 'class':
      case 'className':
        node.cls = resolveClass(value, node.ids, node.scope);
        return;
      case 'style':
        node.styleText = value === null || value === undefined ? undefined : String(value);
        return;
      case 'dangerouslySetInnerHTML':
        node.html = value === null || value === undefined ? '' : String(value);
        return;
      case 'value':
        if (node.tag === 'textarea') {
          node.html = encodeHtml(value);
          return;
        }
        if (node.tag === 'select') return;
        break;
      case 'defaultChecked':
        name = 'checked';
        break;
      case 'defaultValue':
        name = 'value';
        break;
    }
    const attr = name === 'htmlFor' ? 'for' : name === 'dangerouslySetSrcdoc' ? 'srcdoc' : name;
    const lower = attr.toLowerCase();
    if (lower === 'srcdoc' && attr === name) return console.warn(SRCDOC);
    if (BOOLEAN_ATTRS.has(lower)) {
      if (isOn(value)) node.attrs += ` ${lower}`;
      return;
    }
    if (value === null || value === undefined || !isSafeAttrName(attr)) return;
    node.attrs += ` ${attr}="${escapeAttr(sanitizeAttr(attr, value))}"`;
  },
  setStyle: (node: ServerElement, name, value) => {
    const style = (node.style ||= {});
    const prop = cssName(name);
    if (value === null || value === undefined || value === '' || value === false) delete style[prop];
    else style[prop] = cssValue(name, value);
  },
  setEvent: () => {},
  // in its place: what an async component brings comes later
  insert: (parent: ServerElement, child, before) => {
    const list = parent.kids;
    const now = list.indexOf(child);
    if (now >= 0) list.splice(now, 1);
    const at = before ? list.indexOf(before) : -1;
    if (at < 0) list.push(child);
    else list.splice(at, 0, child);
  },
  remove: (parent: ServerElement, child) => {
    const at = parent.kids.indexOf(child);
    if (at >= 0) parent.kids.splice(at, 1);
  },
  removeAll: (parent: ServerElement) => {
    parent.kids = [];
  },
};

export const serverNodeToHtml = (node: ServerNode): string => {
  if (node.kind === 3) return node.text;
  if (node.kind === 0) return node.html;
  let style = node.styleText ? node.styleText.trim().replace(/;?$/, ';') : '';
  for (const name in node.style) style += cssDeclaration(name, node.style[name]);
  const open = `<${node.tag}${node.cls !== undefined ? ` class="${escapeAttr(node.cls)}"` : ''}${node.attrs}${style ? ` style="${escapeAttr(style)}"` : ''}`;
  if (VOID_TAGS.has(node.tag)) return `${open} />`;
  // (a value of the css prop from data can't end the <style>)
  const own = node.own ? `<style id="sty-${node.ids![node.ids!.length - 1]}">${node.own.replace(/<\/(style)/gi, '<\\/$1')}</style>` : '';
  return `${open}>${own}${node.html !== undefined ? node.html : node.kids.map(serverNodeToHtml).join('')}</${node.tag}>`;
};

const { mount } = createRenderer(serverHost);
// server mode while any page is rendered: renders of other requests go on during the awaits of one
let rendering = 0;
let modeBefore = false;

/**
 * The nodes of components on a server (renderToHtml). Async components are waited for (data that a component fetches
 * while it is created is in the page); effects and onMount don't run.
 */
export const renderToServerNodes = async (child: Child): Promise<ServerNode[]> => {
  const root = createServerElement('');
  if (rendering++ === 0) modeBefore = setServerMode(true);
  try {
    const mounted = mount(child, root);
    await mounted.ready;
    const nodes = root.kids;
    root.kids = [];
    // handlers that the components added (onBack ...) are removed; the nodes are already out of the root
    mounted.stop();
    return nodes;
  } finally {
    if (--rendering === 0) setServerMode(modeBefore);
  }
};

/**
 * The html of components, for a page that a server sends. Async components are waited for (data that a component
 * fetches while it is created is in the page); effects and onMount don't run. Primitives of lupine.native in it bring
 * their css along (a <style> first).
 */
export const renderToHtml = async (child: Child): Promise<string> => {
  const nodes = await renderToServerNodes(child);
  const css = nativeHosts.css ? nativeHosts.css(nodes) : '';
  // (a value from data can't end the <style>)
  return (css ? `<style>${css.replace(/<\/(style)/gi, '<\\/$1')}</style>` : '') + nodes.map(serverNodeToHtml).join('');
};
