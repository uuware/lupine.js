/**
 * Packages of the design: each page (frames, global blocks and menus too), collection, flow, step of code and code module is in one
 * package or in none (the draft area: copies and tries, never exported or released). A package is exported and
 * released as a whole: the live site gets what is new, what changed, and loses what the package no longer has.
 */

export const PACKAGE_NAME = /^[a-z][a-z0-9_-]{0,39}$/;

export type PackageItemKind = 'page' | 'collection' | 'flow' | 'step' | 'module';
export const PACKAGE_ITEM_KINDS: PackageItemKind[] = ['page', 'collection', 'flow', 'step', 'module'];

export interface PackageRelease {
  version: string;
  at: string;
  by: string;
  /** what it did: how many added, replaced, removed */
  added?: number;
  replaced?: number;
  removed?: number;
}

export interface PackageInfo {
  /** a-z 0-9 _ - */
  name: string;
  label?: string;
  /** what the next export is (1.0.0, 2026-12-19 …): the live site keeps it with its releases */
  version: string;
  description?: string;
  /** packages that must be on the live site first (what this one points to may be in them) */
  requires?: string[];
  /** collections whose records go with it (categories, settings): written where the collection is empty */
  records?: string[];
  /** the settings and texts of the site go with it (the live site gets what it lacks) */
  site?: boolean;
  /** the releases written on this site (the newest first) */
  releases?: PackageRelease[];
}

export interface PackageItemRef {
  kind: PackageItemKind;
  name: string;
}

export interface PackageItem extends PackageItemRef {
  /** none: the draft area */
  package: string | null;
  /** a page: page, frame, global or menu */
  type?: string;
  label?: string;
  /** the package comes from the page in the site's language (zh:home follows home) */
  inherited?: boolean;
}

/** what is wrong with an export: something it points to is in the draft area, in a package it doesn't require, or gone */
export interface PackageProblem {
  kind: 'draft' | 'other' | 'missing';
  from: PackageItemRef;
  to: PackageItemRef;
  /** other: the package it is in */
  package?: string;
}

export interface PackageCheck {
  items: PackageItem[];
  problems: PackageProblem[];
  /** media the pages and records use */
  media: string[];
  /** pages that were never published (they go as they are now) */
  drafts: string[];
}

/** where releases go (a live site, with a token of its Access tokens page); the key is kept on this site and never shown again */
export interface ReleaseTarget {
  name: string;
  url: string;
  key?: string;
  hasKey?: boolean;
}

export const itemKey = (kind: string, name: string) => `${kind}:${name}`;

export const packageProblem = (p: Partial<PackageInfo>): string => {
  if (!p || typeof p.name !== 'string' || !PACKAGE_NAME.test(p.name)) return 'name: a-z, 0-9, _ and -, starting with a letter (40 at most).';
  if (typeof p.version !== 'string' || !p.version.trim() || p.version.length > 40) return 'version: a text (1.0.0).';
  if (p.requires !== undefined && (!Array.isArray(p.requires) || p.requires.some((r) => typeof r !== 'string' || !PACKAGE_NAME.test(r) || r === p.name))) return 'requires: names of other packages.';
  if (p.records !== undefined && (!Array.isArray(p.records) || p.records.some((r) => typeof r !== 'string'))) return 'records: names of collections.';
  return '';
};
