import { Host } from 'lupine.native.core/host';
import { linkOf } from 'lupine.native.core';
import { setInputValue } from 'lupine.core/dom-value';
import { sanitizeUrlAttr } from 'lupine.core/html';
import { HTML_SANDBOX } from './sandbox';
import { baseCss, tagOf, toCss, transforms, translateCss } from './css';
import { fetchUrl, toUrl } from './services';

// The primitives of lupine.native in a browser: the native host of the html host of lupine.core/html (index.ts).

const events: { [name: string]: [string, (e: any) => any] } = {
  press: ['click', () => undefined],
  changeText: ['input', (e) => e.target.value],
};

const svg = 'http://www.w3.org/2000/svg';

/** when each view got its testID: the tests take the newest of those with the same id, as the shells do */
export const testOrder = new WeakMap<Element, number>();
let testSeq = 0;

/** the page that the app asked for, while the scroll is on its way */
const pages = new WeakMap<Element, { page: number; target: number | null }>();
const pageOf = (el: Element) => pages.get(el) || (pages.set(el, { page: 0, target: null }), pages.get(el)!);

// pointers on an element, as TouchEvent of gestures.ts
const listenTouch = (el: HTMLElement, call: (e: any) => void) => {
  const active = new Map<number, any>();
  let from: any;
  const send = (type: string, e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    const point = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top, pageX: e.clientX, pageY: e.clientY };
    if (type === 'start' || type === 'move') active.set(e.pointerId, point);
    else active.delete(e.pointerId);
    if (type === 'start') from = point;
    call({ type, point, touches: [...active.values()], time: e.timeStamp });
  };
  const onMove = (e: PointerEvent) => {
    if (!active.has(e.pointerId)) return;
    // not before it moves: a click would go to this view instead of the one inside
    if (el.matches('.ln-grab,.ln-grab-x,.ln-grab-y') && Math.hypot(e.clientX - from.pageX, e.clientY - from.pageY) > 4) {
      // a pointer that the browser doesn't know (made by a test, or already gone) can't be captured
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    }
    send('move', e);
  };
  const onEnd = (e: PointerEvent) => {
    if (active.has(e.pointerId)) send(e.type === 'pointerup' ? 'end' : 'cancel', e);
    if (!active.size) listen('removeEventListener');
  };
  // on the window: a mouse that leaves the view
  const listen = (what: 'addEventListener' | 'removeEventListener') => {
    window[what]('pointermove', onMove as any);
    window[what]('pointerup', onEnd as any);
    window[what]('pointercancel', onEnd as any);
  };
  let mouse = true;
  el.addEventListener('pointerdown', (e) => {
    mouse = e.pointerType === 'mouse';
    if (e.button > 0) return;
    if (!active.size) listen('addEventListener');
    send('start', e);
  });
  // a right click: where it is (secondary, the long press of gestures.ts), unless a view around it has a long press of
  // its own, as on macOS and Windows; not the menu of the browser (a held finger already made a long press)
  el.addEventListener('contextmenu', (e) => {
    for (let x: HTMLElement | null = el; x; x = x.parentElement) {
      if (listeners.get(x)?.longPress) return;
      if (x.matches('.ln-grab,.ln-grab-x,.ln-grab-y')) break;
    }
    e.preventDefault();
    if (!mouse) return;
    const r = el.getBoundingClientRect();
    call({ type: 'secondary', point: { id: 0, x: e.clientX - r.left, y: e.clientY - r.top, pageX: e.clientX, pageY: e.clientY }, touches: [], time: e.timeStamp });
  });
  // a pinch of a trackpad (a wheel with ctrl in Chrome, Edge and Firefox; gesture events in Safari) or a wheel with
  // ctrl: zoom events, for the pinches of gestures.ts (instead of zooming the page)
  const zoom = (type: 'zoom' | 'zoomend', x: number, y: number, scale: number, time: number) => {
    const r = el.getBoundingClientRect();
    call({ type, point: { id: 0, x: x - r.left, y: y - r.top, pageX: x, pageY: y }, touches: [], time, scale });
  };
  el.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    zoom('zoom', e.clientX, e.clientY, Math.exp((-e.deltaY * lines) / 100), e.timeStamp);
  }, { passive: false });
  let safari = 1;
  let at = { x: 0, y: 0 };
  el.addEventListener('gesturestart', (e: any) => {
    e.preventDefault();
    safari = 1;
    at = { x: e.clientX, y: e.clientY };
  });
  el.addEventListener('gesturechange', (e: any) => {
    e.preventDefault();
    if (!(e.scale > 0)) return;
    zoom('zoom', at.x, at.y, e.scale / safari, e.timeStamp);
    safari = e.scale;
  });
  el.addEventListener('gestureend', (e: any) => {
    e.preventDefault();
    zoom('zoomend', at.x, at.y, 1, e.timeStamp);
  });
};

