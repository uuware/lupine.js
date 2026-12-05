---
title: WebGL 与 three.js
---

# WebGL 与 three.js

`GL` 是带 WebGL 2 上下文的视图。网页上是浏览器的，其他平台由框架基于 OpenGL 实现（手机上是 OpenGL ES 3，macOS 上是 OpenGL 4.1，Windows 上是 OpenGL 3.3）。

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

- `onContext` 在视图有大小后调用一次；`antialias` 默认开（4 倍采样；手机的驱动支持 `GL_EXT_multisampled_render_to_texture` 时由 GPU 在芯片内完成，速度和不抗锯齿一样），`alpha` 让后面的内容透出来。
- 子元素显示在画面上方，用来放按钮和文字。
- `gl.canvas` 像一个 `<canvas>`：`width height clientWidth clientHeight`。

## three.js

`npm install three`，原样使用。类型里需要 DOM，所以在项目里声明一次 `declare module 'three';`。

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

- 贴图用 `loadTexture(THREE, src)`（没有 `<img>`，所以不能用 `TextureLoader`）；文字贴图用 `createOffscreen` + `THREE.CanvasTexture`。
- 模型：用 `files.read` 或 `fetch` 得到数据，再交给 loader 的 `parse`。
- 射线拾取、阴影、后期、压缩贴图（ETC2、ASTC、S3TC，看设备）可用。
- 完整例子：`apps/native-demo/app/src/three`。
