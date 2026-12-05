/**
 * Write the value of an <input> / <textarea> without disturbing the user:
 * - the same value isn't written (it would move the caret),
 * - nothing is written while an input method is composing; the latest value is written when it ends,
 * - the caret keeps its distance from the end.
 */
export const setInputValue = (el: any, value: any) => {
  const text = value === null || value === undefined || value === false ? '' : String(value);
  if (!el._ljIme) {
    el._ljIme = true;
    el.addEventListener('compositionstart', () => (el._ljComposing = true));
    el.addEventListener('compositionend', () => {
      el._ljComposing = false;
      const pending = el._ljPending;
      el._ljPending = undefined;
      if (pending !== undefined) writeValue(el, pending);
    });
  }
  if (el._ljComposing) el._ljPending = text;
  else writeValue(el, text);
};

const writeValue = (el: any, text: string) => {
  if (el.value === text) return;
  const focused = el.getRootNode && el.getRootNode().activeElement === el;
  // selectionEnd is null (or throws in old browsers) for types such as number and date
  let fromEnd = -1;
  if (focused) {
    try {
      if (typeof el.selectionEnd === 'number') fromEnd = el.value.length - el.selectionEnd;
    } catch {}
  }
  el.value = text;
  if (fromEnd >= 0) {
    const pos = Math.max(0, text.length - fromEnd);
    try {
      el.setSelectionRange(pos, pos);
    } catch {}
  }
};
