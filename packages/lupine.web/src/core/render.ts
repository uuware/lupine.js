import { createRenderer, createVNode, Mounted } from 'lupine.core/render';
import { createDomHost, renderToHtml } from 'lupine.core/html';
import { setServerMode } from 'lupine.core';
import { VNode } from '../jsx';
import { isFrontEnd } from '../lib/is-frontend';
import { bindLinks } from './bind-links';

// lupine.web renders with the renderer of lupine.core, as lupine.native does: elements are made once, and signals
// change the attributes, texts and parts they belong to. On a server the same components make the html of the page.

// SSR renders the current values only
setServerMode(!isFrontEnd());

/** What mountInnerComponent put into an element: it is stopped when the element or what holds it goes away. */
const mounts = new Map<Node, Mounted<any>>();
/** the latest mount that is waiting for its async parts, per element: the latest wins */
const waiting = new Map<Node, object>();

const stopMountsIn = (node: Node, contentOnly: boolean) => {
  if (!mounts.size) return;
  for (const [el, mounted] of mounts) {
    if ((contentOnly && el === node) || !node.contains(el)) continue;
    mounts.delete(el);
    // the nodes go with what holds them
    mounted.stop(true);
  }
};

const renderer = isFrontEnd() ? createRenderer(createDomHost({ removing: stopMountsIn })) : (null as unknown as ReturnType<typeof createRenderer<any>>);

/** <style id="sty-..."> of the element's own css prop: it stays when the content is replaced */
const ownStyle = (el: Element) => {
  const first = el.firstChild as Element | null;
  return first && first.nodeName === 'STYLE' && first.id.startsWith('sty-') ? first : null;
};

// (on a server nothing is mounted)
const toElement = (selector: string | null | Element) =>
  renderer && selector ? ((typeof selector === 'string' ? document.querySelector(selector) : selector) as Element | null) : null;

/** Put the content in when its async parts are in; the latest call for an element wins. */
const mountReplacing = async (el: Element, vnode: VNode<any>, put: (fragment: DocumentFragment) => Node) => {
  const fragment = document.createDocumentFragment();
  const mounted = renderer.mount(vnode as any, fragment, true);
  const token = {};
  waiting.set(el, token);
  await mounted.ready;
  if (waiting.get(el) !== token) return mounted.stop();
  waiting.delete(el);
  const parent = put(fragment);
  mounts.set(parent, mounted);
  mounted.attach(parent);
  bindLinks();
};

/**
 * Replace what is in an element with a component (async ones are waited for, then it is put in at once). What was in
 * it is stopped: its effects, signals and onCleanup.
 */
export const mountInnerComponent = async (selector: string | null | Element, vnode: VNode<any>) => {
  const el = toElement(selector);
  if (!el) return;
  await mountReplacing(el, vnode, (fragment) => {
    callUnload(el, true);
    const style = ownStyle(el);
    el.textContent = '';
    if (style) el.appendChild(style);
    el.appendChild(fragment);
    return el;
  });
};

/** Replace an element with a component, which makes one element. */
export const mountOuterComponent = async (selector: string | Element, vnode: VNode<any>) => {
  const el = toElement(selector);
  if (!el || !el.parentNode) return;
  const parent = el.parentNode;
  await mountReplacing(el, vnode, (fragment) => {
    if (fragment.childNodes.length > 1) console.error('mountOuterComponent: the component must make one element:', fragment.childNodes.length);
    callUnload(el);
    parent.replaceChild(fragment, el);
    return parent;
  });
};

/**
 * Stop what follows signals in an element: the components that mountInnerComponent put into it or into elements in
 * it. The elements stay. keepSelf: the element is not going away (kept for older code; it is the same).
 */
export const callUnload = (el: Node | null | undefined, _keepSelf = false) => {
  if (!el || !mounts.size) return;
  for (const [target, mounted] of mounts) {
    if (!el.contains(target)) continue;
    mounts.delete(target);
    mounted.stop(true);
  }
};

/** Html into an element: what was in it is stopped first. Its own <style> stays. */
export const replaceInnerhtml = (el: Element, newHtml: string) => {
  const style = ownStyle(el);
  callUnload(el, true);
  el.innerHTML = newHtml;
  if (style) el.insertBefore(style, el.firstChild);
};

/** Stop the components in these nodes and take them out of the page. */
export const removeNodes = (nodes: Node[]) => {
  disposeNodes(nodes);
  nodes.forEach((node) => node.parentNode?.removeChild(node));
};

/** Stop what follows signals in these nodes. They stay in the page until something takes their place. */
export const disposeNodes = (nodes: Node[]) => nodes.forEach((node) => callUnload(node));

/** A url that the page can go to: a path of this site, http(s), mailto: or tel:. A javascript: or data: url would run
 * in the page (a url from a query, a link or a server's answer). Whether it may go to another site is the app's to check
 * (isSafeRedirectUrl: paths of this site only). */
export const isNavigableUrl = (url: string): boolean => {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(String(url).replace(/[\u0000- ]+/g, ''));
  return !scheme || /^(https?|mailto|tel)$/i.test(scheme[1]);
};

/** Loads url (or this page again) in the browser. Other schemes than http(s), mailto: and tel: are refused. */
export const refreshPage = async (url?: string) => {
  if (url && !isNavigableUrl(url)) {
    console.error(`refreshPage: not a url to go to: ${String(url).substring(0, 60)}`);
    return;
  }
  callUnload(document.querySelector('.lupine-root'));
  window.location.href = url || window.location.href;
};

/** {fn} as a vnode: a part that follows fn. onUpdate: called after each change. */
export const dynamicNode = (fn: () => any, onUpdate?: () => void): VNode<any> =>
  createVNode('Fragment', { children: onUpdate ? () => ((value) => (Promise.resolve().then(onUpdate), value))(fn()) : fn }) as any;

/** An html string as it is, not escaped. Never for text that comes from a user. */
export const rawHtml = (html: string): VNode<any> => createVNode('Fragment', { dangerouslySetInnerHTML: html }) as any;

/** The html of a component as a server makes it (props._html), kept for older code: renderToHtml of lupine.core/html. */
export const renderComponentAsync = async (type: any, props: any) => {
  props._html = [await renderToHtml(createVNode(type, props))];
};

export { renderToHtml };
