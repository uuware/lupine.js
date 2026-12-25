import { CanvasImage, GLContext, paintPixels } from 'lupine.native.core';
import * as THREE from 'three';

// Large pictures on their way to the graphics card, some rows in each frame: a picture of 1024 x 1024 at once takes a phone 30 ms,
// and that is seen as a jerk whenever a new animal walks into the view.

/** texture: of one color until its picture is there; image: comes when it is loaded */
export interface Hide { texture: THREE.Texture; image?: CanvasImage }
const ROWS = 48;

export const createFeeder = (renderer: THREE.WebGLRenderer, list: readonly Hide[]) => {
  const gl = renderer.getContext() as unknown as GLContext;
  const done = new WeakSet<Hide>();
  /** those of our own on the card, until their hide leaves the list */
  const mine = new Map<Hide, { to: any; bytes: number }>();
  let ended = false;
  type Job = { h: Hide; data?: Uint8Array; to?: any; row: number; w: number; height: number };
  let job: Job | undefined;
  /** the next one is unpacked while this one goes over */
  let next: Job | undefined;
  // what another view had made of them is gone with it
  for (const h of list) if ((h.texture as any).isExternalTexture) ((h.texture as any).isExternalTexture = false), (h.texture.needsUpdate = true);
  const begin = (h: Hide) => {
    done.add(h);
    const { width: w, height } = h.image!;
    const j: Job = { h, row: 0, w, height };
    // away from our thread
    paintPixels(w, height, (ctx) => ctx.drawImage(h.image!, 0, 0)).then((data) => void (j.data = data), () => void (job === j ? (job = undefined) : next === j && (next = undefined)));
    return j;
  };
  const waiting = () => list.find((q) => q.image && !done.has(q));
  const bound = (t: any) => renderer.state.bindTexture(gl.TEXTURE_2D, t as any);
  const api = {
    /** goes on with the next piece; false: all that have come are there */
    work: (rows = ROWS): boolean => {
      if (ended) return false;
      if (!job) {
        job = next;
        next = undefined;
        const h = job ? undefined : waiting();
        if (!job && !h) return false;
        job ??= begin(h!);
      }
      if (!next) { const h = waiting(); if (h) next = begin(h); }
      const { h, data, w, height } = job;
      if (!data) return true;
      renderer.state.activeTexture(gl.TEXTURE0);
      if (!job.to) {
        bound((job.to = gl.createTexture()));
        gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, height))) + 1, h.texture.colorSpace === THREE.SRGBColorSpace ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const more = gl.getExtension('EXT_texture_filter_anisotropic');
        if (more) gl.texParameterf(gl.TEXTURE_2D, more.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        return true;
      }
      bound(job.to);
      if (job.row < height) {
        const n = Math.min(rows, height - job.row);
        for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, 0], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0], [gl.UNPACK_ALIGNMENT, 4]] as const) gl.pixelStorei(k, v);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, job.row, w, n, gl.RGBA, gl.UNSIGNED_BYTE, data.subarray(job.row * w * 4, (job.row + n) * w * 4));
        job.row += n;
        return true;
      }
      gl.generateMipmap(gl.TEXTURE_2D);
      mine.set(h, { to: job.to, bytes: Math.round((w * height * 16) / 3) });
      Object.assign(h.texture, { isExternalTexture: true, sourceTexture: job.to });
      job = undefined;
      return true;
    },
    /** goes on for some thousandths of a second, or until it has to wait for one that is being unpacked */
    push: (ms: number) => {
      const until = performance.now() + ms;
      while (api.work(256) && job?.data !== undefined && performance.now() < until);
    },
    /** gives back those that are not in the list any more */
    sweep: () => { for (const [h, m] of mine) if (!list.includes(h)) gl.deleteTexture(m.to), mine.delete(h); },
    bytes: () => { let n = 0; for (const m of mine.values()) n += m.bytes; return n; },
    /** all that have been asked for until now, while the page opens; not longer than some seconds. told: how much of it is there */
    all: async (told?: (part: number) => void, off?: () => boolean) => {
      const until = performance.now() + 4000;
      while (!ended && !off?.() && performance.now() < until) {
        const busy = api.work(256);
        if (busy) api.push(12);
        if (!busy && list.every((h) => h.image)) return;
        told?.(list.filter((h) => done.has(h)).length / (list.length + 1));
        await new Promise((next) => setTimeout(next, busy ? 0 : 8));
      }
    },
    /** nothing of this view stays in the hides: they live longer than it */
    dispose: () => {
      ended = true;
      job = next = undefined;
      for (const m of mine.values()) gl.deleteTexture(m.to);
      mine.clear();
      for (const h of list) {
        h.texture.dispose();
        if ((h.texture as any).isExternalTexture) Object.assign(h.texture, { isExternalTexture: false, sourceTexture: null, needsUpdate: true });
      }
    },
  };
  return api;
};