/** scrolling views that stop at multiples of something */
const steps = new WeakMap<Element, number>();
const snapAt = (el: HTMLElement, step: number) => {
  const known = steps.has(el);
  steps.set(el, step);
  if (known) return;
  const rest = () => {
    const px = steps.get(el)!;
    if (!px) return;
    const row = el.classList.contains('ln-row');
    const at = row ? el.scrollLeft : el.scrollTop;
    const index = Math.round(at / px);
    const to = Math.min(index * px, row ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight);
    if (Math.abs(at - to) > 1) el.scrollTo({ [row ? 'left' : 'top']: to, behavior: 'smooth' });
    else listeners.get(el)?.snap?.(index);
  };
  let timer: any;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(rest, 150);
  };
  // Firefox has no scrollend after a wheel
  el.addEventListener('wheel', later, { passive: true });
  if ('onscrollend' in window) el.addEventListener('scrollend', rest);
  else el.addEventListener('scroll', later);
};

// what is pulled beyond the top, by a wheel or a finger; 0: it was let go
const listenOverscroll = (el: HTMLElement, call: (distance: number) => void) => {
  let pulled = 0;
  let timer: any;
  let from: number | null = null;
  const pull = (distance: number) => {
    if (distance !== pulled) call((pulled = Math.max(0, distance)));
  };
  el.style.overscrollBehaviorY = 'contain';
  el.addEventListener('wheel', (e) => {
    if (el.scrollTop > 0 || (e.deltaY >= 0 && !pulled)) return;
    pull(pulled - e.deltaY / 2);
    // a wheel doesn't tell when it is let go
    clearTimeout(timer);
    timer = setTimeout(() => pull(0), 200);
  }, { passive: true });
  el.addEventListener('touchstart', (e) => (from = el.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null), { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (from === null) return;
    const distance = (e.touches[0].clientY - from) / 2;
    if (distance <= 0 && !pulled) return;
    if (e.cancelable) e.preventDefault();
    pull(distance);
  });
  for (const t of ['touchend', 'touchcancel']) {
    el.addEventListener(t, () => {
      from = null;
      pull(0);
    });
  }
};

/** a picture or a video that is loaded with headers */
const requested = new WeakMap<HTMLElement, { src: string; headers: string }>();
const requestOf = (el: HTMLElement) => requested.get(el) || (requested.set(el, { src: '', headers: '' }), requested.get(el)!);
const setSource = (el: any) => {
  const { src, headers } = requestOf(el);
  if (!src) return el.removeAttribute('src');
  const own = /^(data:|blob:|\/files\/)/.test(src);
  if (!headers && !own) return void (el.src = src);
  (headers && !own ? fetchUrl(src, headers) : toUrl(src)).then(
    (url) => {
      const now = requestOf(el);
      if (now.src === src && now.headers === headers) el.src = url;
    },
    () => {
      const now = requestOf(el);
      if (now.src !== src || now.headers !== headers) return;
      el.removeAttribute('src');
      el.dispatchEvent(new Event('error'));
    }
  );
};

const listeners = new WeakMap<Node, { [name: string]: (payload?: any) => void }>();

