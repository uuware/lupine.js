// Other programs, on desktops (macOS, Windows).
import { services, toBuffer } from './app-services';

export interface Process {
  /** waits until the program has taken it */
  write(data: ArrayBuffer | Uint8Array): Promise<void>;
  closeInput(): Promise<void>;
  /** of its output (with `output`): that many bytes, fewer before the end, null at the end */
  read(size: number): Promise<Uint8Array | null>;
  /** its exit code, when it has ended */
  exit: Promise<number>;
  kill(): void;
}
export interface ProcessOptions {
  env?: { [name: string]: string };
  cwd?: string;
  /** its output will be read, until the end or kill */
  output?: boolean;
  /** lines of its error output */
  onLine?: (line: string) => void;
}

const list = (items: string[]) => items.join('\u001f');

/** Starts a program (its path); it ends with the app. */
export const startProcess = (program: string, args: string[] = [], { env = {}, cwd = '', output = false, onLine }: ProcessOptions = {}): Process => {
  const call = (name: string, ...more: any[]) => services().call(`process.${name}`, id, ...more);
  const id: number = services().callSync('process.start', program, list(args), list(Object.entries(env).map(([k, v]) => `${k}=${v}`)), cwd, output);
  let reading = output;
  let running = true;
  const done = () => !running && !reading && services().callSync('process.release', id);
  const lines = async () => {
    for (let line: string | null; (line = await call('readLine')); ) onLine?.(line);
  };
  const exit = Promise.all([call('wait') as Promise<number>, lines()]).then(([code]) => {
    running = false;
    done();
    return code;
  });
  const end = () => {
    reading = false;
    done();
  };
  return {
    write: (data) => call('write', toBuffer(data)),
    closeInput: () => call('write', null),
    read: async (size) => {
      const data: ArrayBuffer | null = await call('read', size);
      if (data) return new Uint8Array(data);
      end();
      return null;
    },
    exit,
    kill: () => {
      if (running) services().callSync('process.kill', id);
      end();
    },
  };
};
