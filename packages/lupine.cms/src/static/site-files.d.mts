// The types of site-files.mjs
export declare const STATIC_META: string;
export declare const STATIC_PAGES: string;
export declare const addressIn: (path: string, lang: string, langs: string[]) => string;
export declare const cleanBase: (v: string) => string;
export declare const keyOf: (address: string) => string;
export declare const fileOf: (url: string) => string;
/** a path inside of the folder it is written to */
export declare const isSafeName: (name: string) => boolean;
export declare const pageFile: (address: string) => string;
export declare const staticHtml: (html: string, base: string, files: Set<string>) => string;
export declare const publicAddress: (files: Map<string, Uint8Array>, from: string, to: string) => number;

export interface SiteFileAnswer {
  status: number;
  body: Uint8Array;
}
export interface SiteFilesProgress {
  kind: 'page' | 'file';
  n: number;
  all: number;
  name: string;
}
export interface SiteFilesOptions {
  get: (url: string) => Promise<SiteFileAnswer | null>;
  addresses: string[];
  base?: string;
  langs?: string[];
  follow?: boolean | ((path: string) => boolean);
  max?: number;
  progress?: (p: SiteFilesProgress) => void;
}
export declare const siteFiles: (o: SiteFilesOptions) => Promise<{ files: Map<string, Uint8Array>; problems: string[]; langs: string[] }>;
