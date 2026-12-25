// Runs ONNX models on the device. Every call works on a thread of its own, one after the other.
import { native } from 'lupine.native.core';

export type TensorType = 'float32' | 'float16' | 'int64' | 'int32' | 'uint8' | 'int8' | 'bool';
export interface Tensor {
  type: TensorType;
  dims: number[];
  /** float16, int64 and bool are their bytes (2, 8 and 1 each) */
  data: Float32Array | Int32Array | Uint8Array | Int8Array;
}
/** a dimension that the model leaves open is -1 */
export interface ValueInfo {
  name: string;
  type: TensorType;
  dims: number[];
}
export interface SessionOptions {
  /** 'auto': Core ML on Apple, NNAPI on Android; the CPU for what they can't and elsewhere. 'cpu' by default */
  accelerator?: 'cpu' | 'auto';
  /** by default half of the cores, 2 to 4 */
  threads?: number;
}
export interface Session {
  inputs: ValueInfo[];
  outputs: ValueInfo[];
  /** what it runs on: cpu, coreml, nnapi */
  accelerator: string;
  run(inputs: { [name: string]: Tensor }): Promise<{ [name: string]: Tensor }>;
  /**
   * Ends the runs that were asked for until now: their promises fail with an error whose message ends with "cancelled".
   * On the web what is running is finished.
   */
  cancel(): void;
  /** Frees the memory. What is running is finished before. */
  close(): Promise<void>;
}

const encode = (list: ValueInfo[]) => list.map((v) => `${v.name}\t${v.type}\t${v.dims.join()}`).join('\n');
const decode = (text: string): ValueInfo[] =>
  text.split('\n').filter(Boolean).map((line) => {
    const [name, type, dims] = line.split('\t');
    return { name, type: type as TensorType, dims: dims ? dims.split(',').map(Number) : [] };
  });

const sizes = { float32: 4, float16: 2, int64: 8, int32: 4, uint8: 1, int8: 1, bool: 1 };
const view = (type: TensorType, buffer: ArrayBuffer, at: number, count: number) =>
  type === 'float32' ? new Float32Array(buffer, at, count)
  : type === 'int32' ? new Int32Array(buffer, at, count)
  : type === 'int8' ? new Int8Array(buffer, at, count)
  : new Uint8Array(buffer, at, count * sizes[type]);

export const tensor = (type: TensorType, data: Tensor['data'], dims: number[]): Tensor => ({ type, data, dims });

/** source: an imported .onnx file (asset:/..., on the web an address) or the path of one. */
export const createSession = async (source: string, options: SessionOptions = {}): Promise<Session> => {
  const text: string = await native.call('onnx.create', source, options.accelerator || 'cpu', options.threads || 0);
  const [head, inputs, outputs] = text.split('\f');
  const [id, accelerator] = head.split('\t');
  let runs = 0;
  const session: Session = {
    inputs: decode(inputs),
    outputs: decode(outputs),
    accelerator,
    run: async (values) => {
      const names = Object.keys(values);
      const buffers = names.map((n) => {
        const { buffer, byteOffset, byteLength } = values[n].data;
        return byteLength === buffer.byteLength ? buffer : buffer.slice(byteOffset, byteOffset + byteLength);
      });
      // [size of the text, text, values of 8 bytes' alignment ...]; the text: accelerator, outputs
      const result: ArrayBuffer = await native.call('onnx.run', Number(id), encode(names.map((name) => ({ name, type: values[name].type, dims: values[name].dims }))), ...buffers, ++runs);
      const size = new Uint32Array(result, 0, 1)[0];
      let head = '';
      new Uint8Array(result, 4, size).forEach((c) => (head += String.fromCharCode(c)));
      const [used, list] = head.split('\f');
      session.accelerator = used;
      let at = (4 + size + 7) & ~7;
      const out: { [name: string]: Tensor } = {};
      for (const { name, type, dims } of decode(list)) {
        const count = dims.reduce((a, b) => a * b, 1);
        out[name] = { type, dims, data: view(type, result, at, count) };
        at = (at + count * sizes[type] + 7) & ~7;
      }
      return out;
    },
    cancel: () => {
      try {
        native.callSync('onnx.cancel', Number(id), runs);
      } catch {} // the web
    },
    close: () => native.call('onnx.close', Number(id)),
  };
  return session;
};
