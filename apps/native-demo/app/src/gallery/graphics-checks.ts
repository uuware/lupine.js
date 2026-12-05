import { createOffscreen, loadImage, native } from 'lupine.native.core';
import { graphics } from './graphics';

type Check = (name: string, actual: unknown, expected?: unknown) => void;

export const pixelChecks = async (check: Check, pixels: string) => {
  const off = createOffscreen(6, 4) as any;
  const c = off.getContext('2d');
  c.fillStyle = '#336699';
  c.fillRect(0, 0, 3, 4);
  c.fillStyle = 'rgba(255,0,0,0.5)';
  c.fillRect(3, 0, 3, 4);
  const at = (x: number, y: number) => [...c.getImageData(x, y, 1, 1).data].join();
  const near = (expected: string) => (v: any) => String(v).split(',').every((n, i) => Math.abs(Number(n) - Number(expected.split(',')[i])) <= 2);
  check('getImageData', at(1, 1), '51,102,153,255');
  check('getImageData: not premultiplied', at(4, 1), near('255,0,0,128'));
  check('getImageData: outside', [...c.getImageData(5, 0, 2, 1).data].slice(4).join(), '0,0,0,0');
  const image = c.createImageData(2, 2);
  image.data.set([1, 2, 3, 255, 10, 20, 30, 0, 100, 150, 200, 128, 255, 255, 255, 255]);
  c.translate(3, 3);
  c.globalAlpha = 0.2;
  c.putImageData(image, 1, 1);
  check('putImageData', `${at(1, 1)} ${at(2, 1)} ${at(2, 2)}`, '1,2,3,255 0,0,0,0 255,255,255,255');
  check('putImageData: half transparent', at(1, 2), near('100,150,200,128'));
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.fillStyle = '#00ff00';
  c.fillRect(0, 0, 1, 1);
  check('setTransform', `${at(0, 0)} ${at(1, 0)}`, '0,255,0,255 51,102,153,255');
  c.clearRect(0, 0, 6, 4);
  check('cleared', at(1, 1), '0,0,0,0');
  off.width = 3;
  check('size', `${off.width} ${c.getImageData(0, 0, 3, 4).data.length}`, '3 48');
  // a canvas with a hole on another one
  const under = createOffscreen(3, 3) as any;
  const u = under.getContext('2d');
  u.fillStyle = '#ffffff';
  u.fillRect(0, 0, 3, 3);
  c.fillStyle = '#000000';
  c.fillRect(0, 0, 3, 3);
  c.clearRect(1, 1, 1, 1);
  u.drawImage(off, 0, 0);
  const of = (x: number, y: number) => [...u.getImageData(x, y, 1, 1).data].join();
  check('canvas on a canvas', `${of(0, 0)} ${of(1, 1)}`, '0,0,0,255 255,255,255,255');
  const picture: any = await loadImage(pixels);
  check('pixels of a picture', new Uint8Array(native.callSync('image.pixels', picture.id)).join(), near('255,0,0,255,0,192,0,255,0,0,255,255,255,224,0,255'));
};

export const graphicsChecks = (check: Check) => {
  const gl: any = graphics();
  check('GL: context', gl && !gl.error, true);
  if (!gl || gl.error) return;
  check('GL: size', `${Math.round(gl.canvas.clientHeight)} ${gl.drawingBufferHeight >= 180}`, '180 true');
  const pixel = (x: number, y: number) => {
    const p = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
    return p.join();
  };
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  check('GL: background', pixel(1, 1), (v: string) => v === '26,31,51,255' || v === '25,31,51,255');
  const middle = pixel(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1).split(',').map(Number);
  check('GL: triangle', middle.slice(0, 3).every((v) => Math.abs(v - 85) < 12), true);
  const t = gl.createTexture();
  const off = createOffscreen(4, 4) as any;
  off.context.fillStyle = '#4488cc';
  off.context.fillRect(0, 0, 4, 4);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, off);
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  check('GL: texture of a canvas', pixel(2, 2), '68,136,204,255');
  gl.deleteFramebuffer(f);
  check('GL: no error', gl.getError(), 0);
};
