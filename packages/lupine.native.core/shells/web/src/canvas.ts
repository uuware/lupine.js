// The drawing of lupine.native.core/canvas.ts and fonts.ts in a browser: a <canvas> of its own (src/web-parts.web.ts).
import { addServices } from 'lupine.native.core/services';
import { read } from './files';
import { fetchUrl, toUrl } from './services';

let measuring: CanvasRenderingContext2D | null = null;

export const addCanvas = () => {
  // (not on the server: the sizes of texts there are estimated)
  if (typeof document !== 'object') return;
  addServices({
    measureText: (text: string, font: string) => {
      measuring = measuring || document.createElement('canvas').getContext('2d')!;
      measuring.font = font;
      return measuring.measureText(text).width;
    },
    createPath: (d?: string) => new Path2D(d),
    loadImage: async (src: string, headers: string) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = headers ? await fetchUrl(src, headers) : src.startsWith('/files/') ? URL.createObjectURL(new Blob([await read(src)])) : src;
      await image.decode();
      return image;
    },
    createOffscreen: (width: number, height: number) => {
      const canvas = document.createElement('canvas') as any;
      canvas.width = width;
      canvas.height = height;
      canvas.context = canvas.getContext('2d');
      return canvas;
    },
    createImage: ({ width, height, data }: { width: number; height: number; data: Uint8ClampedArray | Uint8Array }, opaque: boolean) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const pixels = new Uint8ClampedArray(data);
      if (opaque) for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
      canvas.getContext('2d')!.putImageData(new ImageData(pixels, width, height), 0, 0);
      return canvas;
    },
    paintPng: async (width: number, height: number, scale: number, paint: (ctx: any) => void) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.scale(scale, scale);
      paint(ctx);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
      return new Uint8Array(await blob!.arrayBuffer());
    },
    paintPixels: async (width: number, height: number, paint: (ctx: any) => void) => {
      const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
      paint(ctx);
      return new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
    },
  });
};

export const addFonts = () => {
  if (typeof document !== 'object') return;
  addServices({
    loadFont: async (family: string, src: string) => {
      (document.fonts as any).add(await new FontFace(family, `url(${JSON.stringify(await toUrl(src))})`).load());
    },
  });
};
