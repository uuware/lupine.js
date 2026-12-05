// Pictures as pixels: files of any size, nothing of them is kept (loadImage keeps what it loads).
import { files } from './api';
import { services, withWeb } from './app-services';
import * as web from './web-parts';
import { Pixels } from './canvas';

export interface DecodedImage extends Pixels {
  data: Uint8Array;
}
/**
 * The pixels of a picture (jpeg, png, webp, heic ... what the system knows), turned as the camera was held. src: asset:/...,
 * a path, or the bytes of the file. max: not larger on its longer side; that needs less memory than making it smaller later.
 */
export const decodeImage = /* @__PURE__ */ withWeb(web.addPicture, async (src: string | Uint8Array, p: { max?: number } = {}): Promise<DecodedImage> => {
  const bytes = typeof src === 'string' ? await files.read(src) : src;
  const buffer = bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  // [width, height (u32), pixels]
  const result: ArrayBuffer = await services().call('picture.decode', buffer, p.max || 0);
  const [width, height] = new Uint32Array(result, 0, 2);
  return { width, height, data: new Uint8Array(result, 8) };
});

/** A file from pixels. webp: Android, and browsers that can; elsewhere it is rejected. quality: 0 to 1; jpeg has no alpha. */
export const encodeImage = /* @__PURE__ */ withWeb(web.addPicture, async (image: Pixels, type: 'image/jpeg' | 'image/png' | 'image/webp', quality = 0.9): Promise<Uint8Array> => {
  const { buffer, byteOffset, byteLength } = image.data;
  const data = byteLength === buffer.byteLength ? buffer : buffer.slice(byteOffset, byteOffset + byteLength);
  return new Uint8Array(await services().call('picture.encode', data, image.width, image.height, type, quality));
});
