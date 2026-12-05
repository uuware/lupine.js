// picture.decode, picture.encode of lupine.native.core/src/picture.ts in a browser (src/web-parts.web.ts).
import { addDefaults } from './services';

export const addPicture = () =>
  addDefaults({
    'picture.decode': async (data: ArrayBuffer, max: number) => {
      // turned as the file says, which is the default
      const image = await createImageBitmap(new Blob([data])).catch(() => {
        throw new Error('not an image');
      });
      const k = max ? Math.min(1, max / Math.max(image.width, image.height)) : 1;
      const [w, h] = [Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))];
      const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, w, h);
      image.close();
      const out = new Uint8Array(8 + w * h * 4);
      new Uint32Array(out.buffer, 0, 2).set([w, h]);
      out.set(ctx.getImageData(0, 0, w, h).data, 8);
      return out.buffer;
    },
    'picture.encode': async (pixels: ArrayBuffer, w: number, h: number, type: string, quality: number) => {
      const canvas = new OffscreenCanvas(w, h);
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels, 0, w * h * 4), w, h), 0, 0);
      const blob = await canvas.convertToBlob({ type, quality });
      // a browser that can't write it makes a PNG
      if (blob.type !== type) throw new Error(`can't write ${type}`);
      return blob.arrayBuffer();
    },
  });
