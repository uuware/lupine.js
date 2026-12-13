// The test hook of the native shells (__lupine.test, see cpp/lupine/host.h) in a page: the same automated tests run in a
// browser. A view is found by its testID (data-testid): the newest one that is still in the page, as on the platforms.
//   click | type (text at the caret) | toggle | text | fits | value | enabled | x y (in the parent) width height screenX screenY
//   (in the window) | focus | focused | blur | caret | touch ("start|move|end|cancel,time,id|count,x,y,...": in the view) |
//   screenshot, exit (nothing in a page: the driver of the browser takes the pictures)
import { testOrder } from './dom-host';

const find = (id: string): HTMLElement | null => {
  if (!id) return document.body;
  let found: HTMLElement | null = null;
  let newest = -1;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[data-testid="${CSS.escape(id)}"]`))) {
    const order = testOrder.get(el) ?? 0;
    if (order >= newest) (found = el), (newest = order);
  }
  return found;
};
const field = (el: HTMLElement) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null);

/** sets the value as typing does: the input event of the browser */
const setValue = (el: HTMLInputElement | HTMLTextAreaElement, value: string, caret: number) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
  try {
    el.setSelectionRange(caret, caret);
  } catch {}
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
};

// where the view was when the finger came down: the points of a drag are in those coordinates, also when the view moves
const origins = new WeakMap<HTMLElement, DOMRect>();
const touch = (el: HTMLElement, arg: string) => {
  const [type, , ...rest] = arg.split(',');
  const [, count] = (rest.shift() || '0|1').split('|');
  if (type === 'start' || !origins.has(el)) origins.set(el, el.getBoundingClientRect());
  const r = origins.get(el)!;
  const points = Number(count) || 1;
  for (let i = 0; i < points; i++) {
    const x = r.left + Number(rest[i * 2] || 0);
    const y = r.top + Number(rest[i * 2 + 1] || 0);
    const pointerId = 100 + i;
    const name = type === 'start' ? 'pointerdown' : type === 'move' ? 'pointermove' : type === 'end' ? 'pointerup' : 'pointercancel';
    const at = document.elementFromPoint(x, y) as HTMLElement | null;
    const target = type === 'start' ? (at && el.contains(at) ? at : el) : at || el;
    target.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, composed: true, pointerId, pointerType: 'touch', isPrimary: i === 0, clientX: x, clientY: y, button: 0, buttons: type === 'end' ? 0 : 1 }));
  }
  return true;
};

/** __lupine.test of a page (globalThis.__lupine is only on the platforms: the code checks it) */
export const webTest = (id: string, action: string, arg?: unknown): any => {
  const el = find(id);
  if (!el) return '<missing>';
  const input = field(el);
  const r = () => el.getBoundingClientRect();
  switch (action) {
    case 'click':
      el.click();
      return true;
    case 'toggle':
      el.click();
      return true;
    case 'longPress':
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 2 }));
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
      return true;
    case 'text':
      return input ? input.value : el instanceof HTMLButtonElement && el.title ? el.title : (el.textContent || '').replace(/ /g, ' ');
    case 'value':
      return input ? (input instanceof HTMLInputElement && input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value) : null;
    case 'enabled':
      return !(el as HTMLInputElement).disabled && el.getAttribute('aria-disabled') !== 'true';
    case 'fits':
      return el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
    case 'x':
      return el.offsetLeft;
    case 'y':
      return el.offsetTop;
    case 'screenX':
      return r().left;
    case 'screenY':
      return r().top;
    case 'width':
      return el.isConnected ? r().width : -1;
    case 'height':
      return r().height;
    case 'focus':
      (input || el).focus();
      return true;
    case 'focused':
      return document.activeElement === (input || el);
    case 'blur':
      (input || el).blur();
      return true;
    case 'caret':
      if (input) input.setSelectionRange(Number(arg), Number(arg));
      return true;
    case 'type': {
      if (!input) return false;
      const text = String(arg ?? '');
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      setValue(input, input.value.slice(0, start) + text + input.value.slice(end), start + text.length);
      return true;
    }
    case 'zoom': {
      // "scale,x,y": a pinch of a trackpad (a wheel with ctrl) at x, y of the view
      const [scale, x = '0', y = '0'] = String(arg).split(',');
      const b = r();
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -Math.log(Number(scale)) * 100, clientX: b.left + Number(x), clientY: b.top + Number(y) }));
      return true;
    }
    case 'touch':
      return touch(el, String(arg));
    case 'screenshot':
    case 'exit':
      return true;
  }
  return `<unknown action ${action}>`;
};
