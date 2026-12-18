// Uploads of visitors and members into a field of a collection (an image or a file field, S9): who may (the rules of
// the collection for create or update of that field, or a form's flow into the collection that they may run), what
// (the field's accept, else the pictures or the files a member may attach; never svg), how large (its maxSize). The
// file goes to the media under a new name; the record keeps its address (/api/cms/media/...).

import { CollectionDef, UPLOAD_MAX, uploadRules } from '../shared/collections';
import { grantOf, Who } from './collections';
import { listFlows, mayRunFlow } from './flows';
import { saveMedia } from './media';

export { UPLOAD_MAX, uploadRules };

export interface UploadDone {
  url: string;
  name: string;
  size: number;
}
export type UploadRefused = { status: number; code: string; message: string };

const extOf = (name: string) => (/\.[a-z0-9]{1,8}$/i.exec(name)?.[0] || '').toLowerCase();

/** they may fill this field: by the rules of the collection, or by a form flow into it that they may run */
export const mayUpload = async (def: CollectionDef, field: string, who: Who) => {
  if (who.editor) return true;
  for (const action of ['create', 'update'] as const) {
    const g = grantOf(def, action, who);
    if (g && (!g.fields || g.fields.has(field))) return true;
  }
  return (await listFlows()).some((f) => f.def && f.def.collection === def.name && f.def.trigger?.type === 'form' && mayRunFlow(f.def, who));
};

export const uploadToField = async (def: CollectionDef, field: string, filename: string, data: Buffer | undefined, who: Who): Promise<UploadDone | UploadRefused> => {
  const f = def.fields.find((x) => x.name === field);
  if (!f || (f.type !== 'image' && f.type !== 'file')) return { status: 400, code: 'no_field', message: `${def.name} has no picture or file field ${field}.` };
  if (!(await mayUpload(def, field, who))) return who.user ? { status: 403, code: 'forbidden', message: 'Not allowed.' } : { status: 401, code: 'sign_in', message: 'Sign in first.' };
  if (!data?.length) return { status: 400, code: 'empty', message: 'The file is empty (or bigger than the server takes).' };
  const { exts, max } = uploadRules(f);
  const ext = extOf(filename);
  if (!exts.includes(ext)) return { status: 400, code: 'bad_type', message: `Files of this kind can't be uploaded here (${exts.join(' ')}).` };
  if (data.length > max) return { status: 400, code: 'too_big', message: `The file is larger than ${Math.round((max / 1024 / 1024) * 10) / 10} MB.` };
  const r = await saveMedia(filename, data);
  if ('error' in r) return { status: 400, code: r.error, message: r.message };
  return { url: `/api/cms/media/${r.file.name}`, name: filename.split(/[\\/]/).pop() || r.file.name, size: r.file.size };
};
