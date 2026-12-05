// The side of a web worker: the entry file of a worker (lupineNative.web.entries) calls serveFunctions, the app addWorker.
export type WorkerFunction = (...args: any[]) => any;

/** Functions for native.call, run in this worker. Buffers that they return are moved, not copied. */
export const serveFunctions = (functions: { [name: string]: WorkerFunction }) => {
  (self as any).onmessage = async (e: MessageEvent) => {
    const { id, name, args } = e.data;
    try {
      const value = await functions[name](...args);
      (self as any).postMessage({ id, ok: true, value }, value instanceof ArrayBuffer ? [value] : []);
    } catch (error: any) {
      (self as any).postMessage({ id, ok: false, value: String(error?.message || error) });
    }
  };
};
