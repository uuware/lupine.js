// The messages between the designer (the admin page, lupine.web) and its canvas (an iframe: the page rendered by
// lupine.native on the web, as visitors see it). Both are pages of the same site.

import type { BlockSchema } from '../blocks/registry';
import type { CmsNode, MenuView, PageDoc, SiteInfo } from '../shared/model';
import type { FormCollection } from '../shared/collections';

/** designer → canvas */
export type ToCanvas =
  | {
      type: 'load'; doc: PageDoc; frame?: PageDoc; globals: { [id: string]: PageDoc }; menus?: { [id: string]: MenuView }; site: SiteInfo; lang: string; data: { [name: string]: unknown }; params: { [name: string]: string };
      collections?: { [name: string]: FormCollection };
    }
  | { type: 'doc'; doc: PageDoc }
  | { type: 'lang'; lang: string }
  | { type: 'theme'; name: string }
  | { type: 'select'; ids: string[] }
  | { type: 'hover'; id: string | null }
  /** preview: the page works (links, buttons), nothing is selected */
  | { type: 'preview'; on: boolean }
  | { type: 'scrollTo'; id: string }
  /** how much smaller the canvas is shown (0.58: the edges where a drop goes before or after are wider) */
  | { type: 'scale'; value: number }
  /** the designer's own language (for the name of the selection); xray: an outline around every block */
  | { type: 'ui'; lang: string; xray: boolean };

/** what is being dragged over the canvas (the designer puts it on its window: the canvas reads it while dragging) */
export type DragInfo = { kind: 'new'; type: string; node?: Omit<CmsNode, 'id'>; onPage?: boolean } | { kind: 'move'; id: string };

/** canvas → designer */
export type FromCanvas =
  | { type: 'ready'; schemas: BlockSchema[]; functions: { name: string; label?: unknown }[] }
  | { type: 'select'; id: string; add: boolean }
  | { type: 'hover'; id: string | null }
  /** a double click: edit the text of the node */
  | { type: 'edit'; id: string }
  | { type: 'drop'; drag: DragInfo; parent: string; slot: string; index: number }
  | { type: 'key'; key: string; meta: boolean; shift: boolean; alt: boolean }
  /** pictures from the computer dropped on the page: uploaded and put there as Image blocks */
  | { type: 'files'; files: File[]; parent: string; slot: string; index: number }
  /** a right click on a node, at x, y of the canvas */
  | { type: 'menu'; id: string; x: number; y: number }
  | { type: 'rendered' };

export const CANVAS_SOURCE = 'lupine-cms-canvas';
export const DESIGNER_SOURCE = 'lupine-cms-designer';
