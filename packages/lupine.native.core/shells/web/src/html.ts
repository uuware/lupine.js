import { addView } from './dom-host';

// Html (src/html.ts): html as it is in a box of the page (an ad, a widget of another site). Its scripts run as scripts
// added to a page do: a script made by innerHTML doesn't, a new element with the same attributes and text does.
//
// The boxes around it stay as the app made them: some scripts change the styles of the elements above theirs (an
// AdSense unit sets height: auto !important on each of them, so a page that scrolls in a box of its own lost its
// height and showed nothing). The app never sets a style with !important: such a style of a box around it is taken
// out again and the app's own value comes back.

/** the styles that the app gave the boxes around an Html (to put back what a script of the Html replaced) */
const own = new WeakMap<HTMLElement, Map<string, string>>();
const snapshot = (el: HTMLElement) => {
  const m = new Map<string, string>();
  for (let i = 0; i < el.style.length; i++) {
    const p = el.style[i];
    if (el.style.getPropertyPriority(p) !== 'important') m.set(p, el.style.getPropertyValue(p));
  }
  own.set(el, m);
};
const restore = (el: HTMLElement) => {
  const m = own.get(el) ?? new Map<string, string>();
  const forced: string[] = [];
  for (let i = 0; i < el.style.length; i++) if (el.style.getPropertyPriority(el.style[i]) === 'important') forced.push(el.style[i]);
  if (!forced.length) {
    // a change of the app: what it is now is the app's
    snapshot(el);
    return;
  }
  for (const p of forced) {
    el.style.removeProperty(p);
    if (m.has(p)) el.style.setProperty(p, m.get(p)!);
  }
};

/** watches the boxes around el (once it is in the page) */
export const guardAncestors = (el: HTMLElement): (() => void) => {
  if (typeof MutationObserver === 'undefined') return () => {};
  const observer = new MutationObserver((changes) => {
    for (const c of changes) if (c.target !== el && c.target instanceof HTMLElement) restore(c.target);
  });
  let timer: any;
  let tries = 0;
  const watch = () => {
    if (!el.isConnected) {
      if (tries++ < 100) timer = setTimeout(watch, 50);
      return;
    }
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      // what was forced before it was watched goes too
      restore(p);
      observer.observe(p, { attributes: true, attributeFilter: ['style'] });
    }
  };
  watch();
  return () => {
    clearTimeout(timer);
    observer.disconnect();
  };
};

export const addHtml = () =>
  addView('html.view', () => {
    const el = document.createElement('div');
    let shown: string | undefined;
    let unguard: (() => void) | undefined;
    return {
      el,
      setProp: (name, value) => {
        if (name !== 'markup') return;
        const html = String(value ?? '');
        if (html === shown) return;
        shown = html;
        unguard ??= guardAncestors(el);
        el.innerHTML = html;
        for (const old of Array.from(el.querySelectorAll('script'))) {
          const s = document.createElement('script');
          for (const a of Array.from(old.attributes)) s.setAttribute(a.name, a.value);
          s.text = old.text;
          old.replaceWith(s);
        }
      },
      removed: () => {
        unguard?.();
        unguard = undefined;
      },
    };
  });
