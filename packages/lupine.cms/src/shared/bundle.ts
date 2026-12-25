/**
 * A site in one file (export / import, the start of a new app): its settings, pages (the draft, and what is published),
 * collections (and their records), flows and media. Keys of webhooks and accounts are never in it.
 */
import type { CollectionDef } from './collections';
import type { CodeModuleVersion } from './code-modules';
import type { CodeStep, FlowDef } from './flows';
import { isObject, PageDoc, SiteInfo } from './model';
import type { PackageInfo, PackageItemRef } from './packages';

export const BUNDLE_FORMAT = 1;

export interface BundlePage {
  draft: PageDoc;
  /** what visitors see: 'draft' when it is the draft; none: not published */
  published?: PageDoc | 'draft';
}
export interface BundleMedia {
  /** 2026-12/hero-x7k2pq.jpg (pages point to /api/cms/media/<name>) */
  name: string;
  /** base64 */
  data: string;
}
export interface CmsBundle {
  lupineCms: number;
  exportedAt?: string;
  site?: SiteInfo;
  /** the text files at the root of the site (app-ads.txt …; .html ones only devadmin imports) */
  files?: { name: string; text: string }[];
  pages?: BundlePage[];
  collections?: CollectionDef[];
  /** the records of collections (with their ids: references between them stay right) */
  records?: { [collection: string]: { [field: string]: unknown }[] };
  flows?: FlowDef[];
  /** steps of code (with the flows): only devadmin imports them */
  steps?: CodeStep[];
  /** code modules (with the pages): the versions that they show, and the newest; only devadmin imports them */
  modules?: CodeModuleVersion[];
  media?: BundleMedia[];
  /** packages of the design and what is in each (no items: everything of the file; a template: one package) */
  packages?: (PackageInfo & { items?: PackageItemRef[] })[];
}

/** what an import does (or would do) to each thing (remove: a release of a package that no longer has it) */
export type BundleAction = 'add' | 'replace' | 'keep' | 'remove' | 'error';
export interface BundleItem {
  kind: 'site' | 'page' | 'collection' | 'records' | 'step' | 'module' | 'flow' | 'media' | 'package';
  name: string;
  action: BundleAction;
  message?: string;
  count?: number;
}
export interface BundleResult {
  items: BundleItem[];
  written: boolean;
}

/** the parts that an export may hold */
export type BundlePart = 'site' | 'pages' | 'collections' | 'records' | 'flows' | 'media';
export const BUNDLE_PARTS: BundlePart[] = ['site', 'pages', 'collections', 'records', 'flows', 'media'];

/** what is wrong with the shape of a file (not its contents: the import checks those one by one) */
export const bundleProblem = (b: unknown): string | null => {
  if (!isObject(b) || typeof b.lupineCms !== 'number') return 'Not a file of lupine.cms (no lupineCms).';
  if (b.lupineCms > BUNDLE_FORMAT) return `The file is of a newer lupine.cms (format ${b.lupineCms}).`;
  for (const k of ['pages', 'collections', 'flows', 'steps', 'modules', 'media', 'packages'] as const) if (b[k] !== undefined && !Array.isArray(b[k])) return `${k}: a list.`;
  if (b.site !== undefined && !isObject(b.site)) return 'site: an object.';
  if (b.records !== undefined && (!isObject(b.records) || Object.values(b.records).some((x) => !Array.isArray(x)))) return 'records: lists by collection.';
  return null;
};
