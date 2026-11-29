import { Logger } from './logger';

const fs = require('fs/promises');
const vm = require('vm');

export class RuntimeRequire {
  logger: Logger;
  constructor() {
    this.logger = new Logger('RuntimeRequire');
  }

  // static require(p: string) {
  //   logger.debug('require: ' + p);
  //   return eval('require')(p);
  // }

  // static requireRelative(rootPath: string, relativePath: string) {
  //   const p = path.resolve(rootPath, relativePath);
  //   logger.debug('require: ' + p);
  //   return eval('require')(p);
  // }

  static async loadModuleIsolated(path: string, globalThisObj?: any): Promise<any> {
    const code = await fs.readFile(path, 'utf-8');
    const resolvedGlobalThis = globalThisObj || {};
    const context = {
      globalThis: resolvedGlobalThis,
      console,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      queueMicrotask,
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      atob,
      btoa,
      AbortController,
      AbortSignal,
      structuredClone,
      crypto: resolvedGlobalThis.crypto ?? (typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined),
    };
    vm.createContext(context);
    // for debug in Javascript Debug Terminal
    // const safeSourceUrl = `file:///${path.replace(/\\/g, '/')}`;
    // const codeWithUrl = code; // + `\n//# sourceURL=${safeSourceUrl}\n`;
    
    const script = new vm.Script(code, {
      filename: path,
      lineOffset: 0,
    });
    script.runInContext(context);
    return context.globalThis;
  }
}
