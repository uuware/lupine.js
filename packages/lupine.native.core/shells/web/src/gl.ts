import { addView } from './dom-host';

// gl.view of lupine.native.core/src/gl.ts: the browser's WebGL 2 (src/web-parts.web.ts).
export const addGl = () =>
  addView('gl.view', (emit) => {
    const el = document.createElement('canvas');
    const options: WebGLContextAttributes = { stencil: true };
    let gl: WebGL2RenderingContext | null = null;
    // with all properties
    queueMicrotask(() => {
      gl = el.getContext('webgl2', options);
      if (gl) emit('context', { gl, scale: window.devicePixelRatio || 1 });
      else emit('error', 'WebGL 2 is not available');
    });
    return {
      el,
      setProp: (name: 'antialias' | 'alpha', value) => void (options[name] = value),
      // a page may only have a few
      removed: () => gl?.getExtension('WEBGL_lose_context')?.loseContext(),
    };
  });
