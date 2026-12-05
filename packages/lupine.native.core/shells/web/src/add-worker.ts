import { addFunction } from './services';

/** Functions by name (native.call) that a worker offers with serveFunctions. It starts with the first call. */
export const addWorker = (url: string, names: string[]) => {
  let worker: Worker | undefined;
  let next = 1;
  const waiting = new Map<number, [(v: any) => void, (e: Error) => void]>();
  const start = () => {
    worker = new Worker(url);
    worker.onmessage = ({ data }) => {
      const [done, fail] = waiting.get(data.id) || [];
      waiting.delete(data.id);
      if (data.ok) done?.(data.value);
      else fail?.(new Error(data.value));
    };
    worker.onerror = (e) => {
      waiting.forEach(([, fail]) => fail(new Error(e.message || `${url} has stopped`)));
      waiting.clear();
      worker?.terminate();
      worker = undefined;
    };
    return worker;
  };
  for (const name of names)
    addFunction(name, (...args) =>
      new Promise((done, fail) => {
        waiting.set(next, [done, fail]);
        (worker || start()).postMessage({ id: next++, name, args });
      })
    );
};
