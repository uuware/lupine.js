// Documents of older versions made new when they are read: the format (SCHEMA_VERSION) and each node by the version
// of its block (the block's migrate). Documents are never changed where they are stored until they are saved again.

import { CmsNode, PageDoc, SCHEMA_VERSION } from './model';

/** steps of the format: from version n to n + 1 */
const STEPS: { [from: number]: (doc: any) => any } = {};

export const migrateDoc = (input: unknown, blockOf?: (type: string) => { version: number; migrate?: (node: CmsNode, from: number) => CmsNode } | undefined): PageDoc => {
  let doc: any = input;
  if (typeof doc === 'string') doc = JSON.parse(doc);
  let v = typeof doc.schemaVersion === 'number' ? doc.schemaVersion : 1;
  while (v < SCHEMA_VERSION) {
    const step = STEPS[v];
    if (step) doc = step(doc);
    v++;
  }
  doc = { ...doc, schemaVersion: SCHEMA_VERSION };
  if (!blockOf) return doc as PageDoc;
  const up = (n: CmsNode): CmsNode => {
    let node = n;
    const block = blockOf(node.type);
    if (block?.migrate && (node.v ?? 1) < block.version) {
      for (let from = node.v ?? 1; from < block.version; from++) node = block.migrate(node, from);
      node = { ...node, v: block.version };
    }
    if (!node.slots) return node;
    const slots: { [name: string]: CmsNode[] } = {};
    for (const k of Object.keys(node.slots)) slots[k] = node.slots[k].map(up);
    return { ...node, slots };
  };
  return { ...doc, root: up(doc.root) } as PageDoc;
};
