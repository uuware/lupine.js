import { createOffscreen } from 'lupine.native.core';
import * as THREE from 'three';

/** One of the labels: change it, the picture follows with the next labels.update(). */
export interface Label {
  text: string;
  x: number;
  y: number;
  z: number;
  /** height of its box in the world */
  size: number;
  /** 0 to 1 */
  alpha: number;
  /** towards the camera, so that what it belongs to doesn't hide it */
  near: number;
  color: THREE.Color;
}

/** the columns of an atlas for so many texts, about square */
export const atlasGrid = (count: number, wide = 1) => {
  const columns = Math.max(1, Math.ceil(Math.sqrt(count / wide)));
  return { columns, rows: Math.max(1, Math.ceil(count / columns)) };
};

/**
 * Many short texts that face the camera, with one draw call: numbers on heads, marks, points that fly up. All texts there
 * can be are drawn into one picture at the start.
 *   const labels = createLabels(Array.from({ length: 100 }, (_, i) => String(i)), 60, { font: "900 72px 'Lilita One'" });
 *   scene.add(labels.mesh); const label = labels.add({ text: '12', x: 1, y: 2 }); label.text = '11'; labels.update();
 * edge: the color of the outline; cell: pixels of one text in the picture, width and height; draw: a picture instead of a text (false: write it);
 * behind: false: always over everything.
 */
export const createLabels = (texts: readonly string[], most: number, o: { font?: string; edge?: string; line?: number; cell?: [number, number]; draw?: (ctx: any, text: string, width: number, height: number) => boolean | void; behind?: boolean } = {}) => {
  const [w, h] = o.cell ?? [96, 80];
  const { columns, rows } = atlasGrid(texts.length, w / h);
  const picture = createOffscreen(columns * w, rows * h);
  const ctx = picture.context as any;
  const index = new Map(texts.map((t, i) => [t, i]));
  texts.forEach((t, i) => {
    ctx.save();
    ctx.translate((i % columns) * w, Math.floor(i / columns) * h);
    if (!o.draw || o.draw(ctx, t, w, h) === false) {
      ctx.font = o.font ?? `900 ${Math.round(h * 0.72)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = o.line ?? h * 0.16;
      ctx.strokeStyle = o.edge ?? '#20203a';
      ctx.strokeText(t, w / 2, h / 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t, w / 2, h / 2);
    }
    ctx.restore();
  });
  const map = new THREE.CanvasTexture(picture as any);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const place = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
  const look = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
  for (const a of [place, look, tint]) a.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('place', place);
  geometry.setAttribute('look', look);
  geometry.setAttribute('tint', tint);
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: o.behind !== false,
    uniforms: { map: { value: map }, grid: { value: new THREE.Vector2(columns, rows) }, wide: { value: w / h } },
    vertexShader: `
      attribute vec4 place; attribute vec4 look; attribute vec3 tint;
      uniform vec2 grid; uniform float wide;
      varying vec2 at; varying float seen; varying vec3 paint;
      void main() {
        vec4 middle = viewMatrix * vec4(place.xyz, 1.0);
        middle.xyz += normalize(-middle.xyz) * look.w;
        middle.xy += position.xy * vec2(wide, 1.0) * place.w;
        gl_Position = projectionMatrix * middle;
        at = vec2((look.x + position.x + 0.5) / grid.x, 1.0 - (look.y + 0.5 - position.y) / grid.y);
        seen = look.z;
        paint = tint;
      }`,
    fragmentShader: `
      uniform sampler2D map;
      varying vec2 at; varying float seen; varying vec3 paint;
      void main() {
        vec4 c = texture2D(map, at);
        gl_FragColor = vec4(c.rgb * paint, c.a * seen);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  const labels: Label[] = [];
  return {
    mesh, labels,
    add: (l: Partial<Omit<Label, 'color'>> & { color?: THREE.ColorRepresentation } = {}): Label => {
      if (labels.length >= most) throw new Error(`createLabels: more than ${most}`);
      const label: Label = { text: '', x: 0, y: 0, z: 0, size: 1, alpha: 1, near: 0, ...l, color: new THREE.Color(l.color ?? 0xffffff) };
      labels.push(label);
      return label;
    },
    remove: (label: Label) => {
      const i = labels.indexOf(label);
      if (i >= 0) labels.splice(i, 1);
    },
    clear: () => void (labels.length = 0),
    /** once a frame, after everything has moved. A text that isn't in the picture isn't shown. */
    update: () => {
      let n = 0;
      for (const l of labels) {
        const i = index.get(l.text);
        if (i === undefined || l.alpha <= 0 || l.size <= 0) continue;
        place.setXYZW(n, l.x, l.y, l.z, l.size);
        look.setXYZW(n, i % columns, Math.floor(i / columns), l.alpha, l.near);
        tint.setXYZ(n, l.color.r, l.color.g, l.color.b);
        n++;
      }
      geometry.instanceCount = n;
      place.needsUpdate = look.needsUpdate = tint.needsUpdate = true;
    },
    dispose: () => {
      map.dispose();
      material.dispose();
      geometry.dispose();
    },
  };
};
export type Labels = ReturnType<typeof createLabels>;
