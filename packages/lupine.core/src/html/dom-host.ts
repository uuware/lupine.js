import type { Host } from '../render/host';
import { setInputValue } from '../dom-value';
import { BOOLEAN_ATTRS, checkTagName, cssName, cssOfProp, cssValue, isOn, isSafeAttrName, resolveClass, sanitizeAttr, SRCDOC } from './html-props';
import { nativeHostOf, nativeHosts } from './native-hosts';

// The renderer in a browser, with html elements (<div>, <svg> ...): lupine.web pages, and the components of
// lupine.native when they run as a web page.

const SVG = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';

export interface DomHostOptions {
  /** Nodes are going away (contentOnly: what is in the node): lupine.web stops the mounts in them. */
  removing?: (node: Node, contentOnly: boolean) => void;
}

/** A move without moveBefore: the focus and the scroll positions (of scroll views of lupine.native) come back. */
const move = (parent: any, child: any, before: Node | null) => {
  const active = document.activeElement;
  const focused = active && active !== document.body && child.contains(active) ? (active as any) : null;
  const scrolled: [Element, number][] = [];
  if (child.nodeType === 1) {
    if (child.scrollTop) scrolled.push([child, child.scrollTop]);
    if (nativeHosts.dom) for (const el of child.querySelectorAll('.ln-scroll')) if (el.scrollTop) scrolled.push([el, el.scrollTop]);
  }
  parent.insertBefore(child, before);
  for (const [el, top] of scrolled) el.scrollTop = top;
  if (focused) focused.focus({ preventScroll: true });
};

export const createDomHost = (options: DomHostOptions = {}): Host<any> => {
  // the ids that & stands for in class names: of the nearest css prop
  const scopes = new WeakMap<Node, string>();
  // the ids of an element's own css prop
  const owned = new WeakMap<Node, string[]>();
  // the value of a <select>, set again when its options are in
  const selects = new WeakMap<Node, any>();
  const template = typeof document === 'object' ? document.createElement('template') : (null as any);

  /** <style id="sty-..."> of a css prop: the first child, it stays */
  const ownStyle = (el: any): HTMLStyleElement | null => {
    const first = el.firstChild;
    return owned.has(el) && first && first.localName === 'style' && first.id.startsWith('sty-') ? first : null;
  };

  return {
    get native() {
      return nativeHostOf(nativeHosts.dom, 'lupine.native.core/web');
    },
    createNode: (type, parent) => {
      checkTagName(type);
      const el =
        type === 'svg' || (parent && parent.namespaceURI === SVG && parent.localName !== 'foreignObject')
          ? document.createElementNS(SVG, type)
          : document.createElement(type);
      const scope = scopes.get(parent);
      if (scope) scopes.set(el, scope);
      return el;
    },
    createText: (text) => document.createTextNode(text),
    setText: (node, text) => (node.data = text),
    createRaw: (html, parent) => {
      const svg = parent && parent.namespaceURI === SVG && parent.localName !== 'foreignObject';
      template.innerHTML = svg ? `<svg>${html}</svg>` : html;
      const from = svg ? template.content.firstChild : template.content;
      const nodes = Array.from(from.childNodes);
      template.content.textContent = '';
      return nodes;
    },
    setProp: (el, name, value) => {
      switch (name) {
        case 'css': {
          const { ids, css } = cssOfProp(value);
          if (!ids.length) return;
          owned.set(el, ids);
          const scope = ids.join(' ');
          scopes.set(el, scope);
          if (css) {
            const style = document.createElement('style');
            style.id = `sty-${ids[ids.length - 1]}`;
            style.textContent = css;
            el.insertBefore(style, el.firstChild);
          }
          // a class prop comes later and has them, too
          el.setAttribute('class', scope);
          return;
        }
        case 'class':
        case 'className':
          return el.setAttribute('class', resolveClass(value, owned.get(el), scopes.get(el)));
        case 'style':
          if (value === null || value === undefined || value === '') el.removeAttribute('style');
          else el.setAttribute('style', value);
          return;
        case 'dangerouslySetInnerHTML': {
          const style = ownStyle(el);
          el.innerHTML = value ?? '';
          if (style) el.insertBefore(style, el.firstChild);
          return;
        }
        case 'value':
          if (el.localName === 'input' || el.localName === 'textarea') return setInputValue(el, value);
          if (el.localName === 'select') {
            selects.set(el, value);
            el.value = value ?? '';
            return;
          }
          break;
        case 'checked':
        case 'selected':
          // the attribute is only where they start
          el[name] = isOn(value);
          return;
        case 'defaultChecked':
          el.defaultChecked = isOn(value);
          return;
        case 'defaultValue':
          el.defaultValue = value ?? '';
          return;
      }
      const attr = name === 'htmlFor' ? 'for' : name === 'dangerouslySetSrcdoc' ? 'srcdoc' : name;
      const lower = attr.toLowerCase();
      if (lower === 'srcdoc' && attr === name) return console.warn(SRCDOC);
      if (BOOLEAN_ATTRS.has(lower)) return el.toggleAttribute(lower, isOn(value));
      if (!isSafeAttrName(attr)) return;
      if (value === null || value === undefined) return el.removeAttribute(attr);
      if (attr.startsWith('xlink:')) el.setAttributeNS(XLINK, attr, sanitizeAttr(attr, value));
      else el.setAttribute(attr, sanitizeAttr(attr, value));
    },
    setStyle: (el, name, value) => {
      const prop = cssName(name);
      if (value === null || value === undefined || value === '' || value === false) return el.style.removeProperty(prop);
      const css = cssValue(name, value);
      if (css.endsWith('!important')) el.style.setProperty(prop, css.slice(0, -10).trim(), 'important');
      else el.style.setProperty(prop, css);
    },
    setEvent: (el, name, handler) => {
      let type = name;
      const capture = type.length > 7 && type.endsWith('Capture');
      if (capture) type = type.slice(0, -7);
      // onClick -> click; a custom event keeps its name
      const lower = type.toLowerCase();
      if (`on${lower}` in el) type = lower;
      el.addEventListener(type, handler, capture);
    },
    insert: (parent, child, before) => {
      if (child.parentNode) {
        // a move that keeps focus, scroll positions, playing videos
        if (parent.moveBefore && parent.isConnected && child.isConnected) {
          try {
            return parent.moveBefore(child, before);
          } catch {}
        }
        return move(parent, child, before);
      }
      parent.insertBefore(child, before);
      if (selects.has(child)) {
        child.value = selects.get(child) ?? '';
        selects.delete(child);
      }
    },
    remove: (parent, child) => {
      options.removing?.(child, false);
      // code of an app may have taken it out already
      if (child.parentNode) child.parentNode.removeChild(child);
    },
    removeAll: (parent) => {
      options.removing?.(parent, true);
      const style = ownStyle(parent);
      parent.textContent = '';
      if (style) parent.appendChild(style);
    },
  };
};
