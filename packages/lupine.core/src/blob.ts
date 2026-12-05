// Blobs and data: URLs, for lupine.web and lupine.native alike (no FileReader).

/** what a Blob (a File) has, without the types of the DOM (lupine.core is also built for the native platforms) */
export interface BlobLike {
  readonly size: number;
  readonly type: string;
  slice(start?: number, end?: number): BlobLike;
  arrayBuffer(): Promise<ArrayBuffer>;
}

const toBase64 = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** data:<type>;base64,... (withoutType: only the base64) */
export const blobToBase64 = async (blob: BlobLike, withoutType?: boolean): Promise<string> => {
  const base64 = toBase64(new Uint8Array(await blob.arrayBuffer()));
  return withoutType ? base64 : `data:${blob.type || 'application/octet-stream'};base64,${base64}`;
};

/** a Blob of data:<type>;base64,... (or of the base64 alone) */
export const blobFromBase64 = (base64: string): BlobLike => {
  const comma = base64.indexOf(',');
  const type = comma > 0 ? /data:([^;,]*)/.exec(base64.slice(0, comma))?.[1] || 'application/octet-stream' : 'application/octet-stream';
  const text = atob(comma > 0 ? base64.slice(comma + 1) : base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return new (globalThis as any).Blob([bytes], { type });
};

/** an object URL of data:...;base64,... (URL.revokeObjectURL when it isn't needed any more) */
export const base64ToUrl = (base64: string): string => (URL as any).createObjectURL(blobFromBase64(base64));
