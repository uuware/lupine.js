import { Accessor, createSignal, Setter } from 'lupine.core';

export interface Field<T> extends Accessor<T> {
  set: Setter<T>;
  /** props of <input>, <textarea>, <select>; `{...name.input}` */
  input: { value: () => string; onInput: (e: any) => void };
  /** props of <input type='checkbox'>; `{...on.check}` */
  check: { checked: () => boolean; onChange: (e: any) => void };
}

/**
 * A signal that is the value of a form element:
 *   const title = createField('');   <input {...title.input} />   title();   title.set('new');
 */
export const createField = <T = string>(initial: T): Field<T> => {
  const [get, set] = createSignal<T>(initial);
  return Object.assign(() => get(), {
    set,
    input: { value: () => String(get() ?? ''), onInput: (e: any) => void set(() => e.target.value) },
    check: { checked: () => !!get(), onChange: (e: any) => void set(() => e.target.checked) },
  });
};
