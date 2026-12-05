// For a web worker (lupine.native.core/web/worker):
//   import * as ort from 'onnxruntime-web/wasm';
//   import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm';
//   serveFunctions(onnxFunctions(ort, wasm));
// and in the app: addWorker('/app/worker.js', onnxNames). Files are addresses here; it runs on the CPU, with one thread
// unless the page is cross-origin isolated.
const types: { [type: string]: new (buffer: ArrayBuffer) => any } = { float32: Float32Array, float16: Uint16Array, int64: BigInt64Array, int32: Int32Array, uint8: Uint8Array, int8: Int8Array, bool: Uint8Array };

export const onnxNames = ['onnx.create', 'onnx.run', 'onnx.close'];

export const onnxFunctions = (ort: any, wasm: string): { [name: string]: (...args: any[]) => Promise<any> } => {
  ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
  if (!self.crossOriginIsolated) ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  const sessions = new Map<number, any>();
  let next = 1;
  let last: Promise<any> = Promise.resolve();
  // one after the other, as on native
  const queued = (fn: (...args: any[]) => Promise<any>) => (...args: any[]) => (last = last.catch(() => {}).then(() => fn(...args)));
  const lines = (list: { name: string; type: string; dims: readonly (number | string)[] }[]) => list.map((v) => `${v.name}\t${v.type}\t${v.dims.map((d) => (typeof d === 'number' ? d : -1)).join()}\n`).join('');
  const infos = (list: any[]) => lines(list.map((m) => ({ name: m.name, type: m.type, dims: m.shape || [] })));
  return {
    'onnx.create': queued(async (source: string) => {
      const session = await ort.InferenceSession.create(new URL(source, self.location.href).href, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      sessions.set(next, session);
      return `${next++}\tcpu\f${infos(session.inputMetadata)}\f${infos(session.outputMetadata)}`;
    }),
    'onnx.run': queued(async (id: number, spec: string, ...buffers: ArrayBuffer[]) => {
      const session = sessions.get(id);
      if (!session) throw new Error('onnx: the session is closed');
      const inputs: any = {};
      spec.split('\n').forEach((line, i) => {
        const [name, type, dims] = line.split('\t');
        inputs[name] = new ort.Tensor(type, new types[type](buffers[i]), dims ? dims.split(',').map(Number) : []);
      });
      const results = await session.run(inputs);
      const list = session.outputNames.map((name: string) => ({ name, type: results[name].type, dims: results[name].dims, data: results[name].data }));
      const head = new TextEncoder().encode(`cpu\f${lines(list)}`);
      const up = (n: number) => (n + 7) & ~7;
      const out = new Uint8Array(list.reduce((n: number, v: any) => n + up(v.data.byteLength), up(4 + head.length)));
      new Uint32Array(out.buffer, 0, 1)[0] = head.length;
      out.set(head, 4);
      let at = up(4 + head.length);
      for (const { name, data } of list) {
        out.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), at);
        at += up(data.byteLength);
        results[name].dispose();
      }
      return out.buffer;
    }),
    'onnx.close': queued(async (id: number) => {
      await sessions.get(id)?.release();
      sessions.delete(id);
    }),
  };
};