/** A view of a plugin; its type has a dot in it. */
export interface ModuleView {
  el: HTMLElement;
  setProp(name: string, value: any): void;
  listen?(event: string): void;
  command?(name: string, value?: any): void;
  removed?(): void;
}
const factories = new Map<string, (emit: (event: string, payload?: any) => void) => ModuleView>();
const modules = new WeakMap<HTMLElement, ModuleView>();
export const addView = (type: string, create: (emit: (event: string, payload?: any) => void) => ModuleView) => void factories.set(type, create);
const commonProps = new Set(['testID', 'hidden', 'transition', 'repeat', 'pointerEvents', 'grabTouches', 'feedback', 'catchTouches']);

/**
 * repeat (repeatText of animation.ts): Web Animations, which the browser runs without JavaScript in its frames. Its
 * transforms are in properties of their own (translate, rotate, scale), which come on top of the transform of the style.
 */
const repeating = new WeakMap<HTMLElement, Animation[]>();
const cssEasing: { [name: string]: string } = { linear: 'linear', easeIn: 'ease-in', easeOut: 'ease-out', easeInOut: 'ease-in-out' };
const setRepeats = (el: HTMLElement, text: string) => {
  repeating.get(el)?.forEach((a) => a.cancel());
  repeating.delete(el);
  if (!text || !el.animate) return;
  const list = text.split(';').map((spec) => {
    const [prop, from, to, ms, alternate, easing, offset, rest] = spec.split(',');
    const css = prop === 'translateX' || prop === 'translateY' ? 'translate' : prop === 'scaleX' || prop === 'scaleY' ? 'scale' : prop;
    const value = (v: number) =>
      prop === 'translateX' ? `${v}px 0px` : prop === 'translateY' ? `0px ${v}px` : prop === 'scaleX' ? `${v} 1` : prop === 'scaleY' ? `1 ${v}` : prop === 'rotate' ? `${v}deg` : String(v);
    const d = Math.max(1, Number(ms));
    const r = Math.max(0, Number(rest) || 0);
    const back = alternate === '1';
    const round = r + (back ? 2 : 1) * d;
    // back again as a film run backwards: an easing that starts slowly ends slowly
    const there = cssEasing[easing] || 'linear';
    const again = cssEasing[easing === 'easeIn' ? 'easeOut' : easing === 'easeOut' ? 'easeIn' : easing] || 'linear';
    const frames: Keyframe[] = r ? [{ [css]: value(Number(from)), offset: 0 }] : [];
    frames.push({ [css]: value(Number(from)), offset: r / round, easing: there });
    frames.push({ [css]: value(Number(to)), offset: (r + d) / round, easing: again });
    if (back) frames.push({ [css]: value(Number(from)), offset: 1 });
    // translateX and translateY of one element: both count
    return el.animate(frames, { duration: round, iterations: Infinity, delay: -(Number(offset) || 0), composite: css === 'translate' ? 'add' : 'replace' });
  });
  repeating.set(el, list);
};

const replaced = new Set(['CANVAS', 'IMG', 'VIDEO', 'IFRAME']);
const stretched = new WeakMap<HTMLElement, { [size: string]: boolean }>();
const stretch = (el: HTMLElement, a: string, b: string, size: string, given: boolean) => {
  const own = stretched.get(el) || {};
  stretched.set(el, own);
  if (given) own[size] = true; // the app's
  if (own[size] || !el.style.getPropertyValue(a) || !el.style.getPropertyValue(b)) return;
  el.style.setProperty(size, `calc(100% - ${el.style.getPropertyValue(a)} - ${el.style.getPropertyValue(b)})`);
};

