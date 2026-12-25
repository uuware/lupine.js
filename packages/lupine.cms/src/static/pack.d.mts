// the types of pack.mjs
export declare const seedOf: (text: string) => number;
export declare const xorStream: (bytes: Uint8Array, seed: number, at?: number) => Uint8Array;
export declare const utf8: (text: string) => Uint8Array;
export declare const fromUtf8: (bytes: Uint8Array) => string;
export declare const crc32: (bytes: Uint8Array) => number;
export declare const sha256: (bytes: Uint8Array) => Uint8Array;
export declare const chacha20: (bytes: Uint8Array, key: Uint8Array, nonce: Uint8Array, at?: number) => Uint8Array;
export declare const makePack: (
  name: string,
  entries: [string, string | Uint8Array][],
  deflate: (bytes: Uint8Array) => Uint8Array,
  o?: { key?: string; nonce?: Uint8Array }
) => Uint8Array;
export declare const packHead: (bytes: Uint8Array) => { name: string; keyed: boolean } | null;
export interface ReadPack {
  name: string;
  /** LCP2: made with a key */
  keyed: boolean;
  names(): string[];
  read(key: string): Uint8Array | null;
  text(key: string): string | null;
}
/** inflate gets the length that the pack says: more than that isn't right (node: { maxOutputLength: length }) */
export declare const readPack: (bytes: Uint8Array, inflate: (bytes: Uint8Array, length: number) => Uint8Array, key?: string) => ReadPack;
