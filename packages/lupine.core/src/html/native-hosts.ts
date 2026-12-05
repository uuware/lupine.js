import type { Host } from '../render/host';
import type { ServerNode } from './server-host';

// The primitives of lupine.native (View, Text ...) in html: lupine.native.core/web brings their hosts here, and then
// they can be anywhere in a page of lupine.web, and html elements anywhere in a native app on the web.

export interface NativeHosts {
  /** in a browser */
  dom?: Host<any>;
  /** on a server: its nodes are ServerElement */
  server?: Host<any>;
  /** The css that the primitives in these nodes need ('' if there are none): it goes before them in a page. */
  css?: (nodes: ServerNode[]) => string;
}

export const nativeHosts: NativeHosts = {};

let told = false;
/** The host of the primitives, or a message once where it is missing (they would become unknown html tags). */
export const nativeHostOf = (host: Host<any> | undefined, entry: string) => {
  if (!host && !told) {
    told = true;
    console.error(`Primitives of lupine.native (View, Text ...) need: import '${entry}';`);
  }
  return host;
};

export const setNativeHosts = (hosts: NativeHosts) => void Object.assign(nativeHosts, hosts);