export const domHost: Host<HTMLElement> = {
  createNode: (type, _parent, props) => {
    if (type.includes('.')) {
      const create = factories.get(type);
      if (!create) throw new Error(`no view ${type} on the web`);
      const module = create((event, payload) => listeners.get(module.el)?.[event]?.(payload));
      module.el.classList.add('ln', 'ln-view');
      modules.set(module.el, module);
      return module.el;
    }
    if (type === 'icon') {
      const el = document.createElementNS(svg, 'svg') as any;
      el.setAttribute('viewBox', '0 0 24 24');
      el.setAttribute('class', 'ln ln-icon');
      el.appendChild(document.createElementNS(svg, 'path'));
      return el;
    }
    // href: a view or a text that is a link (crawlers follow it, a new tab opens it)
    const el = document.createElement(tagOf(type, props));
    el.className = `ln ln-${type}`;
    if (type === 'slider') {
      (el as HTMLInputElement).type = 'range';
      Object.assign(el, { min: 0, max: 1, step: 'any' });
    }
    if (type === 'video') (el as HTMLVideoElement).playsInline = true;
    // a page in a page: videos (autoplay, the whole screen) and maps work as in a WebView of the platforms
    if (type === 'webview') {
      el.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write');
      el.setAttribute('allowfullscreen', '');
      el.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    }
    if (type === 'image') (el as HTMLImageElement).draggable = false;
    if (type === 'switch') (el as HTMLInputElement).type = 'checkbox';
    if (type === 'button') (el as HTMLButtonElement).type = 'button';
    return el;
  },
  setProp: (el: any, name, value) => {
    const module = modules.get(el);
    if (module && !commonProps.has(name)) return module.setProp(name, value);
    if (name === 'spans') {
      el.textContent = '';
      for (const span of String(value).split('\u001e')) {
        if (!span) continue;
        const [text, color, size, weight, decoration, background, id, style, family] = span.split('\u001f');
        const s = document.createElement('span');
        if (id) {
          s.dataset.span = id;
          s.style.cursor = 'pointer';
        }
        s.textContent = text;
        if (color) s.style.color = color;
        if (size) s.style.fontSize = `${size}px`;
        if (weight) s.style.fontWeight = weight;
        if (decoration) s.style.textDecoration = decoration;
        if (background) s.style.backgroundColor = background;
        if (style) s.style.fontStyle = style;
        if (family) s.style.fontFamily = family;
        el.appendChild(s);
      }
    } else if (name === 'src') {
      // never javascript: or a page made of data (a web view of an address from content)
      const src = String(value || '');
      const frame = el.localName === 'iframe';
      requestOf(el).src = sanitizeUrlAttr(src, frame ? 'href' : 'src') === src ? src : '';
      if (frame) el.removeAttribute('sandbox');
      setSource(el);
    } else if (name === 'headers') {
      requestOf(el).headers = String(value || '');
      if (requestOf(el).src) setSource(el);
    } else if (name === 'html') {
      // a page of its own, as in the apps: its scripts run, but not in the site (its session, its storage). What
      // evaluateJavaScript sends comes as a message
      el.setAttribute('sandbox', HTML_SANDBOX);
      el.srcdoc = `<script>window.lupine={postMessage:t=>parent.postMessage({lupine:t},'*')};addEventListener('message',e=>{if(e.source===parent&&e.data&&typeof e.data.lupineEval==='string')(0,eval)(e.data.lupineEval)})</script>${value ?? ''}`;
    }
    else if (name === 'resizeMode') el.style.objectFit = value === 'stretch' ? 'fill' : value === 'center' ? 'none' : value;
    else if (name === 'tintColor') {
      // a mask in one color instead of the picture
      el.lnTint = true;
      const paint = () => {
        if (!el.src) return;
        el.style.webkitMask = `url("${el.src}") center / contain no-repeat`;
        el.style.backgroundColor = value;
        el.style.objectPosition = '-9999px';
      };
      el.addEventListener('load', paint);
      paint();
    } else if (name === 'size') el.classList.toggle('ln-spinner-large', value === 'large');
    else if (name === 'paused') value ? el.pause() : el.play().catch(() => {});
    else if (name === 'muted' || name === 'loop' || name === 'controls') el[name] = !!value;
    else if (name === 'pointerEvents') {
      el.classList.toggle('ln-through', value === 'none');
      el.classList.toggle('ln-none', value === 'box-none');
    } else if (name === 'grabTouches') for (const c of ['ln-grab', 'ln-grab-x', 'ln-grab-y']) el.classList.toggle(c, !!value && c === (value === true ? 'ln-grab' : `ln-grab-${value}`));
    else if (name === 'snapInterval') snapAt(el, Number(value) || 0);
    else if (name === 'selectable') el.classList.toggle('ln-selectable', !!value);
    else if (name === 'maxLength') el.maxLength = value;
    else if (name === 'editable') el.readOnly = value === false;
    else if (name === 'autoFocus') value && setTimeout(() => el.focus(), 50);
    else if (name === 'placeholderColor') el.style.setProperty('--ln-placeholder', value);
    else if (name === 'returnKey') el.enterKeyHint = value;
    else if (name === 'showsIndicator') el.classList.toggle('ln-bars', value === false);
    else if (name === 'scrollEnabled') el.style.overflow = value === false ? 'hidden' : '';
    else if (name === 'text' || name === 'title') {
      const text = value === undefined || value === null ? '' : String(value);
      if (el.firstChild) el.firstChild.data = text;
      else el.textContent = text;
    } else if (name === 'value') {
      if (el.type === 'checkbox') el.checked = !!value;
      else if (el.type === 'range') el.value = String(value ?? 0);
      else setInputValue(el, value);
      (el as any).lnContentSize?.();
    } else if (name === 'disabled') el.disabled = !!value;
    else if (name === 'placeholder') el.placeholder = value ?? '';
    else if (name === 'secureTextEntry') el.type = value ? 'password' : 'text';
    else if (name === 'href') {
      // an address from content: never javascript: or a file (linkOf)
      const to = value === undefined || value === null ? '' : linkOf(String(value), 'web');
      if (!to) el.removeAttribute('href');
      else el.setAttribute('href', to);
    } else if (name === 'testID') {
      el.dataset.testid = value;
      testOrder.set(el, ++testSeq);
    }
    else if (name === 'min' || name === 'max' || name === 'step') el[name] = String(value);
    else if (name === 'path') el.firstChild.setAttribute('d', value);
    else if (name === 'fill') {
      el.style.fill = value ? 'currentColor' : '';
      el.style.stroke = value ? 'none' : '';
    } else if (name === 'strokeWidth') el.style.strokeWidth = String(value);
    else if (name === 'numberOfLines') {
      el.classList.toggle('ln-lines', !!value);
      el.style.webkitLineClamp = value ? String(value) : '';
    } else if (name === 'keyboardType') el.inputMode = value === 'number' ? 'numeric' : value === 'decimal' || value === 'email' ? value : 'text';
    else if (name === 'bare') el.classList.toggle('ln-bare', !!value);
    else if (name === 'horizontal') el.classList.toggle('ln-row', !!value);
    else if (name === 'paging') el.classList.toggle('ln-paging', !!value);
    else if (name === 'feedback') el.classList.toggle('ln-calm', !value);
    else if (name === 'transition') el.style.transition = value ? `transform ${value}ms ease-out, opacity ${value}ms` : '';
    else if (name === 'repeat') setRepeats(el, value ? String(value) : '');
    else if (name === 'page') {
      const state = pageOf(el);
      state.page = state.target = Number(value) || 0;
      // a new one has no size yet
      if (el.isConnected) el.scrollTo({ left: state.page * el.clientWidth, behavior: 'smooth' });
      else if (state.page) requestAnimationFrame(() => el.scrollTo({ left: state.page * el.clientWidth, behavior: 'instant' }));
    }
  },
  setStyle: (el, name, value) => {
    if (name in transforms) el.style.transform = translateCss;
    if (name === 'zIndex') el.classList.toggle('ln-z', !!value);
    else if (name === 'flexDirection') el.classList.toggle('ln-dr', String(value ?? '').startsWith('row'));
    if (name === 'color' && (el as any).lnTint) return;
    toCss(name, value).forEach(([n, v]) => (v === null ? el.style.removeProperty(n) : el.style.setProperty(n, v)));
    if (replaced.has(el.tagName)) {
      // CSS doesn't stretch these between left and right
      if (name === 'left' || name === 'right' || name === 'width') stretch(el, 'left', 'right', 'width', name === 'width' && value !== undefined);
      if (name === 'top' || name === 'bottom' || name === 'height') stretch(el, 'top', 'bottom', 'height', name === 'height' && value !== undefined);
    }
  },
  setEvent: (el, name, handler) => {
    let map = listeners.get(el);
    if (!map) listeners.set(el, (map = {}));
    const first = !map[name];
    map[name] = handler;
    if (!first) return;
    if (modules.has(el) && !['press', 'longPress', 'touch', 'layout'].includes(name)) return modules.get(el)!.listen?.(name);
    const call = (payload?: any) => listeners.get(el)![name](payload);
    if (name === 'submit') {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) call((el as HTMLInputElement).value);
      });
    } else if (name === 'touch') {
      listenTouch(el, call);
    } else if (name === 'overscroll') {
      listenOverscroll(el, call);
    } else if (name === 'spanPress') {
      // before a press of the text itself or of what is around it
      el.addEventListener('click', (e) => {
        const part = (e.target as HTMLElement).closest('[data-span]');
        if (!part || !el.contains(part)) return;
        e.stopPropagation();
        call(Number((part as HTMLElement).dataset.span));
      }, { capture: true });
    } else if (name === 'layout') {
      new ResizeObserver(() => {
        if (el.isConnected) call({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
      }).observe(el);
    } else if (name === 'scroll') {
      el.addEventListener('scroll', () => call({ x: el.scrollLeft, y: el.scrollTop, contentWidth: el.scrollWidth, contentHeight: el.scrollHeight, width: el.clientWidth, height: el.clientHeight }));
    } else if (name === 'wheel') {
      el.addEventListener('wheel', (e) => {
        // with ctrl: a pinch (see listenTouch)
        if (e.ctrlKey) return;
        e.preventDefault();
        const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
        const r = el.getBoundingClientRect();
        call({ dx: e.deltaX * k, dy: e.deltaY * k, x: e.clientX - r.left, y: e.clientY - r.top });
      }, { passive: false });
    } else if (name === 'hover') {
      el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && call(true));
      el.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && call(false));
    } else if (name === 'longPress') {
      let timer: any;
      const stop = () => clearTimeout(timer);
      let mouse = false;
      el.addEventListener('pointerdown', (e: PointerEvent) => {
        mouse = e.pointerType === 'mouse';
        if (mouse && e.button !== 0) return;
        stop();
        timer = setTimeout(() => {
          // no press after it
          el.addEventListener('click', (e) => e.stopImmediatePropagation(), { once: true, capture: true });
          call();
        }, 500);
      });
      for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'pointermove']) el.addEventListener(t, (e: any) => (t !== 'pointermove' || Math.hypot(e.movementX, e.movementY) > 4) && stop());
      // a right click is a long press (a context menu); a held finger already made one
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (mouse) (stop(), call());
      });
    } else if (name === 'load') {
      const media = el as any;
      el.addEventListener(el.tagName === 'VIDEO' ? 'loadedmetadata' : 'load', () =>
        call(
          el.tagName === 'IFRAME'
            ? media.src
            : el.tagName === 'VIDEO'
            ? { width: media.videoWidth, height: media.videoHeight, duration: Number.isFinite(media.duration) ? media.duration : 0 }
            : { width: media.naturalWidth, height: media.naturalHeight },
        )
      );
    } else if (name === 'contentSize') {
      // the size its text needs: the height of a text area for all its lines (scrollHeight, measured at no height)
      let last = '';
      const send = () => {
        if (!el.isConnected) return;
        const height = el.style.height;
        el.style.height = '0px';
        const size = { width: el.scrollWidth, height: el.scrollHeight };
        el.style.height = height;
        const key = `${size.width},${size.height}`;
        if (key !== last) call(((last = key), size));
      };
      (el as any).lnContentSize = () => requestAnimationFrame(send);
      el.addEventListener('input', send);
      new ResizeObserver(send).observe(el);
      requestAnimationFrame(send);
    } else if (name === 'progress') {
      const video = el as HTMLVideoElement;
      const send = () => call({ position: video.currentTime || 0, duration: Number.isFinite(video.duration) ? video.duration : 0 });
      for (const t of ['timeupdate', 'seeked', 'loadedmetadata']) el.addEventListener(t, send);
    } else if (name === 'buffering') {
      el.addEventListener('waiting', () => call(true));
      for (const t of ['playing', 'canplay', 'pause']) el.addEventListener(t, () => call(false));
    } else if (name === 'error') {
      el.addEventListener('error', () => call('cannot load'));
    } else if (name === 'end') {
      el.addEventListener('ended', () => call());
    } else if (name === 'message') {
      window.addEventListener('message', (e) => {
        if (e.source === (el as HTMLIFrameElement).contentWindow && e.data && typeof e.data.lupine === 'string') call(`\u00011${e.origin}\n${e.data.lupine}`);
      });
    } else if (name === 'valueChange') {
      const range = (el as HTMLInputElement).type === 'range';
      el.addEventListener(range ? 'input' : 'change', (e: any) => call(range ? Number(e.target.value) : e.target.checked));
    } else if (name === 'page') {
      const state = pageOf(el);
      el.addEventListener('scroll', () => {
        if (!el.clientWidth) return;
        const page = Math.round(el.scrollLeft / el.clientWidth);
        if (state.target !== null) {
          if (page === state.target) state.target = null;
          return;
        }
        if (page !== state.page) call((state.page = page));
      });
      el.addEventListener('pointerdown', () => (state.target = null));
    } else {
      const [type, payload] = events[name] || [name, () => undefined];
      el.addEventListener(type, (e) => {
        if (name === 'press' && el.tagName === 'A') {
          // a link: with a key or another button the browser opens it (a new tab); a click is the app's
          const m = e as MouseEvent;
          if (m.ctrlKey || m.metaKey || m.shiftKey || m.altKey || m.button > 0) return;
          e.preventDefault();
        }
        // like native: a press belongs to the innermost node that handles it
        if (name === 'press') e.stopPropagation();
        call(payload(e));
      });
      if (name === 'press') el.classList.add('ln-press');
    }
  },
  // the host of html inserts and removes (lupine.core/html: moves keep focus and scroll positions)
  insert: (parent, child, before) => void parent.insertBefore(child, before),
  remove: (parent, child) => void parent.removeChild(child),
  draw: (el, width, height, paint) => {
    const canvas = el as HTMLCanvasElement;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const ctx = canvas.getContext('2d')!;
    ctx.reset?.();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    paint(ctx);
  },
  release: (el) => modules.get(el)?.removed?.(),
  command: (el: any, name, value) => {
    if (modules.has(el)) return modules.get(el)!.command?.(name, value);
    if (name === 'focus' || name === 'blur') el[name]();
    else if (name === 'scrollTo') {
      const [left, top, smooth] = String(value).split(',').map(Number);
      const go = () => el.scrollTo({ left, top, behavior: smooth ? 'smooth' : 'instant' });
      // a new one has no size yet
      if (el.isConnected) go();
      else requestAnimationFrame(go);
    } else if (name === 'seek') el.currentTime = Number(value);
    else if (name === 'play') el.play();
    else if (name === 'pause') el.pause();
    else if (name === 'fullscreen') {
      if (value === false || value === 0) void (document.fullscreenElement === el && document.exitFullscreen());
      else void el.requestFullscreen?.().catch(() => {});
    }
    else if (name === 'eval') {
      if (el.hasAttribute('sandbox')) el.contentWindow?.postMessage({ lupineEval: String(value) }, '*');
      else el.contentWindow?.eval?.(String(value));
    }
  },
  measure: (el) => {
    const r = el.getBoundingClientRect();
    return { x: el.offsetLeft, y: el.offsetTop, width: r.width, height: r.height, pageX: r.left, pageY: r.top };
  },
};

export const addBaseCss = () => {
  if (document.getElementById('ln-css')) return;
  const style = document.createElement('style');
  style.id = 'ln-css';
  style.textContent = baseCss;
  document.head.appendChild(style);
};
