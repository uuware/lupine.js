---
title: WebGL and three.js
---

# WebGL and three.js

`GL` is a view with a WebGL 2 context: the browser's own on the web, made by the framework elsewhere on OpenGL (OpenGL ES 3 on phones, OpenGL 4.1 on macOS, OpenGL 3.3 on Windows).

```tsx
import { GL, onFrame } from 'lupine.native.core';

const Pulse = () => {
  let draw = (_now: number) => {};
  onFrame((now) => draw(now));
  return (
    <GL
      style={{ flex: 1 }}
      onContext={(gl) => {
        draw = (now) => {
          gl.clearColor(0.1, 0.4 + 0.3 * Math.sin(now / 500), 1, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
        };
      }}
      onError={(message) => console.log(message)}
    />
  );
};
```

- `onContext` is called once, when the view has its size. `antialias` is on by default (4 samples; on phones the GPU smooths the edges itself, at the speed of a picture without it, where the driver has `GL_EXT_multisampled_render_to_texture`); `alpha` shows what is behind.
- Children lie over the picture, for buttons and texts.
- `gl.canvas` looks like a `<canvas>`: `width height clientWidth clientHeight`.

## three.js

`npm install three` and use it as it is. Its types need the DOM, so declare it once in your project: `declare module 'three';`.

```tsx
import * as THREE from 'three';
import { gesture, GL, GLContext, loadTexture, onCleanup } from 'lupine.native.core';
import crate from './crate.jpg';

export const Cube = () => {
  let frame = 0;
  let renderer: any;
  const start = async (gl: GLContext) => {
    renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, antialias: true });
    renderer.setPixelRatio(gl.canvas.width / gl.canvas.clientWidth);
    renderer.setSize(gl.canvas.clientWidth, gl.canvas.clientHeight, false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, gl.canvas.clientWidth / gl.canvas.clientHeight, 0.1, 100);
    camera.position.z = 4;
    scene.add(new THREE.HemisphereLight('#ffffff', '#444444', 3));
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), new THREE.MeshStandardMaterial({ map: await loadTexture(THREE, crate) }));
    scene.add(cube);
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      cube.rotation.set(now / 2000, now / 1500, 0);
      renderer.render(scene, camera);
    };
    step(0);
  };
  onCleanup(() => {
    cancelAnimationFrame(frame);
    renderer?.dispose();
  });
  return <GL style={{ flex: 1 }} onContext={start} onTouch={gesture({ onTap: (p) => console.log(p.x, p.y) })} />;
};
```

- Textures: `loadTexture(THREE, src)` (there is no `<img>`, so `TextureLoader` doesn't work); text: `createOffscreen` with `THREE.CanvasTexture`.
- Models: get the data by `files.read` or `fetch` and pass it to `parse` of the loader.
- Ray casting, shadows, postprocessing and compressed textures (ETC2, ASTC, S3TC, as the device has them) work.
- A complete example is `apps/native-demo/app/src/three`.
